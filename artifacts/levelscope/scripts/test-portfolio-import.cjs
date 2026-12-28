const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

// Exercise the device-side math and state transformations without native modules.
function load(file, modules = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
  }).outputText, {
    exports: module.exports, module,
    require: name => {
      if (!(name in modules)) throw new Error(`Unexpected test dependency: ${name}`);
      return modules[name];
    },
  });
  return module.exports;
}
const state = load('context/portfolio-state.ts');
const { parsePortfolioCsv, SAMPLE_PORTFOLIO_CSV } = load('lib/portfolio-import.ts', {
  '../context/portfolio-state': state,
});
const header = 'Date,StockTicker,Quantity,PurchasePrice\n';
const parsed = parsePortfolioCsv(SAMPLE_PORTFOLIO_CSV);
assert.equal(parsed.rowCount, 3);
assert.equal(parsed.positions.length, 2);
const pltr = parsed.positions[0];
assert.equal(pltr.symbol, 'PLTR');
assert.equal(pltr.shares, 4);
assert.equal(pltr.invested, 550);
assert.equal(pltr.averageCost, 137.5); // Not the unweighted mean of 100 and 200.
assert.equal(pltr.rowCount, 2);
assert.equal(pltr.firstDate, '2026-01-05');
assert.equal(pltr.lastDate, '2026-02-10');

const quoted = parsePortfolioCsv('\uFEFF PurchasePrice , Quantity , StockTicker , Date \r\n"1,000.50",.5," nvda ","2/29/2024"\r\n\r\n');
assert.equal(quoted.positions[0].symbol, 'NVDA');
assert.equal(quoted.positions[0].averageCost, 1000.5);
assert.equal(quoted.positions[0].shares, 0.5);
assert.equal(quoted.positions[0].firstDate, '2024-02-29');
assert.equal(parsePortfolioCsv(header + '2026-01-01,PLTR,1,0').positions[0].averageCost, 0);
assert.equal(parsePortfolioCsv(header + '2026-01-01,pltr,1,100\n2026-01-01,PLTR,1,100').positions[0].shares, 2);

for (const body of [
  '2026-01-01,PLTR,-1,100', '2026-01-01,PLTR,0,100',
  '2026-01-01,PLTR,1,-100', '2026-01-01,PLTR,NaN,100',
  '2026-01-01,PLTR,1,Infinity', '2026-01-01,PLTR,1e3,100',
  '2026-02-29,PLTR,1,100', '2026-13-01,PLTR,1,100',
  'not-a-date,PLTR,1,100', '2026-01-01,PLTR,,100',
  '2026-01-01,,1,100', '2026-01-01,INVALID SYMBOL,1,100',
  '2026-01-01,PLTR,1,100,extra', '2026-01-01,"PLTR,1,100',
  '2026-01-01,"PLTR"oops,1,100', '2026-01-01,P"LTR,1,100',
  '2026-01-01,PLTR,9007199254740991,2',
]) assert.throws(() => parsePortfolioCsv(header + body), undefined, body);
assert.throws(() => parsePortfolioCsv(header), /no purchases/);
assert.throws(() => parsePortfolioCsv('Date,Date,Quantity,PurchasePrice\n2026-01-01,PLTR,1,100'), /header/);
assert.throws(() => parsePortfolioCsv(header + '2026-01-01,PLTR,1,100\n2026-02-30,MSFT,2,200'), /Line 3/);
assert.throws(() => parsePortfolioCsv('é'.repeat(600000)), /1 MB/);
assert.throws(() => parsePortfolioCsv(header + '2026-01-01,PLTR,1,100\n'.repeat(5001)), /5000/);
assert.throws(() => parsePortfolioCsv(header + Array.from({ length: 101 }, (_, i) => `2026-01-01,T${i},1,10`).join('\n')), /100 unique/);

const initial = {
  version: 1, watchlist: ['AMZN', 'PLTR', 'NVDA'],
  holdings: {
    AMZN: { shares: 2, averageCost: 150, currency: 'USD' },
    PLTR: { shares: 9, averageCost: 50, currency: 'USD' },
  },
};
const input = Object.fromEntries(parsed.positions.map(p => [p.symbol, {
  shares: p.shares, averageCost: p.averageCost, currency: 'USD',
}]));
const original = JSON.stringify(initial);
const next = state.importPositions(initial, input);
assert.equal(JSON.stringify(initial), original);
assert.equal(next.watchlist.join(','), 'AMZN,PLTR,NVDA,MSFT');
assert.equal(next.holdings.AMZN, initial.holdings.AMZN);
assert.equal(next.holdings.PLTR.shares, 4);
assert.equal(next.holdings.PLTR.averageCost, 137.5);
assert.equal(JSON.stringify(state.importPositions(next, input)), JSON.stringify(next));
assert.throws(() => state.importPositions(initial, { ...input, MSFT: { ...input.MSFT, shares: -1 } }));
assert.throws(() => state.importPositions(initial, { PLTR: { ...input.PLTR, currency: 'EUR' } }), /currency/);
assert.throws(() => state.importPositions(initial, {}));
assert.throws(() => state.importPositions(initial, { PLTR: input.PLTR, pltr: input.PLTR }), /Duplicate/);
assert.equal(JSON.stringify(initial), original);
const roundTrip = state.restorePortfolio(JSON.stringify(next), null);
assert.equal(JSON.stringify(roundTrip), JSON.stringify(next));

