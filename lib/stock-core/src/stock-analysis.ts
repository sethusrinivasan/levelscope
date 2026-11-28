export interface Candle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Evidence {
  method: string;
  label: string;
  price: number;
}

export interface PriceLevel {
  price: number;
  low: number;
  high: number;
  kind: "support" | "resistance";
  confluence: number;
  touches: number;
  distancePercent: number;
  evidence: Evidence[];
}

export interface Indicators {
  ema20: number;
  ema50: number;
  ema200: number;
  rsi14: number;
  atr14: number;
  pivot: number;
  rangeHigh: number;
  rangeLow: number;
  trend: "Bullish" | "Bearish" | "Mixed";
}

function ema(values: number[], period: number): number {
  if (values.length === 0) return 0;
  const effectivePeriod = Math.min(period, values.length);
  let value = values.slice(0, effectivePeriod).reduce((a, b) => a + b, 0) / effectivePeriod;
  const alpha = 2 / (period + 1);
  for (let i = effectivePeriod; i < values.length; i++) value = values[i]! * alpha + value * (1 - alpha);
  return value;
}

function wilder(values: number[], period = 14): number {
  if (values.length === 0) return 0;
  const effectivePeriod = Math.min(period, values.length);
  let value = values.slice(0, effectivePeriod).reduce((a, b) => a + b, 0) / effectivePeriod;
  for (let i = effectivePeriod; i < values.length; i++) value = (value * (period - 1) + values[i]!) / period;
  return value;
}

