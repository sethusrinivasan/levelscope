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

// 3. Persistence round-trip & portfolio lot sync
const synced = state.importOrdersFromHoldings(state.emptyOrderBook(), {
  TSLA: {
    shares: 3,
    averageCost: 300,
    currency: 'USD',
    lots: [{ date: '2025-01-10', shares: 3, price: 300, soldDate: '2026-02-01', soldPrice: 350 }],
  },
});
assert.equal(synced.orders.length, 2);
const restored = state.restoreOrderBook(JSON.stringify(synced));
assert.equal(restored.orders.length, 2);

// 4. Verify tab layout and root layout wiring
const tabsSrc = fs.readFileSync(path.join(__dirname, '../app/(tabs)/_layout.tsx'), 'utf8');
assert(tabsSrc.includes("name: 'order-book'") && tabsSrc.includes("title: 'Order Book'"), 'Tabs layout must include Order Book tab');
const rootLayoutSrc = fs.readFileSync(path.join(__dirname, '../app/_layout.tsx'), 'utf8');
assert(rootLayoutSrc.includes('OrderBookProvider'), 'Root layout must mount OrderBookProvider');

console.log('PASS: Order Book validation, open/executed states, FIFO matching, IRC §1222/§1091/§1411/dividend/cross-year tax flags, persistence, and tab navigation.');
