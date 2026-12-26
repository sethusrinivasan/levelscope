const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relPath, dependencies = {}, extraGlobals = {}) {
  const fullPath = path.join(__dirname, '..', relPath);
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
    setTimeout,
    clearTimeout,
    encodeURIComponent,
    ...extraGlobals,
    require: (name) => {
      assert(name in dependencies, `Unexpected dependency in ${relPath}: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}

async function run() {
  const fr = load('lib/flight-recorder.ts');
  const recorder = new fr.FlightRecorder({ maxEvents: 10, maxBytes: 2048 });

  // 1. Redaction of sensitive keys, Bearer tokens, emails, and query strings
  recorder.record('interaction', 'save_attempt', {
    role: 'button',
    target: 'portfolio-save',
    shares: 42,
    averageCost: 137.5,
    costBasis: 5775,
    csv: 'Date,StockTicker,Quantity,PurchasePrice',
    token: 'super-secret',
    note: 'Contact user@example.com with Bearer abc.def.ghi',
  });
  const first = recorder.getEvents()[0];
  assert.equal(first.detail.target, 'portfolio-save');
  assert.equal(first.detail.shares, '[REDACTED]');
  assert.equal(first.detail.averageCost, '[REDACTED]');
  assert.equal(first.detail.costBasis, '[REDACTED]');
  assert.equal(first.detail.csv, '[REDACTED]');
  assert.equal(first.detail.token, '[REDACTED]');
  assert(!String(first.detail.note).includes('user@example.com'), 'Inline emails must be redacted');
  assert(!String(first.detail.note).includes('abc.def.ghi'), 'Bearer tokens must be redacted');
  assert.equal(fr.normalizeEndpoint('https://levelscope.pages.dev/api/stocks/PLTR/analysis?secret=1'), '/api/stocks/:symbol/analysis');

  // 2. Bounded ring buffer rotates oldest events
  for (let i = 0; i < 15; i++) {
    recorder.record('navigation', 'route_change', { path: `/step-${i}` });
  }
  const stats = recorder.getStats();
  assert(stats.eventCount <= 10, 'Event count must stay within maxEvents');
  assert(stats.droppedCount >= 6, 'Dropped counter must track rotated events');

  // 3. Pause stops recording; resume restarts; clear wipes storage
  const store = new Map();
  const storage = {
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => { store.set(k, v); },
    removeItem: async (k) => { store.delete(k); },
  };
  await recorder.attachStorage(storage);
  recorder.setEnabled(false);
  const countPaused = recorder.getStats().eventCount;
  recorder.record('interaction', 'should_ignore');
  assert.equal(recorder.getStats().eventCount, countPaused, 'Paused recorder must ignore normal events');
  recorder.setEnabled(true);
  await recorder.clear();
  assert.equal(recorder.getStats().eventCount, 0);
  assert.equal(store.has(fr.FLIGHT_RECORDER_STORAGE_KEY), false);

  // 4. Corrupt persisted storage does not crash attachStorage
  const fresh = new fr.FlightRecorder();
  await fresh.attachStorage({
    getItem: async () => '{bad-json',
    setItem: async () => {},
    removeItem: async () => {},
  });
  assert.equal(fresh.getStats().eventCount, 0);

  // 5. Consent gate on central upload & GitHub/mailto URL builders
  let fetchCalled = false;
  const shareMod = load(
    'lib/feedback-share.ts',
    {
      'react-native': { Platform: { OS: 'web' } },
      'expo-document-picker': {},
      'expo-file-system': { Directory: class {}, File: class {}, Paths: { document: 'docs' } },
      'expo-sharing': {},
    },
    {
      fetch: async () => {
        fetchCalled = true;
        return { ok: true, status: 200, json: async () => ({ id: 'fb-1' }) };
      },
      process: { env: {} },
    },
  );
  fresh.record('error', 'window.error', { message: 'boom' });
  const unconsented = fresh.buildBundle({
    app: { name: 'LevelScope', version: '1.0.0', buildNumber: '42', deployedAt: '2026-12-26 16:00:00 UTC' },
    environment: { platform: 'web', viewport: '390x844', currentPath: '/order-book' },
    explicitUserConsent: false,
    includeLogs: true,
    includeScreenshot: false,
    userFeedback: { category: 'bug', message: 'Chart flickered' },
  });
  await assert.rejects(
    shareMod.submitFeedbackToCentralEndpoint(unconsented, 'https://example.com/api/feedback'),
    /consent/i,
  );
  assert.equal(fetchCalled, false, 'Central upload must never run without explicit consent');

  const consented = { ...unconsented, consent: { ...unconsented.consent, explicitUserConsent: true } };
  await assert.rejects(shareMod.submitFeedbackToCentralEndpoint(consented, ''), /not configured/i);
  const uploaded = await shareMod.submitFeedbackToCentralEndpoint(consented, 'https://example.com/api/feedback');
  assert.equal(fetchCalled, true);
  assert.equal(uploaded.id, 'fb-1');

  const ghUrl = shareMod.buildGitHubIssueUrl(consented);
  assert(ghUrl.startsWith('https://github.com/sethusrinivasan/levelscope/issues/new?'));
  assert(ghUrl.includes('Chart%20flickered'));
  const mailUrl = shareMod.buildMailtoUrl(consented);
  assert(mailUrl.startsWith('mailto:sethusrinivasan@gmail.com?'));

  // 6. Verify every page renders Disclaimer (build # + deploy date + feedback link) and /feedback is registered
  const rootLayout = fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8');
  assert(rootLayout.includes('FlightRecorderProvider'), '_layout must mount FlightRecorderProvider');
  assert(rootLayout.includes('name="feedback"'), '_layout must register feedback route');
  assert(rootLayout.indexOf('FlightRecorderProvider') < rootLayout.indexOf('<LaunchDisclaimer>'), 'FlightRecorderProvider must start before LaunchDisclaimer');

  for (const rel of [
    'app/(tabs)/index.tsx',
    'app/(tabs)/watchlist.tsx',
    'app/(tabs)/portfolio.tsx',
    'app/(tabs)/order-book.tsx',
    'app/(tabs)/learn.tsx',
    'app/about-data.tsx',
    'app/feedback.tsx',
    'app/+not-found.tsx',
  ]) {
    const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
    assert(src.includes('<Disclaimer />'), `${rel} must render unified <Disclaimer /> footer`);
  }

  console.log('PASS: flight recorder redaction, ring-buffer bounds, persistence/corruption recovery, consent-gated sharing, URL builders, and footer coverage on all pages.');
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