export function analyze(candles: Candle[]) {
  if (candles.length < 2) throw new Error(`At least 2 valid daily bars are required for this analysis (found ${candles.length}).`);
  const last = candles.at(-1)!;
  const previous = candles.at(-2)!;
  const closes = candles.map(c => c.close);
  const trueRanges = candles.slice(1).map((c, i) =>
    Math.max(c.high - c.low, Math.abs(c.high - candles[i]!.close), Math.abs(c.low - candles[i]!.close)));
  const atr14 = wilder(trueRanges, 14);
  const changes = closes.slice(1).map((c, i) => c - closes[i]!);
  const gain = wilder(changes.map(c => Math.max(c, 0)), 14);
  const loss = wilder(changes.map(c => Math.max(-c, 0)), 14);
  const rsi14 = loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const ema200 = ema(closes, 200);
  const tolerance = Math.max(last.close * 0.005, atr14 * 0.5);
  const window = candles.slice(-126);
  const rangeHigh = Math.max(...window.map(c => c.high));
  const rangeLow = Math.min(...window.map(c => c.low));
  const pivot = (previous.high + previous.low + previous.close) / 3;
  const evidence: Evidence[] = [];
  const add = (method: string, label: string, price: number) => {
    if (Number.isFinite(price) && price > 0) evidence.push({ method, label, price });
  };
  for (let i = 2; i < candles.length - 2; i++) {
    const c = candles[i]!;
    const neighbors = [candles[i - 2]!, candles[i - 1]!, candles[i + 1]!, candles[i + 2]!];
    if (neighbors.every(n => c.high > n.high)) add("swing", `Swing high · ${c.date}`, c.high);
    if (neighbors.every(n => c.low < n.low)) add("swing", `Swing low · ${c.date}`, c.low);
  }
  add("pivot", "Classic pivot P", pivot);
  add("pivot", "Classic S1", 2 * pivot - previous.high);
  add("pivot", "Classic S2", pivot - (previous.high - previous.low));
  add("pivot", "Classic R1", 2 * pivot - previous.low);
  add("pivot", "Classic R2", pivot + (previous.high - previous.low));
  if (rangeHigh > rangeLow) {
    for (const ratio of [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
      add("fibonacci", `Fibonacci ${(ratio * 100).toFixed(1)}%`, rangeHigh - ratio * (rangeHigh - rangeLow));
    }
  } else {
    add("fibonacci", "High/Low", rangeHigh);
  }
  add("ema", candles.length >= 20 ? "EMA 20" : `EMA (${candles.length} bars)`, ema20);
  if (candles.length >= 50) add("ema", "EMA 50", ema50);
  if (candles.length >= 200) add("ema", "EMA 200", ema200);

  // A cluster cannot span more than tolerance; no single-link chaining.
  const groups: Evidence[][] = [];
  for (const item of evidence.sort((a, b) => a.price - b.price)) {
    const group = groups.at(-1);
    if (group && item.price - group[0]!.price <= tolerance) group.push(item);
    else groups.push([item]);
  }
  const levels: PriceLevel[] = groups.map(group => {
    const price = group.reduce((sum, item) => sum + item.price, 0) / group.length;
    // Touches count daily ranges intersecting the zone, not confidence.
    const low = Math.min(...group.map(e => e.price));
    const high = Math.max(...group.map(e => e.price));
    const touches = window.filter(c => c.low <= high + tolerance / 2 && c.high >= low - tolerance / 2).length;
    return {
      price, low, high,
      kind: price <= last.close ? ("support" as const) : ("resistance" as const),
      confluence: new Set(group.map(e => e.method)).size,
      touches,
      distancePercent: (price / last.close - 1) * 100,
      evidence: group,
    };
  });
  // Retain every distinct calculated zone; do not truncate to six per side.
  const nearest = (kind: "support" | "resistance") => levels.filter(l => l.kind === kind)
    .sort((a, b) => Math.abs(a.distancePercent) - Math.abs(b.distancePercent) || b.confluence - a.confluence);
  return {
    tolerance,
    levels: [...nearest("resistance").reverse(), ...nearest("support")],
    indicators: {
      ema20, ema50, ema200, rsi14, atr14, pivot, rangeHigh, rangeLow,
      trend: (
        candles.length >= 200
          ? (last.close > ema20 && ema20 > ema50 && ema50 > ema200 ? "Bullish" :
             last.close < ema20 && ema20 < ema50 && ema50 < ema200 ? "Bearish" : "Mixed")
          : candles.length >= 50
          ? (last.close > ema20 && ema20 > ema50 ? "Bullish" :
             last.close < ema20 && ema20 < ema50 ? "Bearish" : "Mixed")
          : candles.length >= 20
          ? (last.close > ema20 ? "Bullish" : last.close < ema20 ? "Bearish" : "Mixed")
          : (last.close >= previous.close ? "Bullish" : "Bearish")
      ) as "Bullish" | "Bearish" | "Mixed",
    },
    methodology: [
      "Market data provided by Yahoo Finance. LevelScope uses its own reproducible methodology to calculate technical indicators from Yahoo Finance's unadjusted daily OHLC bars; corporate actions can affect historical comparisons.",
      "Price is the latest available completed daily close, not an intraday quote. Change = latest close − preceding close; change % = 100 × change / preceding close. The current in-progress regular session is excluded when Yahoo supplies its session times.",
      "Swing candidates use all loaded daily history (two years, extended to five if fewer than 20 zones are found). A high must be strictly above the highs of the two bars on either side; a low must be strictly below the lows of those four bars. The last two bars cannot yet be confirmed swings. Older levels may be less relevant.",
      "Classic pivots use the daily bar immediately preceding the latest completed bar: P=(H+L+C)/3; S1=2P−H; R1=2P−L; S2=P−(H−L); R2=P+(H−L).",
      "Fibonacci candidates use the last 126 sessions' highest high H and lowest low L (or available history for newer listings): level(r)=H−r(H−L), r in {0, .236, .382, .5, .618, .786, 1}. This is a range retracement, not a prediction or directional swing identification.",
      "EMA(n) starts at the first n closes' arithmetic mean (or available bars for new listings). Each subsequent EMA = α×close + (1−α)×previous EMA, α=2/(n+1). EMA20, EMA50 and EMA200 are candidate levels when sufficient trading history exists; their finite-history values may differ from providers using more history.",
      "ATR14: TR=max(H−L, |H−previous close|, |L−previous close|). Start with the mean of 14 TRs (or available TRs for new listings), then ATR=(13×previous ATR+TR)/14. Zone tolerance=max(0.5%×latest close, 0.5×ATR14).",
      "Sort all candidate prices ascending. Add each candidate to the current zone only when candidate−zone minimum ≤ tolerance; otherwise start a new zone. Zone price is the arithmetic mean of all its candidates; low/high are their minimum/maximum. This avoids unlimited chain-clustering.",
      "Weight counts distinct method families contributing candidates to a zone: swing, pivot, Fibonacci and EMA. Each family contributes one point, so weight ranges from 1 to 4. Several EMAs or repeated swing points still contribute only one point for their family. Weight is not a probability, confidence percentage, strength guarantee or price coefficient. Zone price remains the arithmetic mean of candidate prices, not a weight-adjusted price.",
      "Touches counts daily bars within the range window whose high-low range overlaps [zone low−tolerance/2, zone high+tolerance/2]. Consecutive days count separately. Touches is not included in weight.",
      "Zones at or below the latest daily close are support; zones above it are resistance. Distance %=100×(zone price/latest close−1). All distinct calculated zones are retained in cached analysis; the price ladder displays the nearest 10 above and 10 below the daily close. When fewer exist on either side, show the actual count rather than fabricate prices. Zones may change side after a breakout and are not guarantees.",
      "RSI14 uses Wilder-smoothed positive and negative close changes: average=(13×previous average+current change)/14 after a 14-change SMA seed (or available changes for newer listings). RS=average gain/average loss; RSI=100−100/(1+RS). No losses gives 100; no gains or losses gives 50.",
      "Trend is Bullish when close>EMA20>EMA50>EMA200, Bearish when close<EMA20<EMA50<EMA200, otherwise Mixed (adaptively scaled to available EMAs for newer listings). Technical analysis is educational, backward-looking, and not financial advice. Yahoo's public endpoint can be delayed, changed or rate-limited.",
    ],
  };
}
