import { analyze, type Candle, type PriceLevel, type Indicators } from "./stock-analysis";
import { marketQuote, type QuoteMeta } from "./market-quote";

export interface StockAnalysisResponse {
  symbol: string;
  name: string;
  currency: string;
  exchange: string;
  price: number;
  marketPrice?: number;
  marketPriceAsOf?: string;
  marketPreviousClose?: number;
  previousClose: number;
  change: number;
  changePercent: number;
  asOf: string;
  fetchedAt: string;
  source: string;
  dataNote: string;
  tolerance: number;
  candles: Candle[];
  levels: PriceLevel[];
  indicators: Indicators;
  methodology: string[];
}

interface YahooResult {
  meta: QuoteMeta & {
    symbol?: string;
    longName?: string;
    shortName?: string;
    currency?: string;
    fullExchangeName?: string;
    exchangeName?: string;
    currentTradingPeriod?: { regular?: { start: number; end: number } };
  };
  timestamp?: number[];
  indicators: {
    quote: Array<{
      open: Array<number | null>;
      high: Array<number | null>;
      low: Array<number | null>;
      close: Array<number | null>;
      volume: Array<number | null>;
    }>;
  };
}

const cache = new Map<string, { data: StockAnalysisResponse; timestamp: number }>();
const pending = new Map<string, Promise<StockAnalysisResponse>>();

export async function loadStockAnalysis(
  symbol: string,
  range: "2y" | "5y" = "2y",
): Promise<StockAnalysisResponse> {
  let lastStatus = 502;
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const response = await fetch(
        `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&includePrePost=false`,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(12000),
        },
      );
      lastStatus = response.status;
      if (!response.ok) continue;

      const payload = (await response.json()) as {
        chart: { result: YahooResult[] | null; error?: { description?: string } };
      };
      const result = payload.chart.result?.[0];
      if (!result) throw new Error("Yahoo returned no data for this symbol.");

      const quote = result.indicators.quote[0];
      if (!quote || !result.timestamp) throw new Error("Yahoo daily prices are unavailable.");

      const session = result.meta.currentTradingPeriod?.regular;
      const now = Date.now() / 1000;
      const candles: Candle[] = [];
      const completedBars: { timestamp: number; close: number }[] = [];

      result.timestamp.forEach((timestamp, i) => {
        if (session && timestamp >= session.start && now < session.end) return;
        const open = quote.open[i];
        const high = quote.high[i];
        const low = quote.low[i];
        const close = quote.close[i];
        const volume = quote.volume[i];
        if ([open, high, low, close, volume].some((v) => typeof v !== "number" || !Number.isFinite(v))) {
          return;
        }
        if (close! <= 0 || high! < low!) return;
        candles.push({
          date: new Date(timestamp * 1000).toISOString().slice(0, 10),
          open: open!,
          high: high!,
          low: low!,
          close: close!,
          volume: volume!,
        });
        completedBars.push({ timestamp, close: close! });
      });

      const analysis = analyze(candles);
      // Load a longer real history rather than manufacturing extra levels.
      if (analysis.levels.length < 20 && range === "2y") {
        return loadStockAnalysis(symbol, "5y");
      }

      const last = candles.at(-1)!;
      const previous = candles.at(-2)!;

      return {
        symbol: result.meta.symbol ?? symbol,
        name: result.meta.longName ?? result.meta.shortName ?? symbol,
        currency: result.meta.currency ?? "USD",
        exchange: result.meta.fullExchangeName ?? result.meta.exchangeName ?? "Yahoo Finance",
        price: last.close,
        ...marketQuote(result.meta, completedBars),
        previousClose: previous.close,
        change: last.close - previous.close,
        changePercent: (last.close / previous.close - 1) * 100,
        asOf: last.date,
        fetchedAt: new Date().toISOString(),
        source: "Yahoo Finance · public daily feed",
        dataNote: `Latest completed daily bar, not a live quote. Unadjusted OHLCV. ${candles.length} daily bars loaded (${range} requested). Market data provided by Yahoo Finance and may be delayed. Calculated details are cached until you explicitly refresh; cached results are marked stale after 24 hours.${
          analysis.levels.length < 20
            ? ` Only ${analysis.levels.length} distinct zones were found; no artificial levels have been added.`
            : ""
        }`,
        candles,
        ...analysis,
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes("200 valid")) throw error;
      if (host === "query2.finance.yahoo.com") throw error;
    }
  }

  const error = new Error(
    lastStatus === 404
      ? "Symbol not found. Check the Yahoo ticker, including exchange suffix if needed."
      : "Yahoo's public feed is temporarily unavailable or rate-limited. Please retry shortly.",
  );
  Object.assign(error, { status: lastStatus === 404 ? 404 : 502 });
  throw error;
}

export function validateTicker(symbol: string): string | null {
  const trimmed = symbol.trim().toUpperCase();
  if (/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export async function getOrFetchAnalysis(
  symbol: string,
  forceRefresh = false,
): Promise<StockAnalysisResponse> {
  const valid = validateTicker(symbol);
  if (!valid) {
    const err = new Error("Enter a valid Yahoo ticker, such as PLTR, AAPL or RELIANCE.NS.");
    Object.assign(err, { status: 400 });
    throw err;
  }

  const cached = cache.get(valid);
  if (!forceRefresh && cached) {
    return cached.data;
  }

  const pendingKey = forceRefresh ? `${valid}:refresh` : valid;
  try {
    let work = pending.get(pendingKey);
    if (!work) {
      work = loadStockAnalysis(valid);
      pending.set(pendingKey, work);
    }
    const data = await work;
    if (cache.size >= 200) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(valid, { data, timestamp: Date.now() });
    return data;
  } finally {
    pending.delete(pendingKey);
  }
}
