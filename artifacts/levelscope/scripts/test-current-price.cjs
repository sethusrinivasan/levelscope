const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, dependencies = {}) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(
    fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, {
    module, exports: module.exports,
    require: name => {
      assert(name in dependencies, `Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}
const portfolio = load('lib/portfolio.ts');
const { currentAnalysis } = load('lib/current-analysis.ts', { './portfolio': portfolio });
const { marketQuote } = load('../../lib/stock-core/src/market-quote.ts');
const { displayMethodology } = load('lib/analysis-wording.ts');
const epoch = date => Date.parse(date) / 1000;
const bars = [
  { timestamp: epoch('2026-11-24T14:30:00Z'), close: 95 },
  { timestamp: epoch('2026-11-25T14:30:00Z'), close: 100 },
];
const meta = {
  regularMarketPrice: 110, regularMarketTime: epoch('2026-11-27T15:00:00Z'),
  exchangeTimezoneName: 'America/New_York',
};
const quote = marketQuote(meta, bars);
assert.equal(quote.marketPreviousClose, 100, 'Holiday gap uses last actual trading close');
assert.equal(quote.marketPrice, 110);
const completed = marketQuote({
  ...meta, regularMarketPrice: 100, regularMarketTime: epoch('2026-11-25T21:00:00Z'),
}, bars);
assert.equal(completed.marketPreviousClose, 95, 'Same-session completed bar is not its own previous close');
const sydney = marketQuote({
  regularMarketPrice: 120, regularMarketTime: epoch('2026-11-27T04:30:00Z'),
  exchangeTimezoneName: 'Australia/Sydney',
}, [
  { timestamp: epoch('2026-11-25T23:00:00Z'), close: 100 }, // Nov 26 local
  { timestamp: epoch('2026-11-26T23:00:00Z'), close: 115 }, // Nov 27 local
]);
assert.equal(sydney.marketPreviousClose, 100, 'Session dates use exchange timezone, not UTC');
for (const bad of [
  { regularMarketPrice: 0 }, { regularMarketPrice: NaN },
  { regularMarketTime: NaN }, { regularMarketTime: epoch('2026-11-23T21:00:00Z') },
  { exchangeTimezoneName: 'Not/A_Zone' },
]) assert.equal(Object.keys(marketQuote({ ...meta, ...bad }, bars)).length, 0);
const raw = {
  symbol: 'TEST', price: 100, previousClose: 95, change: 5, changePercent: 100 * 5 / 95,
  asOf: '2026-11-25', fetchedAt: '2026-11-27T15:01:00Z', currency: 'USD',
  candles: [{ date: '2026-11-24', close: 95 }, { date: '2026-11-25', close: 100 }],
  levels: [90, 105, 110, 120].map(price => ({
    price, kind: price <= 100 ? 'support' : 'resistance',
    distancePercent: price - 100, confluence: 2,
  })),
  indicators: { ema20: 98, rsi14: 50, trend: 'Mixed' }, methodology: [],
  ...quote,
};
const original = JSON.stringify(raw);
const view = currentAnalysis(raw);
assert.equal(view.price, 110);
assert.equal(view.previousClose, 100);
assert.equal(view.change, 10);
assert(Math.abs(view.changePercent - 10) < 1e-10);
assert.equal(view.levels.map(l => l.kind).join(','), 'support,support,support,resistance');
assert(Math.abs(view.levels[1].distancePercent - (105 / 110 - 1) * 100) < 1e-10);
assert.equal(view.levels[1].confluence, 2);
assert.equal(view.candles, raw.candles);
assert.equal(view.indicators, raw.indicators);
assert.equal(view.fetchedAt, raw.fetchedAt, 'Never make cached data appear newly refreshed');
assert.equal(JSON.stringify(raw), original, 'Never mutate persisted daily analysis');
assert.equal(currentAnalysis(view).change, 10, 'Display projection is idempotent');
assert.equal(portfolio.positionPL({ shares: 2, averageCost: 80, currency: 'USD' }, view).value, 220);
const legacy = { ...raw, marketPreviousClose: undefined };
assert.equal(currentAnalysis(legacy).previousClose, 100);
assert.equal(currentAnalysis({ ...raw, ...completed }).previousClose, 95);
for (const invalid of [{ marketPrice: undefined }, { marketPriceAsOf: 'bad' }, { marketPriceAsOf: '2026-11-24T21:00:00Z' }]) {
  const fallback = { ...raw, ...invalid };
  assert.equal(currentAnalysis(fallback), fallback, 'Missing, invalid or older quotes use daily fallback');
  assert.equal(portfolio.valuationPrice(fallback).basis, 'close');
}
assert(displayMethodology('Price is the latest available completed daily close, not an intraday quote.').includes('previous trading session close'));
assert(displayMethodology('Zones at or below the latest daily close are support;').includes('displayed quote'));
console.log('PASS: intraday and closed sessions, holiday gaps, exchange timezone, quote validation, current prices/change/levels/P&L, legacy caches, daily fallback and unchanged cache timestamps.');
