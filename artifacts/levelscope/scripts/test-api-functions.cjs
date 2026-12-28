const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadFromRoot(relFromRoot, dependencies = {}, extraGlobals = {}) {
  const fullPath = path.resolve(__dirname, '../../..', relFromRoot);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(transpiled, {
    module,
    exports: module.exports,
    URL,
    Request,
    Response,
    Headers,
    AbortSignal,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Error,
    Promise,
    encodeURIComponent,
    decodeURIComponent,
    ...extraGlobals,
    require: (name) => {
      assert(name in dependencies, `Unexpected dependency in ${relFromRoot}: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}

function makeFakeCaches() {
  const store = new Map();
  let puts = 0;
  return {
    store,
    get puts() {
      return puts;
    },
    api: {
      default: {
        match: async (req) => {
          const hit = store.get(req.url);
          return hit ? hit.clone() : undefined;
        },
        put: async (req, res) => {
          puts += 1;
          store.set(req.url, res);
        },
      },
    },
  };
}

function yahooDailyPayload(symbol, dates, closes, extraMeta = {}) {
  return {
    chart: {
      result: [
        {
          meta: {
            symbol,
            longName: `${symbol} Corp`,
            currency: 'USD',
            fullExchangeName: 'NasdaqGS',
            regularMarketPrice: closes.at(-1),
            regularMarketTime: Math.floor(Date.parse(`${dates.at(-1)}T20:00:00Z`) / 1000),
            exchangeTimezoneName: 'America/New_York',
            ...extraMeta,
          },
          timestamp: dates.map((d) => Math.floor(Date.parse(`${d}T21:00:00Z`) / 1000)),
          indicators: {
            quote: [
              {
                open: closes.map((c) => c - 1),
                high: closes.map((c) => c + 2),
                low: closes.map((c) => c - 2),
                close: closes,
                volume: closes.map(() => 100000),
              },
            ],
          },
        },
      ],
    },
  };
}

async function run() {
  // 1. /api/healthz
  const healthz = loadFromRoot('functions/api/healthz.ts');
  const hzOpt = await healthz.onRequestOptions();
  assert.equal(hzOpt.status, 204);
  assert.equal(hzOpt.headers.get('Access-Control-Allow-Origin'), '*');
  const hzGet = await healthz.onRequestGet();
  assert.equal(hzGet.status, 200);
  assert.deepEqual(await hzGet.json(), { status: 'ok' });

  // 2. Load real stock-core with mocked fetch + fake edge cache
  const stockAnalysis = loadFromRoot('lib/stock-core/src/stock-analysis.ts');
  const marketQuote = loadFromRoot('lib/stock-core/src/market-quote.ts');
  const fetchedUrls = [];
  let fetchImpl = async () => ({ ok: false, status: 500 });
  const stockService = loadFromRoot(
    'lib/stock-core/src/stock-service.ts',
    {
      './stock-analysis': stockAnalysis,
      './market-quote': marketQuote,
    },
    {
      AbortSignal: { timeout: () => undefined },
      fetch: async (url, init) => {
        fetchedUrls.push(url);
        return fetchImpl(url, init);
      },
    },
  );

  // 2a. validateTicker accepts valid global/index tickers and rejects invalid paths
  for (const good of ['AAPL', 'brk.b', 'RELIANCE.NS', '^GSPC', 'BTC-USD']) {
    assert(stockService.validateTicker(good), `Should accept valid ticker ${good}`);
  }
  for (const bad of ['', '   ', '../etc/passwd', 'AAPL?x=1', 'A'.repeat(21), 'AAPL NVDA', '$BAD']) {
    assert.equal(stockService.validateTicker(bad), null, `Should reject invalid ticker ${JSON.stringify(bad)}`);
  }

  // 2b. /api/stocks/[symbol]/analysis — MISS -> edge cache PUT -> HIT, plus 400 on bad ticker
  const secMarketCap = loadFromRoot('lib/stock-core/src/sec-market-cap.ts');
  const avgVol = secMarketCap.computeAvgVolume([{ volume: 100 }, { volume: 200 }, { volume: 300 }], 2);
  assert.equal(avgVol, 250, 'computeAvgVolume must average the last N bars');

  const secNowMs = Date.parse('2026-12-27T00:00:00Z');
  const secInfo = await secMarketCap.getSecMarketCap('AAPL', 250, {
    nowMs: secNowMs,
    skipCache: true,
    fetchImpl: async (url) => {
      if (url.includes('company_tickers.json')) {
        return new Response(JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL' }, 1: { cik_str: 1067983, ticker: 'BRK-B' } }), { status: 200 });
      }
      if (url.includes('CIK0000320193/dei/')) {
        return new Response(JSON.stringify({ units: { shares: [{ end: '2026-10-23', val: 14_000_000_000, form: '10-K' }] } }), { status: 200 });
      }
      return new Response('', { status: 404 });
    },
  });
  assert.equal(secInfo.marketCap, 3_500_000_000_000);
  assert.equal(secInfo.marketCapAsOf, '2026-10-23');
  assert.equal(secInfo.marketCapSource, 'SEC 10-K (2026-10-23)');

  // Stale share counts (>550 days old, e.g. BRK-B legacy Class A) must be ignored
  const staleInfo = await secMarketCap.getSecMarketCap('BRK-B', 450, {
    nowMs: secNowMs,
    skipCache: true,
    fetchImpl: async (url) => {
      if (url.includes('company_tickers.json')) {
        return new Response(JSON.stringify({ 0: { cik_str: 1067983, ticker: 'BRK-B' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ units: { shares: [{ end: '2015-09-30', val: 1_643_316, form: '10-Q' }] } }), { status: 200 });
    },
  });
  assert.equal(staleInfo, null, 'Stale SEC share counts older than 18 months must be rejected');

  // Guard against XBRL share counts mis-scaled in thousands (cap < 1 day dollar volume)
  const badUnitInfo = await secMarketCap.getSecMarketCap('TEM', 66, {
    nowMs: secNowMs,
    skipCache: true,
    minMarketCap: 500_000_000,
    fetchImpl: async (url) => {
      if (url.includes('company_tickers.json')) {
        return new Response(JSON.stringify({ 0: { cik_str: 1717115, ticker: 'TEM' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ units: { shares: [{ end: '2026-09-30', val: 180_049, form: '10-Q' }] } }), { status: 200 });
    },
  });
  assert.equal(badUnitInfo, null, 'Mis-scaled XBRL share counts below 1-day dollar volume must be rejected');

  const analysisCaches = makeFakeCaches();
  const analysisFn = loadFromRoot(
    'functions/api/stocks/[symbol]/analysis.ts',
    {
      '../../../../lib/stock-core': {
        ...stockService,
        computeAvgVolume: secMarketCap.computeAvgVolume,
        getSecMarketCap: async () => secInfo,
      },
    },
    { caches: analysisCaches.api },
  );
  const badRes = await analysisFn.onRequestGet({
    params: { symbol: '../bad' },
    request: new Request('https://levelscope.pages.dev/api/stocks/..%2Fbad/analysis'),
  });
  assert.equal(badRes.status, 400);

  fetchImpl = async (url) => {
    if (url.includes('interval=5m')) return { ok: false, status: 404 };
    return {
      ok: true,
      status: 200,
      json: async () => yahooDailyPayload('TEST', ['2026-12-16', '2026-12-17', '2026-12-18'], [100, 102, 104]),
    };
  };
  const pendingWaits = [];
  const miss = await analysisFn.onRequestGet({
    params: { symbol: 'test' },
    request: new Request('https://levelscope.pages.dev/api/stocks/test/analysis?unused=1'),
    waitUntil: (p) => pendingWaits.push(p),
  });
  await Promise.all(pendingWaits);
  assert.equal(miss.status, 200);
  assert.equal(miss.headers.get('X-Cache-Status'), 'MISS');
  assert.equal(analysisCaches.puts, 1, 'Canonical GET MISS must write to edge cache');
  const missJson = await miss.json();
  assert.equal(missJson.price, 104);

  const hit = await analysisFn.onRequestGet({
    params: { symbol: 'TEST' },
    request: new Request('https://levelscope.pages.dev/api/stocks/TEST/analysis'),
  });
  assert.equal(hit.status, 200);
  assert.equal(hit.headers.get('X-Cache-Status'), 'HIT');
  assert.equal((await hit.json()).price, 104);

  const headRes = await analysisFn.onRequestHead({
    params: { symbol: 'TEST' },
    request: new Request('https://levelscope.pages.dev/api/stocks/TEST/analysis', { method: 'HEAD' }),
  });
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('Content-Type'), 'application/json');
  assert.equal(await headRes.text(), '');

  // Non-US exchange timezone bar date formatting (23:00 UTC on Nov 25 is Nov 26 in Australia/Sydney)
  fetchImpl = async (url) => {
    if (url.includes('interval=5m')) return { ok: false, status: 404 };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        chart: {
          result: [
            {
              meta: {
                symbol: 'CBA.AX',
                currency: 'AUD',
                exchangeTimezoneName: 'Australia/Sydney',
                regularMarketPrice: 120,
                regularMarketTime: Math.floor(Date.parse('2026-11-27T04:00:00Z') / 1000),
              },
              timestamp: [
                Math.floor(Date.parse('2026-11-25T23:00:00Z') / 1000),
                Math.floor(Date.parse('2026-11-26T23:00:00Z') / 1000),
              ],
              indicators: {
                quote: [{ open: [115, 118], high: [119, 121], low: [114, 117], close: [118, 120], volume: [1000, 1100] }],
              },
            },
          ],
        },
      }),
    };
  };
  const sydRes = await stockService.getOrFetchAnalysis('CBA.AX', true);
  assert.equal(sydRes.candles[0].date, '2026-11-26', 'Bar date must use exchange timezone, not UTC');
  assert.equal(sydRes.candles[1].date, '2026-11-27', 'Bar date must use exchange timezone, not UTC');

  // 2c. CRITICAL regression: incremental POST /refresh with client candles MUST NOT poison edge or isolate cache
  const refreshCaches = makeFakeCaches();
  const refreshFn = loadFromRoot(
    'functions/api/stocks/[symbol]/refresh.ts',
    { '../../../../lib/stock-core': stockService },
    { caches: refreshCaches.api },
  );
  const poisonedCandles = [
    { date: '2026-12-10', open: 999, high: 1005, low: 995, close: 999, volume: 1000 },
    { date: '2026-12-11', open: 999, high: 1005, low: 995, close: 999, volume: 1000 },
  ];
  const incRes = await refreshFn.onRequestPost({
    params: { symbol: 'POISON' },
    request: new Request('https://levelscope.pages.dev/api/stocks/POISON/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ since: '2026-12-11', candles: poisonedCandles }),
    }),
  });
  assert.equal(incRes.status, 200);
  assert.equal(incRes.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(refreshCaches.puts, 0, 'Incremental refresh MUST NOT call cfCaches.put');
  const incJson = await incRes.json();
  assert.equal(incJson.refreshMeta.mode, 'incremental');

  // Verify shared isolate cache was NOT poisoned: next GET must fetch fresh canonical data from Yahoo
  const beforeCalls = fetchedUrls.length;
  fetchImpl = async (url) => {
    if (url.includes('interval=5m')) return { ok: false, status: 404 };
    return {
      ok: true,
      status: 200,
      json: async () => yahooDailyPayload('POISON', ['2026-12-17', '2026-12-18'], [50, 52]),
    };
  };
  const freshAfterPoison = await stockService.getOrFetchAnalysis('POISON', false);
  assert(fetchedUrls.length > beforeCalls, 'GET after incremental POST must not return client-poisoned isolate cache');
  assert.equal(freshAfterPoison.candles.some((c) => c.close === 999), false, 'Client-supplied candles must never leak to other callers');

  // 2d. Oversized POST body (> 512 KB), > 2000 candles, and invalid JSON cleanly fall back to full refresh
  const oversized = JSON.stringify({
    since: '2026-12-11',
    candles: Array.from({ length: 2001 }, (_, i) => ({
      date: '2026-12-10', open: 10, high: 12, low: 9, close: 11, volume: i,
    })),
  });
  const overRes = await refreshFn.onRequestPost({
    params: { symbol: 'OVER' },
    request: new Request('https://levelscope.pages.dev/api/stocks/OVER/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: oversized,
    }),
  });
  assert.equal(overRes.status, 200);
  assert.equal((await overRes.json()).refreshMeta.mode, 'full', 'Oversized candles must fall back to full refresh');

  const badJsonRes = await refreshFn.onRequestPost({
    params: { symbol: 'BADJSON' },
    request: new Request('https://levelscope.pages.dev/api/stocks/BADJSON/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    }),
  });
  assert.equal(badJsonRes.status, 200);
  assert.equal((await badJsonRes.json()).refreshMeta.mode, 'full', 'Malformed JSON must fall back to full refresh');

  // 2e. Pre-Market quote must NOT appear as extendedHours during live regular trading session
  const nowSec = Math.floor(Date.now() / 1000);
  fetchImpl = async (url) => {
    if (url.includes('interval=5m')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          chart: {
            result: [
              {
                meta: {
                  symbol: 'LIVE',
                  hasPrePostMarketData: true,
                  regularMarketPrice: 200,
                  chartPreviousClose: 195,
                  currentTradingPeriod: {
                    pre: { start: nowSec - 14400, end: nowSec - 3600 },
                    regular: { start: nowSec - 3600, end: nowSec + 14400 },
                    post: { start: nowSec + 14400, end: nowSec + 28800 },
                  },
                },
                timestamp: [nowSec - 7200, nowSec - 120],
                indicators: { quote: [{ close: [210, 200] }] },
              },
            ],
          },
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => yahooDailyPayload('LIVE', ['2026-12-17', '2026-12-18'], [190, 195]),
    };
  };
  const liveAnalysis = await stockService.getOrFetchAnalysis('LIVE', true);
  assert.equal(liveAnalysis.extendedHours, undefined, 'Pre-Market must be suppressed during active regular session');

  // 2f. Failover query1 -> query2 on 429, plus 404 propagation
  const failoverHosts = [];
  fetchImpl = async (url) => {
    failoverHosts.push(new URL(url).host);
    if (url.includes('query1.finance.yahoo.com')) return { ok: false, status: 429 };
    if (url.includes('interval=5m')) return { ok: false, status: 404 };
    return {
      ok: true,
      status: 200,
      json: async () => yahooDailyPayload('RETRY', ['2026-12-17', '2026-12-18'], [10, 11]),
    };
  };
  const retried = await stockService.getOrFetchAnalysis('RETRY', true);
  assert.equal(retried.price, 11);
  assert(failoverHosts.includes('query1.finance.yahoo.com') && failoverHosts.includes('query2.finance.yahoo.com'), 'Must fail over from query1 to query2 on 429');

  fetchImpl = async () => ({ ok: false, status: 404 });
  await assert.rejects(stockService.getOrFetchAnalysis('MISSING', true), (err) => err.status === 404);

  // 3. /api/stocks/[symbol]/events — URL scheme filter, own-property lookup, upstream failure resilience
  const eventsFn = loadFromRoot(
    'functions/api/stocks/[symbol]/events.ts',
    {},
    {
      AbortSignal: { timeout: () => undefined },
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          news: [
            { title: 'XSS attempt', publisher: 'Evil', link: 'javascript:alert(1)', providerPublishTime: nowSec },
            { title: 'Data attempt', publisher: 'Evil', link: 'data:text/html,<script>', providerPublishTime: nowSec },
            { title: 'Legit article', publisher: 'Reuters', link: 'https://example.com/news', providerPublishTime: nowSec },
          ],
        }),
      }),
    },
  );
  const evRes = await eventsFn.onRequestGet({
    params: { symbol: 'constructor' },
    request: new Request('https://levelscope.pages.dev/api/stocks/constructor/events'),
  });
  assert.equal(evRes.status, 200);
  const evJson = await evRes.json();
  assert.equal(evJson.news.length, 1, 'Non-http(s) news URLs must be stripped');
  assert.equal(evJson.news[0].link, 'https://example.com/news');
  assert.equal(evJson.events[0].title, 'Estimated Next Earnings Release', 'Prototype keys must not leak from KNOWN_EVENTS');

  const eventsOffline = loadFromRoot(
    'functions/api/stocks/[symbol]/events.ts',
    {},
    {
      AbortSignal: { timeout: () => undefined },
      fetch: async () => { throw new Error('network down'); },
    },
  );
  const offlineRes = await eventsOffline.onRequestGet({
    params: { symbol: 'NVDA' },
    request: new Request('https://levelscope.pages.dev/api/stocks/NVDA/events'),
  });
  assert.equal(offlineRes.status, 200);
  assert.deepEqual((await offlineRes.json()).news, []);

  // 4. /api/feedback + feedback-classifier (consent gate, redaction, fingerprinting, GitHub create vs +1 dedup)
  const classifier = loadFromRoot('lib/stock-core/src/feedback-classifier.ts', {}, {
    crypto: globalThis.crypto,
    TextEncoder: globalThis.TextEncoder,
  });
  let ghFetchCalls = [];
  let ghSearchResult = [];
  const feedbackFn = loadFromRoot(
    'functions/api/feedback.ts',
    { '../../lib/stock-core/src/feedback-classifier': classifier },
    {
      AbortSignal: { timeout: () => undefined },
      fetch: async (url, init) => {
        ghFetchCalls.push({ url, method: init?.method || 'GET', body: init?.body });
        if (url.includes('/search/issues')) {
          return { ok: true, status: 200, json: async () => ({ items: ghSearchResult }) };
        }
        if (url.includes('/reactions')) {
          return { ok: true, status: 201, json: async () => ({}) };
        }
        if (url.includes('/comments')) {
          return { ok: true, status: 201, json: async () => ({}) };
        }
        if (url.includes('/issues')) {
          return { ok: true, status: 201, json: async () => ({ number: 99, html_url: 'https://github.com/sethusrinivasan/levelscope/issues/99' }) };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      },
    },
  );

  // 4a. Unconsented request rejected (400)
  const noConsent = await feedbackFn.onRequestPost({
    request: new Request('https://levelscope.pages.dev/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ schemaVersion: 1, consent: { explicitUserConsent: false }, events: [] }),
    }),
  });
  assert.equal(noConsent.status, 400, 'Feedback without explicit consent must return 400');

  // 4b. Oversized (>256 KB) rejected (413)
  const bigFb = await feedbackFn.onRequestPost({
    request: new Request('https://levelscope.pages.dev/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'content-length': String(300 * 1024) },
      body: 'x',
    }),
  });
  assert.equal(bigFb.status, 413);

  // 4c. Server-side redaction + dry-run classification when token unset
  const leakyBundle = {
    schemaVersion: 1,
    app: { name: 'LevelScope', version: '1.0.0', buildNumber: '45', deployedAt: '2026-12-26 16:00:00 UTC' },
    environment: { platform: 'android', viewport: '390x844', currentPath: '/portfolio' },
    consent: { explicitUserConsent: true },
    userFeedback: {
      category: 'bug',
      message: 'Failed for alice@example.com from 192.168.1.55 @admin #123 ghp_1234567890abcdefghijklmno',
    },
    events: [
      {
        ts: '2026-12-26T16:00:00Z',
        kind: 'api',
        name: 'GET /api/stocks/PLTR/analysis?token=abc',
        detail: { status: 429, ok: false, durationMs: 320, cfRay: 'abc123-HNL', traceId: 'tr-123', shares: 99, averageCost: 50 },
      },
    ],
  };
  const dryRes = await feedbackFn.onRequestPost({
    request: new Request('https://levelscope.pages.dev/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(leakyBundle),
    }),
  });
  assert.equal(dryRes.status, 200);
  const dryJson = await dryRes.json();
  assert.equal(dryJson.mode, 'analyzed_only');
  assert.equal(dryJson.classification.category, 'api-rate-limit');
  assert.equal(dryJson.classification.severity, 'P1');
  assert.equal(dryJson.classification.topEndpoint, '/api/stocks/:symbol/analysis');
  assert(!dryJson.classification.issueBody.includes('alice@example.com'));
  assert(!dryJson.classification.issueBody.includes('192.168.1.55'));
  assert(!dryJson.classification.issueBody.includes('ghp_1234567890'));
  assert(!dryJson.classification.issueBody.includes('@admin'), 'Mentions must be defused with zero-width space');
  assert(!dryJson.classification.issueBody.includes('#123'), 'Issue refs must be defused');
  assert(!dryJson.classification.issueBody.includes('99'), 'Redacted shares count must not leak');

  // 4d. Creates new GitHub issue when no matching fingerprint exists
  ghFetchCalls = [];
  ghSearchResult = [];
  const createRes = await feedbackFn.onRequestPost({
    env: { GITHUB_FEEDBACK_TOKEN: 'fake-token', GITHUB_FEEDBACK_REPO: 'sethusrinivasan/levelscope' },
    request: new Request('https://levelscope.pages.dev/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(leakyBundle),
    }),
  });
  assert.equal(createRes.status, 201);
  assert.equal((await createRes.json()).mode, 'created');
  assert(ghFetchCalls.some((c) => c.method === 'POST' && c.url.endsWith('/issues')));

  // 4e. Deduplicates & posts +1 reaction/comment when matching open fingerprint exists
  ghFetchCalls = [];
  ghSearchResult = [{ number: 42, html_url: 'https://github.com/sethusrinivasan/levelscope/issues/42' }];
  const dedupRes = await feedbackFn.onRequestPost({
    env: { GITHUB_FEEDBACK_TOKEN: 'fake-token', GITHUB_FEEDBACK_REPO: 'sethusrinivasan/levelscope' },
    request: new Request('https://levelscope.pages.dev/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(leakyBundle),
    }),
  });
  assert.equal(dedupRes.status, 200);
  const dedupJson = await dedupRes.json();
  assert.equal(dedupJson.mode, 'deduplicated');
  assert.equal(dedupJson.issueNumber, 42);
  assert(ghFetchCalls.some((c) => c.url.includes('/issues/42/reactions')));
  assert(ghFetchCalls.some((c) => c.url.includes('/issues/42/comments')));

  console.log('PASS: API functions (healthz, analysis MISS/HIT, ticker validation, refresh cache-poisoning prevention & body limits, regular-session pre-market suppression, query1->query2 failover, events URL filtering & prototype guard, feedback auto-triage/redaction/GitHub +1 dedup).');
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
