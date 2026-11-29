import { analyze, type Candle, type PriceLevel, type Indicators } from "./stock-analysis";
import { marketQuote, type QuoteMeta } from "./market-quote";

export interface ExtendedHoursData {
  session: "pre" | "post";
  label: string;
  price: number;
  change: number;
  changePercent: number;
  asOf: string;
}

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
  extendedHours?: ExtendedHoursData;
}

interface YahooResult {
  meta: QuoteMeta & {
    symbol?: string;
    longName?: string;
    shortName?: string;
    currency?: string;
    fullExchangeName?: string;
    exchangeName?: string;
    chartPreviousClose?: number;
    currentTradingPeriod?: {
      pre?: { start: number; end: number };
      regular?: { start: number; end: number };
      post?: { start: number; end: number };
    };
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

async function fetchExtendedHours(
  host: string,
  symbol: string,
  regularPrice?: number,
  previousClose?: number,
): Promise<ExtendedHoursData | undefined> {
  try {
    const response = await fetch(
      `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m&includePrePost=true`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!response.ok) return undefined;
    const payload = (await response.json()) as {
      chart: { result?: YahooResult[] | null };
    };
    const result = payload.chart?.result?.[0];
    if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return undefined;

    const meta = result.meta;
    const timestamps = result.timestamp;
    const quote = result.indicators.quote[0];
    const postPeriod = meta.currentTradingPeriod?.post;
    const prePeriod = meta.currentTradingPeriod?.pre;

    const postBars = timestamps
      .map((t, i) => ({ t, c: quote.close[i] }))
      .filter((b): b is { t: number; c: number } => Boolean(postPeriod && b.t >= postPeriod.start && b.t <= postPeriod.end && typeof b.c === "number" && Number.isFinite(b.c)));

    if (postBars.length > 0) {
      const last = postBars.at(-1)!;
      const base = regularPrice ?? (typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice > 0 ? meta.regularMarketPrice : last.c);
      const change = last.c - base;
      const changePercent = base > 0 ? (change / base) * 100 : 0;
      return {
        session: "post",
        label: "After Hours",
        price: last.c,
        change,
        changePercent,
        asOf: new Date(last.t * 1000).toISOString(),
      };
    }

    const preBars = timestamps
      .map((t, i) => ({ t, c: quote.close[i] }))
      .filter((b): b is { t: number; c: number } => Boolean(prePeriod && b.t >= prePeriod.start && b.t <= prePeriod.end && typeof b.c === "number" && Number.isFinite(b.c)));

    if (preBars.length > 0) {
      const last = preBars.at(-1)!;
      const base = previousClose ?? (typeof meta.chartPreviousClose === "number" && meta.chartPreviousClose > 0 ? meta.chartPreviousClose : last.c);
      const change = last.c - base;
      const changePercent = base > 0 ? (change / base) * 100 : 0;
      return {
        session: "pre",
        label: "Pre-Market",
        price: last.c,
        change,
        changePercent,
        asOf: new Date(last.t * 1000).toISOString(),
      };
    }

    return undefined;
  } catch {
    return undefined;
  }
}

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
      if (analysis.levels.length < 20 && range === "2y" && candles.length >= 400) {
        try {
          return await loadStockAnalysis(symbol, "5y");
        } catch {
          // If 5y fails, retain the 2y analysis
        }
      }

      const last = candles.at(-1)!;
      const previous = candles.at(-2)!;
      const quoteInfo: { marketPrice?: number; marketPriceAsOf?: string; marketPreviousClose?: number } =
        marketQuote(result.meta, completedBars);
      const extendedHours = await fetchExtendedHours(
        host,
        symbol,
        quoteInfo.marketPrice ?? last.close,
        quoteInfo.marketPreviousClose ?? previous.close,
      );

      return {
        symbol: result.meta.symbol ?? symbol,
        name: result.meta.longName ?? result.meta.shortName ?? symbol,
        currency: result.meta.currency ?? "USD",
        exchange: result.meta.fullExchangeName ?? result.meta.exchangeName ?? "Yahoo Finance",
        price: last.close,
        ...quoteInfo,
        previousClose: previous.close,
        change: last.close - previous.close,
        changePercent: (last.close / previous.close - 1) * 100,
        asOf: last.date,
        fetchedAt: new Date().toISOString(),
        source: "Yahoo Finance · public daily feed",
        dataNote: `Latest completed daily bar, not a live quote. Unadjusted OHLCV. ${candles.length} daily bars loaded (${range} requested). Market data provided by Yahoo Finance and may be delayed. Calculated details are cached until you explicitly refresh; cached results are marked stale after 24 hours.${
          candles.length < 200
            ? ` Adaptive analysis applied for newer market listing (${candles.length} bars available).`
            : ""
        }${
          analysis.levels.length < 20
            ? ` Only ${analysis.levels.length} distinct zones were found; no artificial levels have been added.`
            : ""
        }`,
        candles,
        ...analysis,
        ...(extendedHours ? { extendedHours } : {}),
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes("valid daily bars")) throw error;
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
    const ageMs = Date.now() - cached.timestamp;
    // Reuse read-only ticker data across all users and components for 10 minutes
    if (ageMs < 10 * 60 * 1000) {
      return cached.data;
    }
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
