import {
  customFetch,
  getRefreshStockAnalysisUrl,
  refreshStockAnalysis,
  type StockAnalysis,
} from '@workspace/api-client-react';

export interface RefreshMeta {
  mode?: 'incremental' | 'full';
  sinceRequested?: string;
  previousLastDate?: string;
  fetchedFromDate?: string;
  fetchedToDate?: string;
  newBarsCount?: number;
  totalBarsCount?: number;
}

export type StockAnalysisWithMeta = StockAnalysis & {
  refreshMeta?: RefreshMeta;
};

export interface RefreshTickerDebugEntry {
  symbol: string;
  mode: 'incremental' | 'full';
  fromTimestamp: string | null;
  toTimestamp: string | null;
  fromDate: string | null;
  toDate: string | null;
  fetchedFromDate: string | null;
  fetchedToDate: string | null;
  newBarsCount: number | null;
  totalBarsCount: number | null;
  status: 'ok' | 'error';
  error?: string;
}

export interface RefreshDebugReport {
  id: number;
  source: string;
  startedAt: string;
  finishedAt: string;
  tickers: string[];
  entries: RefreshTickerDebugEntry[];
}

export async function refreshStockIncremental(
  symbol: string,
  prev?: StockAnalysis,
): Promise<StockAnalysisWithMeta> {
  if (prev && Array.isArray(prev.candles) && prev.candles.length >= 2 && prev.asOf) {
    return customFetch<StockAnalysisWithMeta>(getRefreshStockAnalysisUrl(symbol), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        since: prev.asOf,
        candles: prev.candles,
      }),
    });
  }

  return (await refreshStockAnalysis(symbol)) as StockAnalysisWithMeta;
}
