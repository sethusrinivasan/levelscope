import type { StockAnalysis } from '@workspace/api-client-react';
import { valuationPrice } from './portfolio';

/** Display projection only: never changes or refreshes the persisted analysis.
 * Historical indicators stay based on completed daily candles. */
export function currentAnalysis(data: StockAnalysis): StockAnalysis {
  const quote = valuationPrice(data);
  if (!quote || quote.basis !== 'market') return data;
  const last = data.candles.at(-1);
  const preceding = data.candles.at(-2);
  // Legacy caches lack marketPreviousClose. Use their dated candles until the
  // next explicit refresh supplies the exchange-session-aware previous close.
  const legacyPrevious = last && quote.asOf.slice(0, 10) > last.date
    ? last.close : preceding?.close ?? data.previousClose;
  const previousClose = typeof data.marketPreviousClose === 'number' &&
    Number.isFinite(data.marketPreviousClose) && data.marketPreviousClose > 0
    ? data.marketPreviousClose : legacyPrevious;
  return {
    ...data,
    price: quote.price,
    previousClose,
    change: quote.price - previousClose,
    changePercent: (quote.price / previousClose - 1) * 100,
    levels: data.levels.map(level => ({
      ...level,
      kind: level.price <= quote.price ? 'support' : 'resistance',
      distancePercent: (level.price / quote.price - 1) * 100,
    })),
    dataNote: `The displayed price is Yahoo Finance's latest available regular-market quote, which may be delayed, as of ${quote.asOf}. Historical indicators and level candidates use completed daily candles through ${data.asOf}; unfinished sessions are excluded. Support/resistance sides and distances use the displayed quote. Results remain cached until you refresh.`,
  };
}