const { positionPL } = load('lib/portfolio.ts');
const gain = positionPL(next.holdings.PLTR, {
  currency: 'USD', price: 160, asOf: '2026-11-25',
  marketPrice: 170, marketPriceAsOf: '2026-11-25T21:00:00Z',
});
assert(gain.ok);
assert.equal(gain.invested, 550);
assert.equal(gain.value, 680);
assert.equal(gain.pl, 130);
assert(Math.abs(gain.pct - 100 * 130 / 550) < 1e-10);

async function checkStorageAndPicker() {
  let stored = JSON.stringify(initial), failWrite = false;
  const effects = [];
  const alerts = [];
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useState: v => [typeof v === 'function' ? v() : v, () => {}],
    useRef: current => ({ current }),
    useCallback: fn => fn, useMemo: fn => fn(),
    useEffect: fn => effects.push(fn),
    createElement: (_, props) => props.value,
  };
  const storage = {
    getItem: async key => key === state.PORTFOLIO_KEY ? stored : null,
    setItem: async (_, value) => {
      if (failWrite) throw new Error('Simulated device storage failure');
      stored = value;
    },
  };
  const { AppProvider } = load('context/AppContext.tsx', {
    // TS 6 enables interop by default. Mark ES-shaped mocks so they are not
    // wrapped again into { default: { default: storage } }.
    react: { ...react, default: react, __esModule: true },
    '@react-native-async-storage/async-storage': { default: storage, __esModule: true },
    'react-native': { Alert: { alert: (...args) => alerts.push(args) } },
    './portfolio-state': state,
    '@/lib/flight-recorder': { flightRecorder: { record: () => {} } },
  });
  const context = AppProvider({ children: null });
  effects.forEach(fn => fn());
  await new Promise(resolve => setImmediate(resolve));
  failWrite = true;
  assert.equal(await context.importHoldings(input), false);
  assert.equal(stored, JSON.stringify(initial));
  assert.equal(alerts.length, 1, JSON.stringify(alerts));
  failWrite = false;
  assert.deepEqual(await Promise.all([context.importHoldings(input), context.add('GOOG')]), [true, true]);
  const saved = JSON.parse(stored);
  assert.equal(saved.holdings.PLTR.shares, 4);
  assert.equal(saved.holdings.AMZN.shares, 2);
  assert(saved.watchlist.includes('GOOG'));
  assert.equal(await context.importHoldings(input), true);
  assert.equal(JSON.parse(stored).holdings.PLTR.shares, 4);

  let os = 'web', nativeReads = 0, pickerCalled = false;
  let selection = { canceled: false, assets: [{ name: 'portfolio.csv', uri: 'cache://portfolio.csv', size: 100, file: { text: async () => SAMPLE_PORTFOLIO_CSV } }] };
  const { pickPortfolioFile } = load('lib/pick-portfolio-file.ts', {
    'react-native': { Platform: { get OS() { return os; } } },
    'expo-document-picker': { getDocumentAsync: async () => { pickerCalled = true; return selection; } },
    'expo-file-system': { File: class { async text() { nativeReads++; return SAMPLE_PORTFOLIO_CSV; } } },
  });
  const picking = pickPortfolioFile();
  assert(pickerCalled, 'Web picker must run inside user activation before awaiting work');
  assert.equal((await picking).text, SAMPLE_PORTFOLIO_CSV);
  assert.equal(nativeReads, 0);
  os = 'ios'; assert.equal((await pickPortfolioFile()).text, SAMPLE_PORTFOLIO_CSV);
  os = 'android'; assert.equal((await pickPortfolioFile()).text, SAMPLE_PORTFOLIO_CSV);
  assert.equal(nativeReads, 2);
  selection = { canceled: true, assets: null };
  assert.equal((await pickPortfolioFile()).kind, 'cancel');
  assert.equal(nativeReads, 2);
  selection = { canceled: false, assets: [{ name: 'portfolio.xlsx', size: 100 }] };
  await assert.rejects(pickPortfolioFile(), /CSV UTF-8/);
  selection = { canceled: false, assets: [{ name: 'portfolio.csv', size: 1024 * 1024 + 1 }] };
  await assert.rejects(pickPortfolioFile(), /larger than 1 MB/);
  os = 'web';
  selection = { canceled: false, assets: [{ name: 'portfolio.csv', size: 100 }] };
  await assert.rejects(pickPortfolioFile(), /browser did not provide/);
  console.log('PASS: CSV parsing, weighted averages, limits, atomic replacement, idempotency, unrelated holding/order preservation, P/L, failed-save rollback and native/web picker adapters.');
}
checkStorageAndPicker().catch(error => { console.error(error); process.exitCode = 1; });
