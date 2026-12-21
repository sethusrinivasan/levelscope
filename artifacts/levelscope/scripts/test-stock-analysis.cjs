const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function load(relPath, dependencies = {}) {
  const fullPath = path.resolve(__dirname, '..', relPath);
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

const { analyze } = load('../../lib/stock-core/src/stock-analysis.ts');

function approx(actual, expected, eps = 1e-6, label = '') {
  assert(
    Math.abs(actual - expected) <= eps,
    `${label ? label + ': ' : ''}expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`,
  );
}

function makeBars(count, startClose = 100, step = 0.5) {
  const out = [];
  const startMs = Date.parse('2025-01-01T00:00:00Z');
  for (let i = 0; i < count; i++) {
    const close = startClose + i * step;
    const date = new Date(startMs + i * 86400000).toISOString().slice(0, 10);
    out.push({ date, open: close - 0.5, high: close + 2, low: close - 2, close, volume: 100000 });
  }
  return out;
}

// 1. Validation: < 2 bars throws
assert.throws(() => analyze([]), /At least 2 valid daily bars/);
assert.throws(() => analyze(makeBars(1)), /At least 2 valid daily bars/);

// 2. Flat prices: rangeHigh === rangeLow, RSI === 50, zero NaNs
const flat = [
  { date: '2026-01-01', open: 100, high: 100, low: 100, close: 100, volume: 10 },
  { date: '2026-01-02', open: 100, high: 100, low: 100, close: 100, volume: 10 },
];
const flatRes = analyze(flat);
assert.equal(flatRes.indicators.rsi14, 50, 'Flat series RSI14 must be 50');
assert.equal(flatRes.indicators.pivot, 100);
assert.equal(flatRes.indicators.rangeHigh, 100);
assert.equal(flatRes.indicators.rangeLow, 100);
approx(flatRes.tolerance, 0.5, 1e-6, 'Flat tolerance uses 0.5% price floor');
assert.equal(flatRes.indicators.trend, 'Bullish', '2-bar equal close uses >= previous close');
assert(flatRes.levels.every((l) => Number.isFinite(l.price) && Number.isFinite(l.distancePercent)));

// 3. Strictly rising series: RSI14 === 100, Bullish trend, EMA ordering
const rising = makeBars(250, 100, 1);
const risingRes = analyze(rising);
assert.equal(risingRes.indicators.rsi14, 100, 'Zero losses must yield RSI14 = 100');
assert.equal(risingRes.indicators.trend, 'Bullish');
assert(rising.at(-1).close > risingRes.indicators.ema20);
assert(risingRes.indicators.ema20 > risingRes.indicators.ema50);
assert(risingRes.indicators.ema50 > risingRes.indicators.ema200);

// 4. Strictly falling series: RSI14 === 0, Bearish trend, EMA ordering
const falling = makeBars(250, 400, -1);
const fallingRes = analyze(falling);
assert.equal(fallingRes.indicators.rsi14, 0, 'Zero gains must yield RSI14 = 0');
assert.equal(fallingRes.indicators.trend, 'Bearish');
assert(falling.at(-1).close < fallingRes.indicators.ema20);
assert(fallingRes.indicators.ema20 < fallingRes.indicators.ema50);
assert(fallingRes.indicators.ema50 < fallingRes.indicators.ema200);

// 5. Adaptive history thresholds (2, 19, 20, 49, 50, 199, 200 bars)
for (const n of [19, 20, 49, 50, 199, 200]) {
  const res = analyze(makeBars(n, 100, 0.5));
  const emaLabels = res.levels.flatMap((l) => l.evidence.filter((e) => e.method === 'ema').map((e) => e.label));
  if (n < 20) {
    assert(emaLabels.some((lbl) => lbl.includes(`EMA (${n} bars)`)), `n=${n} must label adaptive EMA`);
    assert(!emaLabels.includes('EMA 50') && !emaLabels.includes('EMA 200'));
  } else if (n < 50) {
    assert(emaLabels.includes('EMA 20'));
    assert(!emaLabels.includes('EMA 50') && !emaLabels.includes('EMA 200'));
  } else if (n < 200) {
    assert(emaLabels.includes('EMA 20') && emaLabels.includes('EMA 50'));
    assert(!emaLabels.includes('EMA 200'));
  } else {
    assert(emaLabels.includes('EMA 20') && emaLabels.includes('EMA 50') && emaLabels.includes('EMA 200'));
  }
}

// 6. Exact Classic Pivots, TR with overnight gap, Fibonacci ratios & Swing 2-bar tail exclusion
const pivotBars = [
  { date: '2026-06-01', open: 100, high: 102, low: 98, close: 100, volume: 100 },
  { date: '2026-06-02', open: 101, high: 104, low: 99, close: 103, volume: 100 },
  { date: '2026-06-03', open: 103, high: 115, low: 101, close: 110, volume: 100 }, // confirmed swing high 115
  { date: '2026-06-04', open: 108, high: 110, low: 90, close: 95, volume: 100 },   // confirmed swing low 90
  { date: '2026-06-05', open: 96, high: 106, low: 94, close: 102, volume: 100 },
  // Previous bar (2026-06-08): H=120, L=100, C=110 => P=110, S1=100, R1=120, S2=90, R2=130
  { date: '2026-06-08', open: 105, high: 120, low: 100, close: 110, volume: 100 },
  // Last bar (2026-06-09): gaps up to 140 => cannot be confirmed swing high!
  { date: '2026-06-09', open: 135, high: 140, low: 132, close: 138, volume: 100 },
];
const pRes = analyze(pivotBars);
approx(pRes.indicators.pivot, 110, 1e-6, 'Classic pivot P');
approx(pRes.indicators.rangeHigh, 140, 1e-6, 'Range high');
approx(pRes.indicators.rangeLow, 90, 1e-6, 'Range low');
const allEvidence = pRes.levels.flatMap((l) => l.evidence);
assert(allEvidence.some((e) => e.label === 'Swing high · 2026-06-03' && e.price === 115), 'Confirmed swing high must be included');
assert(allEvidence.some((e) => e.label === 'Swing low · 2026-06-04' && e.price === 90), 'Confirmed swing low must be included');
assert(!allEvidence.some((e) => e.label.includes('2026-06-08') || e.label.includes('2026-06-09')), 'Last two bars must NOT be confirmed swings');
for (const [label, expected] of [
  ['Classic pivot P', 110],
  ['Classic S1', 100],
  ['Classic R1', 120],
  ['Classic S2', 90],
  ['Classic R2', 130],
]) {
  const found = allEvidence.find((e) => e.label === label);
  assert(found, `Missing ${label}`);
  approx(found.price, expected, 1e-6, label);
}
for (const r of [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
  const expected = 140 - r * (140 - 90);
  const label = `Fibonacci ${(r * 100).toFixed(1)}%`;
  const found = allEvidence.find((e) => e.label === label);
  assert(found, `Missing ${label}`);
  approx(found.price, expected, 1e-6, label);
}
// TR on last bar: max(140-132=8, |140-110|=30, |132-110|=22) = 30 (gap captured!)
const expectedTRs = [
  Math.max(104 - 99, Math.abs(104 - 100), Math.abs(99 - 100)),
  Math.max(115 - 101, Math.abs(115 - 103), Math.abs(101 - 103)),
  Math.max(110 - 90, Math.abs(110 - 110), Math.abs(90 - 110)),
  Math.max(106 - 94, Math.abs(106 - 95), Math.abs(94 - 95)),
  Math.max(120 - 100, Math.abs(120 - 102), Math.abs(100 - 102)),
  Math.max(140 - 132, Math.abs(140 - 110), Math.abs(132 - 110)),
];
approx(
  pRes.indicators.atr14,
  expectedTRs.reduce((a, b) => a + b, 0) / expectedTRs.length,
  1e-6,
  'ATR14 includes overnight gap TR',
);

// 7. No-chain clustering invariant + Confluence Weight deduplication + side/distance%
// Every returned zone must satisfy (zone.high - zone.low) <= tolerance + epsilon,
// confluence must equal unique family count in [1..4], and kind/distancePercent must be consistent.
const choppy = [];
for (let i = 0; i < 260; i++) {
  const base = 100 + Math.sin(i / 6) * 15 + (i % 7 === 0 ? 3 : -1);
  const date = new Date(Date.parse('2025-01-01T00:00:00Z') + i * 86400000).toISOString().slice(0, 10);
  choppy.push({ date, open: base, high: base + 2.5, low: base - 2.5, close: base + 0.5, volume: 1000 });
}
const cRes = analyze(choppy);
const lastClose = choppy.at(-1).close;
for (const zone of cRes.levels) {
  assert(
    zone.high - zone.low <= cRes.tolerance + 1e-9,
    `No-chain invariant violated: span ${zone.high - zone.low} > tolerance ${cRes.tolerance}`,
  );
  const uniqueFamilies = new Set(zone.evidence.map((e) => e.method)).size;
  assert.equal(zone.confluence, uniqueFamilies, 'Confluence must count distinct method families only');
  assert(zone.confluence >= 1 && zone.confluence <= 4);
  const expectedKind = zone.price <= lastClose ? 'support' : 'resistance';
  assert.equal(zone.kind, expectedKind);
  approx(zone.distancePercent, (zone.price / lastClose - 1) * 100, 1e-9, 'distancePercent');
  // Re-verify zone price is arithmetic mean of evidence
  const mean = zone.evidence.reduce((s, e) => s + e.price, 0) / zone.evidence.length;
  approx(zone.price, mean, 1e-9, 'Zone price must be unweighted arithmetic mean');
}
// Verify ordering: resistances descending toward close, then supports descending away from close
const resPrices = cRes.levels.filter((l) => l.kind === 'resistance').map((l) => l.price);
const supPrices = cRes.levels.filter((l) => l.kind === 'support').map((l) => l.price);
for (let i = 1; i < resPrices.length; i++) assert(resPrices[i - 1] >= resPrices[i], 'Resistances ordered highest to nearest');
for (let i = 1; i < supPrices.length; i++) assert(supPrices[i - 1] >= supPrices[i], 'Supports ordered nearest to lowest');

// 8. Verify 126-bar touches window excludes bars older than the last 126 sessions
const spikeBars = makeBars(200, 200, 0);
// Put a confirmed swing high at 300 on bar 10 (older than last 126 sessions), never revisited
spikeBars[10] = { ...spikeBars[10], high: 300, low: 200, close: 200 };
const spRes = analyze(spikeBars);
const oldZone = spRes.levels.find((z) => z.evidence.some((e) => e.price === 300));
assert(oldZone, 'Old swing high at 300 must exist as a zone');
assert.equal(oldZone.touches, 0, 'Touches must only count overlaps inside the last 126 sessions');

console.log('PASS: stock-analysis engine (validation, flat/rising/falling RSI, pivots, Fibonacci, gap TR/ATR, 2-bar swing exclusion, adaptive EMAs, no-chain clustering, confluence deduplication, ordering, and 126d touches).');
