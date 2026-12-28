const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function transpile(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  return ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
}

function load(relPath, dependencies, extraGlobals = {}) {
  const fullPath = path.join(__dirname, '..', relPath);
  const module = { exports: {} };
  vm.runInNewContext(transpile(fullPath), {
    module,
    exports: module.exports,
    ...extraGlobals,
    require: (name) => {
      assert(name in dependencies, `Unexpected dependency in ${relPath}: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}

function flatten(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(flatten);
  return [node, ...flatten(node.props?.children)];
}

function flatText(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(flatText).join('');
  return flatText(node.props?.children);
}

async function testFooterBuildInfo() {
  const react = {
    __esModule: true,
    default: {
      Fragment: 'fragment',
      createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    },
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
  };
  const ui = load(
    'components/ui.tsx',
    {
      react,
      'expo-router': { Link: 'link' },
      'react-native': {
        Animated: { View: 'animated-view', Value: class {} },
        Platform: { OS: 'web' },
        Pressable: 'pressable',
        StyleSheet: { hairlineWidth: 1 },
        Text: 'text',
        View: 'view',
      },
      '@expo/vector-icons': { Feather: 'icon' },
      'expo-haptics': { selectionAsync: async () => {} },
      '@/hooks/useColors': { useColors: () => ({ border: '#ccc', mutedForeground: '#666', primary: '#1f4e5a' }) },
    },
    {
      process: {
        env: {
          EXPO_PUBLIC_APP_VERSION: '1.0.0',
          EXPO_PUBLIC_BUILD_NUMBER: '42',
          EXPO_PUBLIC_BUILD_TIMESTAMP: '2026-12-03T22:00:00.000Z',
        },
      },
    },
  );
  const tree = ui.Disclaimer();
  const buildText = flatten(tree).find((n) => n.props?.testID === 'footer-build-info');
  assert(buildText, 'Footer must include build info testID');
  const rendered = flatText(buildText);
  assert(rendered.includes('v1.0.0'), 'Footer must display version');
  assert(rendered.includes('#42'), 'Footer must display build number');
  assert(rendered.includes('Deployed 2026-12-03 22:00:00 UTC'), 'Footer must display deployed timestamp');
  assert(rendered.includes('Cloudflare Pages'), 'Footer must display runtime environment label');
  const feedbackLink = flatten(tree).find((n) => n.props?.testID === 'footer-feedback-link');
  assert(feedbackLink, 'Footer must include feedback link');
  assert.equal(feedbackLink.props.href, '/feedback', 'Feedback link must route to /feedback');

  // Verify all 4 runtime environment labels: Local, Local AWS Emulator, Cloudflare Pages, AWS (<region>)
  const makeUi = (env, globals = {}) =>
    load(
      'components/ui.tsx',
      {
        react,
        'expo-router': { Link: 'link' },
        'react-native': {
          Animated: { View: 'animated-view', Value: class {} },
          Platform: { OS: 'web' },
          Pressable: 'pressable',
          StyleSheet: { hairlineWidth: 1 },
          Text: 'text',
          View: 'view',
        },
        '@expo/vector-icons': { Feather: 'icon' },
        'expo-haptics': { selectionAsync: async () => {} },
        '@/hooks/useColors': { useColors: () => ({ border: '#ccc', mutedForeground: '#666', primary: '#1f4e5a' }) },
      },
      { process: { env }, ...globals },
    );

  assert.equal(
    makeUi({}, { window: { location: { hostname: '127.0.0.1' } } }).resolveRuntimeLabel(),
    'Local',
  );
  assert.equal(
    makeUi(
      {},
      {
        window: { location: { hostname: '127.0.0.1' } },
        document: { querySelector: () => ({ getAttribute: () => 'Local AWS Emulator' }) },
      },
    ).resolveRuntimeLabel(),
    'Local AWS Emulator',
  );
  assert.equal(
    makeUi({}, { window: { location: { hostname: 'levelscope.pages.dev' } } }).resolveRuntimeLabel(),
    'Cloudflare Pages',
  );
  assert.equal(
    makeUi({ EXPO_PUBLIC_DEPLOY_TARGET: 'aws', EXPO_PUBLIC_AWS_REGION: 'us-west-2' }).resolveRuntimeLabel(),
    'AWS (us-west-2)',
  );
}

async function testIncrementalRefreshClientAndBackend() {
  const calls = [];
  const sampleCandles = [
    { date: '2026-12-01', open: 100, high: 105, low: 99, close: 104, volume: 1000 },
    { date: '2026-12-02', open: 104, high: 106, low: 102, close: 105, volume: 1100 },
  ];
  const refreshMod = load('lib/refresh-analysis.ts', {
    '@workspace/api-client-react': {
      getRefreshStockAnalysisUrl: (sym) => `/api/stocks/${sym}/refresh`,
      refreshStockAnalysis: async (sym) => {
        calls.push({ kind: 'full', sym });
        return { symbol: sym, candles: sampleCandles, asOf: '2026-12-02' };
      },
      customFetch: async (url, init) => {
        calls.push({ kind: 'incremental', url, body: JSON.parse(init.body) });
        return { symbol: 'PLTR', candles: sampleCandles, asOf: '2026-12-02' };
      },
    },
  });

  await refreshMod.refreshStockIncremental('PLTR');
  assert.equal(calls[0].kind, 'full');

  await refreshMod.refreshStockIncremental('PLTR', {
    symbol: 'PLTR',
    asOf: '2026-12-02',
    candles: sampleCandles,
  });
  assert.equal(calls[1].kind, 'incremental');
  assert.equal(calls[1].url, '/api/stocks/PLTR/refresh');
  assert.equal(calls[1].body.since, '2026-12-02');
  assert.equal(calls[1].body.candles.length, 2);

  // Test backend incremental merge + recalculation from last retrieved data point
  const stockAnalysis = load('../../lib/stock-core/src/stock-analysis.ts', {});
  const marketQuote = load('../../lib/stock-core/src/market-quote.ts', {});
  const requestedUrls = [];
  const stockService = load(
    '../../lib/stock-core/src/stock-service.ts',
    {
      './stock-analysis': stockAnalysis,
      './market-quote': marketQuote,
    },
    {
      AbortSignal: { timeout: () => undefined },
      fetch: async (url) => {
        requestedUrls.push(url);
        if (url.includes('interval=5m')) {
          return { ok: false };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            chart: {
              result: [
                {
                  meta: {
                    symbol: 'PLTR',
                    longName: 'Palantir Technologies',
                    currency: 'USD',
                    fullExchangeName: 'NasdaqGS',
                    regularMarketPrice: 112,
                    regularMarketTime: Math.floor(Date.parse('2026-12-03T20:00:00Z') / 1000),
                    exchangeTimezoneName: 'America/New_York',
                  },
                  timestamp: [
                    Math.floor(Date.parse('2026-12-02T21:00:00Z') / 1000),
                    Math.floor(Date.parse('2026-12-03T21:00:00Z') / 1000),
                  ],
                  indicators: {
                    quote: [
                      {
                        open: [104, 106],
                        high: [106, 113],
                        low: [102, 105],
                        close: [105, 112],
                        volume: [1100, 1500],
                      },
                    ],
                  },
                },
              ],
            },
          }),
        };
      },
    },
  );

  const cachedHistory = [
    { date: '2026-11-28', open: 95, high: 98, low: 94, close: 97, volume: 900 },
    { date: '2026-11-29', open: 97, high: 100, low: 96, close: 99, volume: 950 },
    { date: '2026-12-01', open: 99, high: 105, low: 98, close: 104, volume: 1000 },
    { date: '2026-12-02', open: 104, high: 106, low: 102, close: 105, volume: 1100 },
  ];
  const updated = await stockService.getOrFetchAnalysis('PLTR', true, {
    since: '2026-12-02',
    candles: cachedHistory,
  });

  assert(requestedUrls.some((u) => u.includes('period1=') && u.includes('period2=')), 'Incremental refresh must request period1/period2 from last data point');
  assert.equal(updated.refreshMeta.mode, 'incremental');
  assert.equal(updated.refreshMeta.sinceRequested, '2026-12-02');
  assert.equal(updated.refreshMeta.newBarsCount, 1);
  assert.equal(updated.refreshMeta.totalBarsCount, 5);
  assert.equal(updated.asOf, '2026-12-03');
  assert.equal(updated.candles.length, 5);
}

function testDebugPanelAndMenuWiring() {
  const react = {
    __esModule: true,
    default: {
      Fragment: 'fragment',
      createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    },
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
  };
  let debugOn = false;
  let report = null;
  let clearedReportCount = 0;
  let clearedFlightCount = 0;
  const sampleEvents = [
    { seq: 1, ts: '2026-12-27T16:40:00.000Z', kind: 'interaction', name: 'debug_mode_toggled', detail: { enabled: true } },
    { seq: 2, ts: '2026-12-27T16:40:05.000Z', kind: 'interaction', name: 'google_auth_signin_tap', detail: { configured: false, platform: 'web' } },
  ];
  const { DebugRefreshPanel } = load('components/DebugRefreshPanel.tsx', {
    react,
    'react-native': {
      Pressable: 'pressable',
      StyleSheet: { hairlineWidth: 1, create: (s) => s },
      Text: 'text',
      View: 'view',
    },
    '@expo/vector-icons': { Feather: 'icon' },
    '@tanstack/react-query': { useQueryClient: () => ({ getQueryData: () => undefined }) },
    '@workspace/api-client-react': { getGetStockAnalysisQueryKey: (s) => [`/api/stocks/${s}/analysis`] },
    '@/hooks/useColors': { useColors: () => ({}) },
    '@/context/AppContext': { useApp: () => ({ symbol: 'PLTR', watchlist: ['PLTR', 'NVDA'], holdings: {} }) },
    '@/context/RefreshContext': {
      useRefresh: () => ({
        debugMode: debugOn,
        lastRefreshReport: report,
        clearLastRefreshReport: () => { clearedReportCount += 1; },
      }),
    },
    '@/components/ui': { Card: 'card', Eyebrow: 'eyebrow', F: {}, tap: () => {} },
    '@/lib/flight-recorder': {
      flightRecorder: {
        getEvents: () => sampleEvents,
        subscribe: () => () => {},
        clear: async () => { clearedFlightCount += 1; },
      },
    },
  });

  assert.equal(DebugRefreshPanel(), null, 'Debug panel must stay hidden when Debug is OFF');

  debugOn = true;
  report = {
    id: 1,
    source: 'Refresh price & recalculate all',
    startedAt: '2026-12-03T22:00:00.000Z',
    finishedAt: '2026-12-03T22:00:02.000Z',
    tickers: ['PLTR', 'NVDA'],
    entries: [
      {
        symbol: 'PLTR',
        mode: 'incremental',
        fromTimestamp: '2026-12-02T21:00:00.000Z',
        toTimestamp: '2026-12-03T21:00:00.000Z',
        fromDate: '2026-12-02',
        toDate: '2026-12-03',
        fetchedFromDate: '2026-12-02',
        fetchedToDate: '2026-12-03',
        newBarsCount: 1,
        totalBarsCount: 500,
        status: 'ok',
      },
      {
        symbol: 'NVDA',
        mode: 'full',
        fromTimestamp: null,
        toTimestamp: '2026-12-03T21:00:00.000Z',
        fromDate: null,
        toDate: '2026-12-03',
        fetchedFromDate: '2024-12-03',
        fetchedToDate: '2026-12-03',
        newBarsCount: 500,
        totalBarsCount: 500,
        status: 'ok',
      },
    ],
  };

  const debugTree = DebugRefreshPanel();
  const debugText = JSON.stringify(debugTree);
  assert(debugText.includes('PLTR, NVDA'), 'Debug panel must display exact set of tickers refreshed');
  assert(debugText.includes('2026-12-02 21:00:00 UTC'), 'Debug panel must show previous retrieved timestamp');
  assert(debugText.includes('2026-12-03 21:00:00 UTC'), 'Debug panel must show new retrieved timestamp');
  assert(debugText.includes('google_auth_signin_tap'), 'Debug panel must surface live flight-recorder auth events');
  assert(debugText.includes('debug_mode_toggled'), 'Debug panel must surface debug toggle log event');

  const clearBtn = flatten(debugTree).find((n) => n.props?.testID === 'debug-clear-logs-btn');
  assert(clearBtn, 'Debug panel must provide a Clear logs button');
  clearBtn.props.onPress();
  assert.equal(clearedReportCount, 1, 'Clear logs button must clear lastRefreshReport');
  assert.equal(clearedFlightCount, 1, 'Clear logs button must clear flightRecorder events');

  // Verify layout/screen/menu wiring
  const layoutSrc = fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8');
  assert(layoutSrc.includes('RefreshProvider'), '_layout must mount RefreshProvider');
  assert(layoutSrc.includes('name="about-data"'), '_layout must register about-data route');

  const indexSrc = fs.readFileSync(path.join(__dirname, '../app/(tabs)/index.tsx'), 'utf8');
  assert(indexSrc.includes('HeaderMenuBar'), 'Analyze screen must render HeaderMenuBar');
  assert(indexSrc.includes('showPosition && <PortfolioSummary'), 'Analyze screen must gate Your Position via showPosition toggle');
  assert(!indexSrc.includes('<Eyebrow>About this data</Eyebrow>'), 'About this data must be moved out of Analyze inline view');
  assert(!indexSrc.includes('testID="refresh-analysis"'), 'Duplicate Refresh & recalculate button must be removed from Analyze');
  assert(!indexSrc.includes('<DataFreshness'), 'Inline DataFreshness banner must be removed from Analyze');

  const refreshCtxSrc = fs.readFileSync(path.join(__dirname, '../context/RefreshContext.tsx'), 'utf8');
  assert(refreshCtxSrc.includes('showPosition: false'), 'Your Position toggle must default to off');

  const headerSrc = fs.readFileSync(path.join(__dirname, '../components/HeaderMenuBar.tsx'), 'utf8');
  for (const requiredId of ['menu-bar-refresh', 'debug-toggle', 'header-menu-btn', 'menu-toggle-position', 'menu-refresh-all', 'menu-about-data']) {
    assert(headerSrc.includes(requiredId), `HeaderMenuBar missing ${requiredId}`);
  }

  assert(fs.existsSync(path.join(__dirname, '../app/about-data.tsx')), 'about-data route file must exist');
}

async function testOvernightAndAfterHoursExtraction() {
  const stockAnalysis = load('../../lib/stock-core/src/stock-analysis.ts', {});
  const marketQuote = load('../../lib/stock-core/src/market-quote.ts', {});
  const nowSec = Math.floor(Date.now() / 1000);
  const postStart = nowSec - 8 * 3600;
  const postEnd = nowSec - 4 * 3600;
  const regularStart = nowSec - 14.5 * 3600;
  const regularEnd = postStart;
  const preStart = nowSec - 20 * 3600;
  const preEnd = regularStart;

  const stockService = load(
    '../../lib/stock-core/src/stock-service.ts',
    {
      './stock-analysis': stockAnalysis,
      './market-quote': marketQuote,
    },
    {
      AbortSignal: { timeout: () => undefined },
      fetch: async (url) => {
        if (url.includes('interval=5m')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              chart: {
                result: [
                  {
                    meta: {
                      symbol: 'NVDA',
                      hasPrePostMarketData: true,
                      regularMarketPrice: 150.57,
                      fulldayPrice: 144.07,
                      currentTradingPeriod: {
                        pre: { start: preStart + 86400, end: preEnd + 86400 },
                        regular: { start: regularStart + 86400, end: regularEnd + 86400 },
                        post: { start: postStart + 86400, end: postEnd + 86400 },
                      },
                      tradingPeriods: {
                        pre: [[{ start: preStart, end: preEnd }]],
                        regular: [[{ start: regularStart, end: regularEnd }]],
                        post: [[{ start: postStart, end: postEnd }]],
                      },
                    },
                    timestamp: [preEnd - 60, regularEnd - 60, postEnd - 2],
                    indicators: {
                      quote: [
                        {
                          close: [147.18, 150.57, 149.5],
                        },
                      ],
                    },
                  },
                ],
              },
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            chart: {
              result: [
                {
                  meta: {
                    symbol: 'NVDA',
                    longName: 'NVIDIA Corporation',
                    currency: 'USD',
                    fullExchangeName: 'NasdaqGS',
                    regularMarketPrice: 150.57,
                    regularMarketTime: regularEnd,
                    exchangeTimezoneName: 'America/New_York',
                  },
                  timestamp: [regularEnd - 86400, regularEnd],
                  indicators: {
                    quote: [
                      {
                        open: [150, 148],
                        high: [152, 151],
                        low: [149, 146],
                        close: [151.72, 150.57],
                        volume: [1000, 1200],
                      },
                    ],
                  },
                },
              ],
            },
          }),
        };
      },
    },
  );

  const analysis = await stockService.getOrFetchAnalysis('NVDA', true);
  assert(Array.isArray(analysis.extendedSessions), 'extendedSessions must be populated');
  assert.equal(analysis.extendedSessions.length, 2, 'Both Overnight and After Hours must be returned');
  assert.equal(analysis.extendedSessions[0].session, 'overnight');
  assert.equal(analysis.extendedSessions[0].label, 'Overnight');
  assert.equal(analysis.extendedSessions[0].price, 144.07);
  assert.equal(analysis.extendedSessions[1].session, 'post');
  assert.equal(analysis.extendedSessions[1].label, 'After Hours');
  assert.equal(analysis.extendedSessions[1].price, 149.5);
  assert.equal(analysis.extendedHours.session, 'overnight');
}

(async () => {
  await testFooterBuildInfo();
  await testIncrementalRefreshClientAndBackend();
  testDebugPanelAndMenuWiring();
  await testOvernightAndAfterHoursExtraction();
  console.log('PASS: footer build info, incremental refresh from last data point, Debug trace panel, Your Position toggle, menu bar actions, overnight/after-hours extraction, and About this data route.');
})();
