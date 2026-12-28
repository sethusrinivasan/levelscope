const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relPath) {
  const fullPath = path.join(__dirname, '..', relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(transpiled, {
    module,
    exports: module.exports,
    Date, Math, JSON, Map, Set, Array, Object, Number, String, Boolean, Error, RegExp,
    require: (name) => { throw new Error(`Unexpected dependency in ${relPath}: ${name}`); },
  });
  return module.exports;
}

const ps = load('context/portfolio-state.ts');

// 1. Fresh install defaults to static S&P 500 Top 10
const fresh = ps.restorePortfolio(null, null);
assert.deepEqual(
  [...fresh.watchlist],
  ['AAPL', 'GOOGL', 'MSFT', 'NVDA', 'AMZN', 'AVGO', 'META', 'TSLA', 'LLY', 'BRK-B'],
  'Default watchlist must be the static S&P 500 Top 10 by market cap',
);

// 2. Existing saved portfolio is preserved unchanged
const existingRaw = JSON.stringify({
  version: 1,
  watchlist: ['PLTR', 'NVDA'],
  holdings: { PLTR: { shares: 5, averageCost: 40, currency: 'USD' } },
});
const existing = ps.restorePortfolio(existingRaw, null);
assert.deepEqual([...existing.watchlist], ['PLTR', 'NVDA']);
assert.equal(existing.holdings.PLTR.shares, 5);

// 3. Built-in presets include S&P 500 Top 10, Buried, Potus, Buffet, Framer, BigBrain, ZeroGravity, Bill, Pelosi, and Cathy
const presetNames = ps.PRESET_WATCHLISTS.map((p) => p.name);
assert.deepEqual([...presetNames], ['S&P 500 Top 10', 'Buried', 'Potus', 'Buffet', 'Framer', 'BigBrain', 'ZeroGravity', 'Bill', 'Pelosi', 'Cathy']);
const buried = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Buried');
assert.deepEqual([...buried.tickers], ['MOH', 'LULU', 'SLM', 'BRKR', 'PFE', 'HAL']);
assert(buried.description && buried.description.includes('13F'));
const potus = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Potus');
assert(potus.tickers.includes('DJT') && potus.tickers.includes('GOOGL') && potus.tickers.includes('AAPL'));
assert(potus.description && potus.description.includes('OGE'));
const buffet = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Buffet');
assert.equal(buffet.tickers.length, 20, 'Buffet preset must contain top 20 Berkshire Hathaway holdings');
assert.equal(buffet.tickers[0], 'AAPL');
assert(buffet.tickers.includes('AXP') && buffet.tickers.includes('KO') && buffet.tickers.includes('DAL') && buffet.tickers.includes('NYT'));
assert(buffet.description && buffet.description.includes('13F'));
const framer = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Framer');
assert.equal(framer.tickers.length, 12);
assert(framer.tickers.includes('AAPL') && framer.tickers.includes('NVDA') && framer.tickers.includes('CRWD') && framer.tickers.includes('COST'));
assert(framer.description && framer.description.includes('Cramer'));
const bigBrain = ps.PRESET_WATCHLISTS.find((p) => p.name === 'BigBrain');
assert.deepEqual([...bigBrain.tickers], ['NVDA', 'SPCX', 'INTC', 'CRWV', 'COHR', 'SNPS', 'NOK', 'NBIS']);
assert(bigBrain.description && bigBrain.description.includes('Jensen Huang') && bigBrain.description.includes('13F'));
const zeroGravity = ps.PRESET_WATCHLISTS.find((p) => p.name === 'ZeroGravity');
assert.deepEqual([...zeroGravity.tickers], ['TSLA', 'SPCX']);
assert(zeroGravity.description && zeroGravity.description.includes('Elon Musk'));
const bill = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Bill');
assert.deepEqual([...bill.tickers], ['BRK-B', 'CNI', 'CAT', 'WM', 'DE', 'ECL', 'WMT', 'FDX', 'KOF', 'WCN', 'DLTR']);
assert(bill.description && bill.description.includes('Gates') && bill.description.includes('13F'));
const pelosi = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Pelosi');
assert.deepEqual([...pelosi.tickers], ['GOOGL', 'AMZN', 'AAPL', 'BE', 'INTC', 'AB']);
assert(pelosi.description && pelosi.description.includes('PTR'));
const cathy = ps.PRESET_WATCHLISTS.find((p) => p.name === 'Cathy');
assert.equal(cathy.tickers.length, 14);
assert(cathy.tickers.includes('TSLA') && cathy.tickers.includes('SPCX') && cathy.tickers.includes('ANT') && cathy.tickers.includes('PLTR'));
assert(cathy.description && cathy.description.includes('ARKK'));

// 4. Custom named watchlists: save, update, restore, corrupt JSON resilience, delete
let custom = ps.upsertNamedWatchlist([], '  My   Growth ', ['pltr', 'PLTR', 'nvda']);
assert.equal(custom.length, 1);
assert.equal(custom[0].name, 'My Growth');
assert.deepEqual([...custom[0].tickers], ['PLTR', 'NVDA']);

// Update existing case-insensitively
custom = ps.upsertNamedWatchlist(custom, 'my growth', ['tsla', 'aapl']);
assert.equal(custom.length, 1);
assert.deepEqual([...custom[0].tickers], ['TSLA', 'AAPL']);

// Cannot overwrite or delete built-in presets
assert.throws(() => ps.upsertNamedWatchlist(custom, 'buried', ['AAPL']), /built-in/i);
assert.throws(() => ps.upsertNamedWatchlist(custom, 'Potus', ['AAPL']), /built-in/i);
assert.throws(() => ps.deleteNamedWatchlist(custom, 'S&P 500 Top 10'), /built-in/i);
assert.throws(() => ps.upsertNamedWatchlist(custom, '   ', ['AAPL']), /1 and 40/i);
assert.throws(() => ps.upsertNamedWatchlist(custom, 'Empty', []), /at least one ticker/i);

// Round-trip & corrupt storage recovery
const restored = ps.restoreNamedWatchlists(JSON.stringify([
  ...custom,
  { name: 'Buried', tickers: ['FAKE'] }, // must ignore built-in collision
  { name: 'Bad', tickers: ['../bad'] },
]));
assert.equal(restored.length, 1);
assert.equal(restored[0].name, 'my growth');
assert.deepEqual([...ps.restoreNamedWatchlists('{broken-json')], []);

// Delete custom list cleanly
const afterDelete = ps.deleteNamedWatchlist(custom, 'MY GROWTH');
assert.equal(afterDelete.length, 0);

// 5. Loading a watchlist preserves held tickers (zero silent holding loss!)
const applied = ps.applyWatchlist(existing, buried.tickers);
assert.deepEqual([...applied.keptHeld], ['PLTR']);
assert.deepEqual([...applied.state.watchlist], ['MOH', 'LULU', 'SLM', 'BRKR', 'PFE', 'HAL', 'PLTR']);
assert.equal(applied.state.holdings.PLTR.shares, 5);

// 6. UI wiring check in watchlist.tsx
const watchlistSrc = fs.readFileSync(path.join(__dirname, '../app/(tabs)/watchlist.tsx'), 'utf8');
for (const id of ['watchlist-library', 'save-watchlist-input', 'save-watchlist-btn', 'watchlist-preset-status']) {
  assert(watchlistSrc.includes(id), `watchlist.tsx missing ${id}`);
}

console.log('PASS: S&P 500 Top 10 default watchlist, Buried & Potus presets, custom named watchlist save/load/delete/corrupt-recovery, built-in protection, held-ticker preservation, and Watchlist UI wiring.');
