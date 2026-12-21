const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relPath, dependencies) {
  const fullPath = path.join(__dirname, '..', relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(transpiled, {
    module,
    exports: module.exports,
    require: (name) => {
      assert(name in dependencies, `Unexpected dependency in ${relPath}: ${name}`);
      return dependencies[name];
    },
  });
  return module.exports;
}

const portfolioLib = load('lib/portfolio.ts', {});
const portfolioState = load('context/portfolio-state.ts', {});
const state = load('context/order-book-state.ts', {
  '@/lib/portfolio': portfolioLib,
  './portfolio-state': portfolioState,
});

// 1. Open order (executedDate === null) vs executed order validation
const openOrder = state.validateOrderInput({
  id: 'o1',
  symbol: 'nvda',
  side: 'buy',
  placedDate: '2026-12-01',
  executedDate: null,
  quantity: '5',
  costBasis: '140.5',
  currency: 'usd',
});
assert.equal(openOrder.symbol, 'NVDA');
assert.equal(openOrder.executedDate, null);
assert.equal(openOrder.quantity, 5);
assert.equal(openOrder.costBasis, 140.5);

assert.throws(
  () =>
    state.validateOrderInput({
      symbol: 'NVDA',
      side: 'buy',
      placedDate: '2026-12-03',
      executedDate: '2026-12-01',
      quantity: 1,
      costBasis: 100,
    }),
  /earlier than the order placed date/,
);

// 2. Holding-period rules: IRC §1222 exact-anniversary boundary, approaching LTCG, wash sale, cross-year, NIIT, loss cap, open order
const orders = [
  openOrder,
  // Approaching long-term buy (350 days ago from 2026-12-03 => 2025-12-18)
  state.validateOrderInput({
    id: 'o2',
    symbol: 'AAPL',
    side: 'buy',
    placedDate: '2025-12-18',
    executedDate: '2025-12-18',
    quantity: 10,
    costBasis: 220,
    currency: 'USD',
  }),
  // Cross-year execution + exact 1-year anniversary boundary sell
  state.validateOrderInput({
    id: 'o3',
    symbol: 'MSFT',
    side: 'buy',
    placedDate: '2024-12-30',
    executedDate: '2025-01-02',
    quantity: 4,
    costBasis: 400,
    currency: 'USD',
  }),
  state.validateOrderInput({
    id: 'o4',
    symbol: 'MSFT',
    side: 'sell',
    placedDate: '2026-01-02',
    executedDate: '2026-01-02',
    quantity: 4,
    costBasis: 450,
    currency: 'USD',
  }),
  // Wash sale (±30d) around a loss sale in PLTR
  state.validateOrderInput({
    id: 'o5',
    symbol: 'PLTR',
    side: 'buy',
    placedDate: '2026-10-01',
    executedDate: '2026-10-01',
    quantity: 10,
    costBasis: 190,
    currency: 'USD',
  }),
  state.validateOrderInput({
    id: 'o6',
    symbol: 'PLTR',
    side: 'sell',
    placedDate: '2026-11-10',
    executedDate: '2026-11-10',
    quantity: 10,
    costBasis: 170,
    currency: 'USD',
  }),
  state.validateOrderInput({
    id: 'o7',
    symbol: 'PLTR',
    side: 'buy',
    placedDate: '2026-11-25',
    executedDate: '2026-11-25',
    quantity: 10,
    costBasis: 175,
    currency: 'USD',
  }),
];

const analyzed = state.analyzeOrderBook(orders, new Date('2026-12-03T12:00:00Z'));
const byId = Object.fromEntries(analyzed.map((o) => [o.id, o]));
const codes = (id) => new Set(byId[id].taxFlags.map((f) => f.code));

assert.equal(byId.o1.isOpen, true);
assert(codes('o1').has('OPEN_ORDER'), 'Open order must be flagged OPEN_ORDER');

assert(codes('o2').has('SHORT_TERM'));
assert(codes('o2').has('APPROACHING_LONG_TERM'), 'Buy within 30d of >1y must be flagged APPROACHING_LONG_TERM');

assert(codes('o3').has('CROSS_YEAR_EXECUTION'), 'Order placed 2024 and executed 2025 must flag CROSS_YEAR_EXECUTION');
assert.equal(byId.o4.realizedPL, 200);
assert(codes('o4').has('EXACT_ANNIVERSARY_BOUNDARY'), 'Selling on exact 1-year anniversary must flag boundary short-term rule');
assert(codes('o4').has('NIIT_SURTAX'), 'Realized gain must flag NIIT check');

assert.equal(byId.o6.realizedPL, -200);
assert(codes('o6').has('WASH_SALE_RISK'), 'Loss sale with replacement within 30 days must flag WASH_SALE_RISK');
assert(codes('o6').has('LOSS_CAP_CARRYFORWARD'), 'Realized loss must flag $3k loss cap / carryforward');
assert(codes('o7').has('WASH_SALE_REPLACEMENT'), 'Replacement purchase within ±30d must flag WASH_SALE_REPLACEMENT');

// 3. Multi-lot partial FIFO matching, LONG_TERM, QUALIFIED_DIVIDEND_WINDOW, wash-sale day ±30 vs ±31 & gain sales
const fifoOrders = [
  state.validateOrderInput({ id: 'f1', symbol: 'GOOG', side: 'buy', placedDate: '2024-01-10', executedDate: '2024-01-10', quantity: 5, costBasis: 100, currency: 'USD' }),
  state.validateOrderInput({ id: 'f2', symbol: 'GOOG', side: 'buy', placedDate: '2025-11-20', executedDate: '2025-11-20', quantity: 10, costBasis: 120, currency: 'USD' }),
  // Sell 8 shares on 2025-12-01: consumes 5 @ $100 (long-term, 691d) + 3 @ $120 (short-term, 11d) => cost $860, proceeds $1200, P&L +$340
  state.validateOrderInput({ id: 'f3', symbol: 'GOOG', side: 'sell', placedDate: '2025-12-01', executedDate: '2025-12-01', quantity: 8, costBasis: 150, currency: 'USD' }),
  // Pure long-term sell (buy 2024-02-29 leap day -> sell 2025-03-02 = strictly > 1 year)
  state.validateOrderInput({ id: 'l1', symbol: 'IBM', side: 'buy', placedDate: '2024-02-29', executedDate: '2024-02-29', quantity: 2, costBasis: 180, currency: 'USD' }),
  state.validateOrderInput({ id: 'l2', symbol: 'IBM', side: 'sell', placedDate: '2025-03-02', executedDate: '2025-03-02', quantity: 2, costBasis: 200, currency: 'USD' }),
  // Pure short-term sell at a gain with replacement inside 30 days must NOT trigger WASH_SALE_RISK
  state.validateOrderInput({ id: 'g1', symbol: 'AMD', side: 'buy', placedDate: '2026-10-01', executedDate: '2026-10-01', quantity: 2, costBasis: 100, currency: 'USD' }),
  state.validateOrderInput({ id: 'g2', symbol: 'AMD', side: 'sell', placedDate: '2026-10-20', executedDate: '2026-10-20', quantity: 2, costBasis: 120, currency: 'USD' }),
  state.validateOrderInput({ id: 'g3', symbol: 'AMD', side: 'buy', placedDate: '2026-10-25', executedDate: '2026-10-25', quantity: 2, costBasis: 118, currency: 'USD' }),
  // Wash-sale boundary: loss sale on 2026-10-01, buy on 2026-10-31 (+30d => FLAG), vs 2026-11-01 (+31d => NO FLAG)
  state.validateOrderInput({ id: 'w1', symbol: 'INTC', side: 'buy', placedDate: '2026-08-01', executedDate: '2026-08-01', quantity: 5, costBasis: 30, currency: 'USD' }),
  state.validateOrderInput({ id: 'w2', symbol: 'INTC', side: 'sell', placedDate: '2026-10-01', executedDate: '2026-10-01', quantity: 5, costBasis: 20, currency: 'USD' }),
  state.validateOrderInput({ id: 'w3', symbol: 'INTC', side: 'buy', placedDate: '2026-11-01', executedDate: '2026-11-01', quantity: 5, costBasis: 21, currency: 'USD' }),
  state.validateOrderInput({ id: 'w4', symbol: 'META', side: 'buy', placedDate: '2026-08-01', executedDate: '2026-08-01', quantity: 5, costBasis: 500, currency: 'USD' }),
  state.validateOrderInput({ id: 'w5', symbol: 'META', side: 'sell', placedDate: '2026-10-01', executedDate: '2026-10-01', quantity: 5, costBasis: 480, currency: 'USD' }),
  state.validateOrderInput({ id: 'w6', symbol: 'META', side: 'buy', placedDate: '2026-10-31', executedDate: '2026-10-31', quantity: 5, costBasis: 485, currency: 'USD' }),
  // Oversold / unmatched sell (more shares sold than held)
  state.validateOrderInput({ id: 'u1', symbol: 'ORCL', side: 'sell', placedDate: '2026-11-01', executedDate: '2026-11-01', quantity: 3, costBasis: 180, currency: 'USD' }),
];
const fifoRes = Object.fromEntries(
  state.analyzeOrderBook(fifoOrders, new Date('2026-12-03T12:00:00Z')).map((o) => [o.id, o]),
);
const fifoCodes = (id) => new Set(fifoRes[id].taxFlags.map((f) => f.code));

assert.equal(fifoRes.f3.realizedPL, 340, 'Partial multi-lot FIFO realized P&L must be 8*150 - (5*100 + 3*120) = 340');
assert(Math.abs(fifoRes.f3.matchedCostBasisPerShare - 860 / 8) < 1e-9, 'Matched FIFO cost basis per share must be 107.5');
assert.equal(fifoRes.f3.isLongTerm, false, 'Mixed LT+ST FIFO match must not be marked purely long-term');
assert(fifoCodes('f3').has('QUALIFIED_DIVIDEND_WINDOW'), 'Matched lot held 11 days (<61d) must flag QUALIFIED_DIVIDEND_WINDOW');
assert.equal(fifoRes.l2.realizedPL, 40);
assert.equal(fifoRes.l2.isLongTerm, true);
assert(fifoCodes('l2').has('LONG_TERM'), 'Leap-year >1y sell must flag LONG_TERM');
assert(!fifoCodes('g2').has('WASH_SALE_RISK'), 'Profitable sale with replacement within 30d must NOT flag WASH_SALE_RISK');
assert(!fifoCodes('w2').has('WASH_SALE_RISK'), 'Replacement on day +31 must NOT flag WASH_SALE_RISK');
assert(fifoCodes('w5').has('WASH_SALE_RISK'), 'Replacement on day +30 MUST flag WASH_SALE_RISK');
assert(fifoCodes('w6').has('WASH_SALE_REPLACEMENT'), 'Day +30 replacement buy MUST flag WASH_SALE_REPLACEMENT');
assert.equal(fifoRes.u1.realizedPL, null, 'Unmatched sell must leave realizedPL null');
assert.equal(fifoRes.u1.isLongTerm, null);

// 4. Persistence round-trip, malformed restore error, & portfolio lot sync idempotency
const synced = state.importOrdersFromHoldings(state.emptyOrderBook(), {
  TSLA: {
    shares: 3,
    averageCost: 300,
    currency: 'USD',
    lots: [{ date: '2025-01-10', shares: 3, price: 300, soldDate: '2026-02-01', soldPrice: 350 }],
  },
});
assert.equal(synced.orders.length, 2);
const syncedTwice = state.importOrdersFromHoldings(synced, {
  TSLA: {
    shares: 3,
    averageCost: 300,
    currency: 'USD',
    lots: [{ date: '2025-01-10', shares: 3, price: 300, soldDate: '2026-02-01', soldPrice: 350 }],
  },
});
assert.equal(syncedTwice.orders.length, 2, 'Syncing identical portfolio lots twice must be idempotent');
const restored = state.restoreOrderBook(JSON.stringify(synced));
assert.equal(restored.orders.length, 2);
assert.throws(() => state.restoreOrderBook('{corrupted-json'), undefined, 'Corrupted order book JSON must throw rather than silently wiping data');

// 5. OrderBookContext write-queue rollback on AsyncStorage failure
async function checkOrderBookRollback() {
  let stored = JSON.stringify(synced);
  let failWrite = true;
  const effects = [];
  const alerts = [];
  const react = {
    createContext: () => ({ Provider: 'Provider' }),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useRef: (current) => ({ current }),
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: (fn) => effects.push(fn),
    createElement: (_, props) => props.value,
  };
  const storage = {
    getItem: async () => stored,
    setItem: async (_, val) => {
      if (failWrite) throw new Error('Simulated SQLite full');
      stored = val;
    },
  };
  const { OrderBookProvider } = load('context/OrderBookContext.tsx', {
    react: { ...react, default: react, __esModule: true },
    '@react-native-async-storage/async-storage': { default: storage, __esModule: true },
    'react-native': { Alert: { alert: (...args) => alerts.push(args) } },
    '@/context/AppContext': { useApp: () => ({ holdings: {} }) },
    './order-book-state': state,
  });
  const ctx = OrderBookProvider({ children: null });
  effects.forEach((fn) => fn());
  await new Promise((r) => setImmediate(r));
  const ok = await ctx.saveOrder({
    symbol: 'NVDA',
    side: 'buy',
    placedDate: '2026-12-01',
    executedDate: null,
    quantity: 2,
    costBasis: 140,
  });
  assert.equal(ok, false, 'Failed AsyncStorage write must return false');
  assert.equal(JSON.parse(stored).orders.length, 2, 'Failed write must leave persisted orders unchanged');
  assert.equal(alerts.length, 1);
  failWrite = false;
  const ok2 = await ctx.saveOrder({
    symbol: 'NVDA',
    side: 'buy',
    placedDate: '2026-12-01',
    executedDate: null,
    quantity: 2,
    costBasis: 140,
  });
  assert.equal(ok2, true);
  assert.equal(JSON.parse(stored).orders.length, 3);
}

// 6. Verify tab layout and root layout wiring
const tabsSrc = fs.readFileSync(path.join(__dirname, '../app/(tabs)/_layout.tsx'), 'utf8');
assert(tabsSrc.includes("name: 'order-book'") && tabsSrc.includes("title: 'Order Book'"), 'Tabs layout must include Order Book tab');
const rootLayoutSrc = fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8');
assert(rootLayoutSrc.includes('OrderBookProvider'), 'Root layout must mount OrderBookProvider');

checkOrderBookRollback()
  .then(() => {
    console.log('PASS: Order Book validation, open/executed states, partial multi-lot FIFO matching, oversold sells, LONG_TERM/leap-year, QUALIFIED_DIVIDEND_WINDOW, wash-sale ±30/±31 boundaries, persistence idempotency, malformed JSON guard, storage rollback, and tab navigation.');
  })
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
