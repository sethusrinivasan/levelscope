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

export interface PurchaseLot {
  id?: string;
  date: string; // YYYY-MM-DD (bought date)
  shares: number;
  price: number; // cost basis
  soldDate?: string; // YYYY-MM-DD or "" if not sold
  soldPrice?: number; // selling price per share if sold
}

export const TAX_GUIDELINE = {
  shortTerm: 'Short-term position (held 1 year or less): Gains are taxed at your ordinary federal income tax rate (10% to 37%).',
  longTerm: 'Long-term position (held more than 1 year): Gains qualify for lower federal rates of 0%, 15%, or 20%, depending on your taxable income.',
};

export const TAX_RATES = {
  shortTermRate: 0.24,
  longTermRate: 0.15,
  shortTermRange: '10% – 37%',
  longTermRange: '0%, 15%, or 20%',
};

export function isLotLongTerm(dateStr: string, referenceDate: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parts = dateStr.split('-').map(Number);
  const y = parts[0]!;
  const m = parts[1]!;
  const d = parts[2]!;
  const oneYearLater = new Date(Date.UTC(y + 1, m - 1, d));
  return referenceDate.getTime() >= oneYearLater.getTime();
}

export function isHoldingPeriodLongTerm(boughtDateStr: string, endDateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(boughtDateStr) || !/^\d{4}-\d{2}-\d{2}$/.test(endDateStr)) return false;
  const bParts = boughtDateStr.split('-').map(Number);
  const oneYearLater = new Date(Date.UTC(bParts[0]! + 1, bParts[1]! - 1, bParts[2]!));
  const eParts = endDateStr.split('-').map(Number);
  const endDate = new Date(Date.UTC(eParts[0]!, eParts[1]! - 1, eParts[2]!));
  return endDate.getTime() >= oneYearLater.getTime();
}

export interface AnalyzedLot extends PurchaseLot {
  isSold: boolean;
  effectiveDate: string;
  holdingDays: number;
  isLongTerm: boolean;
  positionType: 'Long-Term' | 'Short-Term';
  status: 'Realized' | 'Unrealized';
  exitPrice: number;
  invested: number;
  value: number;
  pl: number;
  pct: number | null;
  taxRate: number;
  taxLiability: number;
  taxRateLabel: string;
}

export type TaxLotsBreakdown = {
  hasLots: boolean;
  totalShares: number;
  openShares: number;
  soldShares: number;
  longTermShares: number;
  shortTermShares: number;
  longTermInvested: number;
  shortTermInvested: number;
  longTermValue: number;
  shortTermValue: number;
  longTermPL: number;
  shortTermPL: number;
  longTermTaxLiability: number;
  shortTermTaxLiability: number;
  longTermPct: number | null;
  shortTermPct: number | null;
  realizedPL: number;
  unrealizedPL: number;
  realizedTaxLiability: number;
  unrealizedTaxLiability: number;
  totalTaxLiability: number;
  lots: AnalyzedLot[];
};

export function calculateTaxLots(
  holding: { shares: number; averageCost: number; purchaseDate?: string; lots?: PurchaseLot[] },
  currentPrice: number = 0,
  referenceDate: Date = new Date()
): TaxLotsBreakdown {
  const refDateStr = referenceDate.toISOString().slice(0, 10);
  const lotsList: PurchaseLot[] =
    holding.lots && holding.lots.length > 0
      ? holding.lots
      : [
          {
            date: holding.purchaseDate || refDateStr,
            shares: holding.shares,
            price: holding.averageCost,
            soldDate: '',
          },
        ];

  let openShares = 0;
  let soldShares = 0;
  let longTermShares = 0;
  let shortTermShares = 0;
  let longTermInvested = 0;
  let shortTermInvested = 0;
  let longTermValue = 0;
  let shortTermValue = 0;
  let longTermPL = 0;
  let shortTermPL = 0;
  let longTermTaxLiability = 0;
  let shortTermTaxLiability = 0;
  let realizedPL = 0;
  let unrealizedPL = 0;
  let realizedTaxLiability = 0;
  let unrealizedTaxLiability = 0;

  const analyzedLots: AnalyzedLot[] = lotsList.map((lot) => {
    const isSold = Boolean(lot.soldDate && lot.soldDate.trim() !== '');
    const effectiveDate = isSold ? lot.soldDate!.trim() : refDateStr;
    const isLong = isHoldingPeriodLongTerm(lot.date, effectiveDate);

    // Holding days calculation
    const bTime = Date.parse(`${lot.date}T00:00:00Z`);
    const eTime = Date.parse(`${effectiveDate}T00:00:00Z`);
    const holdingDays = Math.max(0, Math.round((eTime - bTime) / (1000 * 60 * 60 * 24)));

    const exitPrice = isSold
      ? (typeof lot.soldPrice === 'number' && Number.isFinite(lot.soldPrice) ? lot.soldPrice : (currentPrice > 0 ? currentPrice : lot.price))
      : (currentPrice > 0 ? currentPrice : lot.price);

    const invested = lot.shares * lot.price;
    const value = lot.shares * exitPrice;
    const pl = value - invested;
    const pct = invested > 0 ? (pl / invested) * 100 : null;

    const taxRate = isLong ? TAX_RATES.longTermRate : TAX_RATES.shortTermRate;
    const taxLiability = pl > 0 ? pl * taxRate : 0;
    const taxRateLabel = isLong
      ? 'Long-term rate: 0%, 15%, or 20% (est. 15%)'
      : 'Short-term ordinary rate: 10% to 37% (est. 24%)';

    if (isSold) {
      soldShares += lot.shares;
      realizedPL += pl;
      realizedTaxLiability += taxLiability;
    } else {
      openShares += lot.shares;
      unrealizedPL += pl;
      unrealizedTaxLiability += taxLiability;
      if (isLong) {
        longTermShares += lot.shares;
        longTermInvested += invested;
        longTermValue += value;
        longTermPL += pl;
        longTermTaxLiability += taxLiability;
      } else {
        shortTermShares += lot.shares;
        shortTermInvested += invested;
        shortTermValue += value;
        shortTermPL += pl;
        shortTermTaxLiability += taxLiability;
      }
    }

    return {
      ...lot,
      isSold,
      effectiveDate,
      holdingDays,
      isLongTerm: isLong,
      positionType: isLong ? 'Long-Term' : 'Short-Term',
      status: isSold ? 'Realized' : 'Unrealized',
      exitPrice,
      invested,
      value,
      pl,
      pct,
      taxRate,
      taxLiability,
      taxRateLabel,
    };
  });

  return {
    hasLots: Boolean(holding.lots && holding.lots.length > 0),
    totalShares: holding.shares,
    openShares: openShares > 0 ? openShares : holding.shares,
    soldShares,
    longTermShares,
    shortTermShares,
    longTermInvested,
    shortTermInvested,
    longTermValue,
    shortTermValue,
    longTermPL,
    shortTermPL,
    longTermTaxLiability,
    shortTermTaxLiability,
    longTermPct: longTermInvested > 0 ? (longTermPL / longTermInvested) * 100 : null,
    shortTermPct: shortTermInvested > 0 ? (shortTermPL / shortTermInvested) * 100 : null,
    realizedPL,
    unrealizedPL,
    realizedTaxLiability,
    unrealizedTaxLiability,
    totalTaxLiability: realizedTaxLiability + unrealizedTaxLiability,
    lots: analyzedLots,
  };
}

