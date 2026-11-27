import type { StockAnalysis } from '@workspace/api-client-react';

export type HoldingInput = { shares: number; averageCost: number; currency: string };

export const TICKER_RE = /^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/;
export function normalizeTicker(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  return TICKER_RE.test(s) ? s : null;
}

/** Strict decimal parser: digits with optional single '.' (or ','), no signs, no exponents. */
export function parseDecimal(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type Valuation = {
  price: number;
  asOf: string;
  /** 'market' = latest Yahoo regular-market quote (possibly delayed); 'close' = completed daily close fallback */
  basis: 'market' | 'close';
};

export function valuationPrice(d: StockAnalysis | undefined): Valuation | null {
  if (!d) return null;
  if (typeof d.marketPrice === 'number' && Number.isFinite(d.marketPrice) && d.marketPrice > 0 &&
      d.marketPriceAsOf && Number.isFinite(Date.parse(d.marketPriceAsOf)) &&
      // Never prefer a quote from before the latest completed daily candle.
      !(Date.parse(d.marketPriceAsOf) < Date.parse(d.candles?.at(-1)?.date ?? d.asOf))) {
    return { price: d.marketPrice, asOf: d.marketPriceAsOf, basis: 'market' };
  }
  if (Number.isFinite(d.price) && d.price > 0) return { price: d.price, asOf: d.asOf, basis: 'close' };
  return null;
}

export type PositionResult =
  | { ok: true; invested: number; value: number; pl: number; pct: number | null; valuation: Valuation; currency: string }
  | { ok: false; reason: 'no-data' | 'no-price' | 'currency-mismatch'; invested: number; currency: string; quoteCurrency?: string };

export function positionPL(h: HoldingInput, d: StockAnalysis | undefined): PositionResult {
  const invested = h.shares * h.averageCost;
  if (!d) return { ok: false, reason: 'no-data', invested, currency: h.currency };
  if (d.currency !== h.currency) return { ok: false, reason: 'currency-mismatch', invested, currency: h.currency, quoteCurrency: d.currency };
  const valuation = valuationPrice(d);
  if (!valuation) return { ok: false, reason: 'no-price', invested, currency: h.currency };
  const value = h.shares * valuation.price;
  if (!Number.isFinite(value)) return { ok: false, reason: 'no-price', invested, currency: h.currency };
  const pl = value - invested;
  return { ok: true, invested, value, pl, pct: invested > 0 ? (100 * pl) / invested : null, valuation, currency: h.currency };
}

export const reasonText = (r: Extract<PositionResult, { ok: false }>) =>
  r.reason === 'no-data' ? 'No cached analysis yet' :
  r.reason === 'no-price' ? 'No usable price' :
  `Quote is ${r.quoteCurrency}, holding is ${r.currency}`;

export type CurrencyTotal = {
  currency: string; invested: number; value: number; pl: number | null; pct: number | null;
  priced: number; unpriced: string[]; oldestAsOf: string | null; closeFallback: string[];
};

export function groupTotals(rows: { symbol: string; result: PositionResult }[]): CurrencyTotal[] {
  const map = new Map<string, CurrencyTotal>();
  for (const { symbol, result } of rows) {
    const t = map.get(result.currency) ?? { currency: result.currency, invested: 0, value: 0, pl: 0, pct: null, priced: 0, unpriced: [], oldestAsOf: null, closeFallback: [] };
    // Cost basis is known even if a valuation price is temporarily unavailable.
    t.invested += result.invested;
    if (result.ok) {
      t.value += result.value; t.priced += 1;
      if (result.valuation.basis === 'close') t.closeFallback.push(symbol);
      const a = Date.parse(result.valuation.asOf);
      if (Number.isFinite(a) && (!t.oldestAsOf || a < Date.parse(t.oldestAsOf))) t.oldestAsOf = result.valuation.asOf;
    } else t.unpriced.push(symbol);
    map.set(result.currency, t);
  }
  return [...map.values()].map((t) => ({ ...t,
    pl: t.unpriced.length ? null : t.value - t.invested,
    pct: !t.unpriced.length && t.invested > 0 ? (100 * (t.value - t.invested)) / t.invested : null,
  }));
}

export function signTone(n: number | null | undefined): 'up' | 'down' | 'flat' {
  if (n === null || n === undefined || !Number.isFinite(n) || Math.abs(n) < 0.005) return 'flat';
  return n > 0 ? 'up' : 'down';
}

export function fmtTime(iso: string) {
  // A daily session date has no timestamp or timezone. Do not shift it to the
  // preceding day in western timezones by treating it as UTC midnight.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return `${iso} (daily session)`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleString() : iso;
}
