const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    module, exports: module.exports,
    require: name => {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
      return dependencies[name];
    },
    ...globals,
  });
  return module.exports;
}
const state = load('context/portfolio-state.ts');
const { buildPortfolioCsv, localSnapshotDate } = load('lib/portfolio-export.ts', { '../context/portfolio-state': state });
const { parsePortfolioCsv } = load('lib/portfolio-import.ts', { '../context/portfolio-state': state });
const holdings = Object.freeze({
  PLTR: Object.freeze({ shares: 4, averageCost: 137.5, currency: 'USD' }),
  TINY: Object.freeze({ shares: 1e-10, averageCost: 2e-8, currency: 'USD' }),
  FRACTION: Object.freeze({ shares: 0.2, averageCost: 0.1, currency: 'EUR' }),
  GIFT: Object.freeze({ shares: 2, averageCost: 0, currency: 'USD' }),
});
const watchlist = Object.freeze(['GIFT', 'PLTR', 'NVDA', 'TINY', 'FRACTION']);
const original = JSON.stringify({ holdings, watchlist });
const csv = buildPortfolioCsv(holdings, watchlist, '2026-11-25');
assert(csv.startsWith('\uFEFFDate,StockTicker,Quantity,PurchasePrice\r\n'));
assert(csv.includes('2026-11-25,TINY,0.0000000001,0.00000002\r\n'));
assert(!csv.includes('NVDA'));
const restored = parsePortfolioCsv(csv);
assert.equal(restored.positions.map(p => p.symbol).join(','), 'GIFT,PLTR,TINY,FRACTION');
for (const p of restored.positions) {
  assert.equal(p.shares, holdings[p.symbol].shares);
  assert.equal(p.averageCost, holdings[p.symbol].averageCost);
}
assert.equal(JSON.stringify({ holdings, watchlist }), original);
assert.equal(localSnapshotDate(new Date(2026, 0, 5, 23, 1)), '2026-01-05');
assert.throws(() => buildPortfolioCsv({}, [], '2026-11-25'), /Record shares/);
assert.throws(() => buildPortfolioCsv(holdings, watchlist, '2026-02-30'), /valid export date/);
assert.throws(() => buildPortfolioCsv({ PLTR: { ...holdings.PLTR, shares: NaN } }, [], '2026-11-25'));

async function checkSaving() {
  let os = 'web', available = true, downloaded, clicked = false, removed = false, revoked;
  const files = [], shared = [], timers = [];
  const anchor = { click: () => { clicked = true; }, remove: () => { removed = true; } };
  const { savePortfolioFile } = load('lib/save-portfolio-file.ts', {
    'react-native': { Platform: { get OS() { return os; } } },
    'expo-file-system': {
      Paths: { document: 'documents' },
      Directory: class { create(options) { assert(options.idempotent); } },
      File: class {
        constructor(_, name) { this.uri = `file:///documents/portfolio-exports/${name}`; }
        create() {}
        write(text) { files.push({ uri: this.uri, text }); }
      },
    },
    'expo-sharing': {
      __esModule: true,
      isAvailableAsync: async () => available,
      shareAsync: async (uri, options) => shared.push({ uri, options }),
    },
  }, {
    Blob,
    URL: { createObjectURL: blob => { downloaded = blob; return 'blob:portfolio'; }, revokeObjectURL: url => { revoked = url; } },
    document: { createElement: () => anchor, body: { appendChild: () => {} } },
    setTimeout: fn => timers.push(fn),
  });
  assert.equal(await savePortfolioFile(csv, 'portfolio.csv'), 'download');
  assert(clicked && removed);
  assert.equal(anchor.download, 'portfolio.csv');
  // Blob.text() decodes UTF-8 and strips its BOM; the downloaded bytes retain it.
  assert.equal(await downloaded.text(), csv.replace(/^\uFEFF/, ''));
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), Buffer.from(csv, 'utf8'));
  timers.forEach(fn => fn());
  assert.equal(revoked, 'blob:portfolio');
  for (os of ['ios', 'android']) {
    assert.equal(await savePortfolioFile(csv, `${os}.csv`), 'share');
    assert.equal(files.at(-1).text, csv);
    assert.equal(shared.at(-1).uri, files.at(-1).uri);
    assert.equal(shared.at(-1).options.mimeType, 'text/csv');
    assert.equal(shared.at(-1).options.UTI, 'public.comma-separated-values-text');
  }
  available = false;
  await assert.rejects(savePortfolioFile(csv, 'unavailable.csv'), /not available/);
  assert.equal(files.length, 2);
  console.log('PASS: CSV round-trip, fractional/exponent precision, zero cost, watchlist ordering, unchanged holdings, browser download and iPhone/Android save/share adapters.');
}
checkSaving().catch(error => { console.error(error); process.exitCode = 1; });