export interface YearlyTaxSummary {
  year: number;
  realizedGains: number;
  realizedLosses: number;
  netRealizedPL: number;
  realizedShortTermTax: number;
  realizedLongTermTax: number;
  realizedTaxLiability: number;
  unrealizedShortTermTax: number;
  unrealizedLongTermTax: number;
  unrealizedTaxLiability: number;
  totalTaxLiability: number;
  lotsCount: number;
}

export function calculateYearlyTaxLiability(
  holdings: Record<string, { shares: number; averageCost: number; currency: string; purchaseDate?: string; lots?: PurchaseLot[] }>,
  quotesMap: Record<string, number> = {},
  currentYear: number = 2026
): YearlyTaxSummary[] {
  const yearsSet = new Set<number>([currentYear]);

  // Collect all years from holdings lots
  for (const [symbol, h] of Object.entries(holdings)) {
    const curPrice = quotesMap[symbol] ?? 0;
    const breakdown = calculateTaxLots(h, curPrice);
    for (const lot of breakdown.lots) {
      if (lot.isSold && lot.soldDate) {
        const y = parseInt(lot.soldDate.slice(0, 4), 10);
        if (Number.isFinite(y)) yearsSet.add(y);
      }
      if (lot.date) {
        const y = parseInt(lot.date.slice(0, 4), 10);
        if (Number.isFinite(y)) yearsSet.add(y);
      }
    }
  }

  const years = [...yearsSet].sort((a, b) => b - a);
  const result: YearlyTaxSummary[] = [];

  for (const year of years) {
    let realizedGains = 0;
    let realizedLosses = 0;
    let realizedShortTermTax = 0;
    let realizedLongTermTax = 0;
    let unrealizedShortTermTax = 0;
    let unrealizedLongTermTax = 0;
    let lotsCount = 0;

    for (const [symbol, h] of Object.entries(holdings)) {
      const curPrice = quotesMap[symbol] ?? 0;
      const breakdown = calculateTaxLots(h, curPrice);

      for (const lot of breakdown.lots) {
        if (lot.isSold && lot.soldDate) {
          const lotYear = parseInt(lot.soldDate.slice(0, 4), 10);
          if (lotYear === year) {
            lotsCount++;
            if (lot.pl > 0) {
              realizedGains += lot.pl;
              if (lot.isLongTerm) {
                realizedLongTermTax += lot.taxLiability;
              } else {
                realizedShortTermTax += lot.taxLiability;
              }
            } else {
              realizedLosses += lot.pl;
            }
          }
        } else if (!lot.isSold && year === currentYear) {
          // Open lots projected for the current tax year (2026)
          lotsCount++;
          if (lot.pl > 0) {
            if (lot.isLongTerm) {
              unrealizedLongTermTax += lot.taxLiability;
            } else {
              unrealizedShortTermTax += lot.taxLiability;
            }
          }
        }
      }
    }

    const netRealizedPL = realizedGains + realizedLosses;
    const realizedTaxLiability = realizedShortTermTax + realizedLongTermTax;
    const unrealizedTaxLiability = unrealizedShortTermTax + unrealizedLongTermTax;
    const totalTaxLiability = realizedTaxLiability + unrealizedTaxLiability;

    result.push({
      year,
      realizedGains,
      realizedLosses,
      netRealizedPL,
      realizedShortTermTax,
      realizedLongTermTax,
      realizedTaxLiability,
      unrealizedShortTermTax,
      unrealizedLongTermTax,
      unrealizedTaxLiability,
      totalTaxLiability,
      lotsCount,
    });
  }

  return result;
}
