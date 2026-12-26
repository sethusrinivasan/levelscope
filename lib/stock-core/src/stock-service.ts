import { analyze, type Candle, type PriceLevel, type Indicators } from "./stock-analysis";
import { marketQuote, type QuoteMeta } from "./market-quote";

export interface ExtendedHoursData {
  session: "pre" | "post" | "overnight";
  label: string;
  price: number;
  change: number;
  changePercent: number;
  asOf: string;
}

export interface RefreshMeta {
  mode: "incremental" | "full";
  sinceRequested?: string;
  previousLastDate?: string;
  fetchedFromDate: string;
  fetchedToDate: string;
  newBarsCount: number;
  totalBarsCount: number;
}

export interface IncrementalRefreshInput {
  since: string;
  candles: Candle[];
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
  extendedSessions?: ExtendedHoursData[];
  refreshMeta?: RefreshMeta;
}

interface TradingWindow {
  start: number;
  end: number;
}

interface YahooResult {
  meta: QuoteMeta & {
    symbol?: string;
    longName?: string;
    shortName?: string;
    currency?: string;
    fullExchangeName?: string;
    exchangeName?: string;
    hasPrePostMarketData?: boolean;
    fulldayPrice?: number;
    fulldayChange?: number;
    fulldayChangePercent?: number;
    chartPreviousClose?: number;
    currentTradingPeriod?: {
      pre?: TradingWindow;
      regular?: TradingWindow;
      post?: TradingWindow;
    };
    tradingPeriods?: {
      pre?: TradingWindow[][];
      regular?: TradingWindow[][];
      post?: TradingWindow[][];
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

function collectWindows(
  current?: TradingWindow,
  nested?: TradingWindow[][],
): TradingWindow[] {
  const out: TradingWindow[] = [];
  if (current && Number.isFinite(current.start) && Number.isFinite(current.end)) {
    out.push(current);
  }
  if (Array.isArray(nested)) {
    for (const group of nested) {
      if (!Array.isArray(group)) continue;
      for (const w of group) {
        if (w && Number.isFinite(w.start) && Number.isFinite(w.end)) out.push(w);
      }
    }
  }
  return out;
}

function inAnyWindow(t: number, windows: TradingWindow[]): boolean {
  return windows.some((w) => t >= w.start && t <= w.end);
}

async function fetchExtendedHours(
  host: string,
  symbol: string,
  regularPrice?: number,
  previousClose?: number,
): Promise<{ primary?: ExtendedHoursData; sessions: ExtendedHoursData[] }> {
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
    if (!response.ok) return { sessions: [] };
    const payload = (await response.json()) as {
      chart: { result?: YahooResult[] | null };
    };
    const result = payload.chart?.result?.[0];
    if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return { sessions: [] };

    const meta = result.meta;
    const timestamps = result.timestamp;
    const quote = result.indicators.quote[0];
    const nowSec = Math.floor(Date.now() / 1000);

    const postWindows = collectWindows(meta.currentTradingPeriod?.post, meta.tradingPeriods?.post);
    const preWindows = collectWindows(meta.currentTradingPeriod?.pre, meta.tradingPeriods?.pre);
    const regularWindows = collectWindows(meta.currentTradingPeriod?.regular, meta.tradingPeriods?.regular);
    const isInRegularSession = inAnyWindow(nowSec, regularWindows);

    const validBars = timestamps
      .map((t, i) => ({ t, c: quote.close[i] }))
      .filter((b): b is { t: number; c: number } => typeof b.c === "number" && Number.isFinite(b.c) && b.c > 0);

    const postBars = validBars.filter((b) => inAnyWindow(b.t, postWindows));
    const preBars = validBars.filter((b) => inAnyWindow(b.t, preWindows));
    const latestPostBar = postBars.at(-1);
    const latestPreBar = preBars.at(-1);

    const regularBase =
      regularPrice ??
      (typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice > 0
        ? meta.regularMarketPrice
        : undefined);

    const sessions: ExtendedHoursData[] = [];
    const pastPostEnds = postWindows.filter((w) => w.start <= nowSec).map((w) => w.end);
    const latestPostEnd = pastPostEnds.length ? Math.max(...pastPostEnds) : 0;

    // Yahoo Finance publishes live Blue Ocean ATS overnight prices in meta.fulldayPrice
    // after the 8:00 PM ET post-market window closes and before pre-market opens.
    if (
      !isInRegularSession &&
      meta.hasPrePostMarketData &&
      typeof meta.fulldayPrice === "number" &&
      Number.isFinite(meta.fulldayPrice) &&
      meta.fulldayPrice > 0 &&
      latestPostEnd > 0 &&
      nowSec > latestPostEnd &&
      (!latestPreBar || latestPreBar.t <= latestPostEnd)
    ) {
      const compareRef = latestPostBar?.c ?? regularBase ?? meta.fulldayPrice;
      if (Math.abs(meta.fulldayPrice - compareRef) > 1e-4) {
        const base = regularBase ?? meta.fulldayPrice;
        const change = meta.fulldayPrice - base;
        const changePercent = base > 0 ? (change / base) * 100 : 0;
        sessions.push({
          session: "overnight",
          label: "Overnight",
          price: meta.fulldayPrice,
          change,
          changePercent,
          asOf: new Date(nowSec * 1000).toISOString(),
        });
      }
    }

    if (latestPostBar && (!isInRegularSession || latestPostBar.t > (latestPreBar?.t ?? 0))) {
      const base = regularBase ?? latestPostBar.c;
      const change = latestPostBar.c - base;
      const changePercent = base > 0 ? (change / base) * 100 : 0;
      sessions.push({
        session: "post",
        label: "After Hours",
        price: latestPostBar.c,
        change,
        changePercent,
        asOf: new Date(latestPostBar.t * 1000).toISOString(),
      });
    }

    if (!isInRegularSession && latestPreBar && (!latestPostBar || latestPreBar.t > latestPostBar.t)) {
      const base =
        previousClose ??
        (typeof meta.chartPreviousClose === "number" && meta.chartPreviousClose > 0
          ? meta.chartPreviousClose
          : latestPreBar.c);
      const change = latestPreBar.c - base;
      const changePercent = base > 0 ? (change / base) * 100 : 0;
      sessions.push({
        session: "pre",
        label: "Pre-Market",
        price: latestPreBar.c,
        change,
        changePercent,
        asOf: new Date(latestPreBar.t * 1000).toISOString(),
      });
    }

    return { primary: sessions[0], sessions };
  } catch {
    return { sessions: [] };
  }
}

function formatBarDate(timestampSec: number, timezone?: string): string {
  const date = new Date(timestampSec * 1000);
  if (timezone) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date);
    } catch {
      // Fall back to UTC if exchange timezone is missing or invalid
    }
  }
  return date.toISOString().slice(0, 10);
}

function extractCompletedCandles(result: YahooResult): { candles: Candle[]; completedBars: { timestamp: number; close: number }[] } {
  const quote = result.indicators.quote[0];
  if (!quote || !result.timestamp) throw new Error("Yahoo daily prices are unavailable.");

  const session = result.meta.currentTradingPeriod?.regular;
  const timezone = result.meta.exchangeTimezoneName;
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
      date: formatBarDate(timestamp, timezone),
      open: open!,
      high: high!,
      low: low!,
      close: close!,
      volume: volume!,
    });
    completedBars.push({ timestamp, close: close! });
  });

  return { candles, completedBars };
}

function buildDataNote(candlesCount: number, levelsCount: number, rangeLabel: string): string {
  return `Latest completed daily bar, not a live quote. Unadjusted OHLCV. ${candlesCount} daily bars loaded (${rangeLabel}). Market data provided by Yahoo Finance and may be delayed. Calculated details are cached until you explicitly refresh; cached results are marked stale after 24 hours.${
    candlesCount < 200
      ? ` Adaptive analysis applied for newer market listing (${candlesCount} bars available).`
      : ""
  }${
    levelsCount < 20
      ? ` Only ${levelsCount} distinct zones were found; no artificial levels have been added.`
      : ""
  }`;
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

      const { candles, completedBars } = extractCompletedCandles(result);
      const analysis = analyze(candles);
      // Load a longer real history rather than manufacturing extra levels.
      if (analysis.levels.length < 20 && range === "2y" && candles.length >= 400) {
        try {
          return await loadStockAnalysis(symbol, "5y");
        } catch {
          // If 5y fails, retain the 2y analysis
        }
      }

      const first = candles[0]!;
      const last = candles.at(-1)!;
      const previous = candles.at(-2)!;
      const quoteInfo: { marketPrice?: number; marketPriceAsOf?: string; marketPreviousClose?: number } =
        marketQuote(result.meta, completedBars);
      const extended = await fetchExtendedHours(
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
        dataNote: buildDataNote(candles.length, analysis.levels.length, `${range} requested`),
        candles,
        ...analysis,
        ...(extended.primary ? { extendedHours: extended.primary } : {}),
        ...(extended.sessions.length ? { extendedSessions: extended.sessions } : {}),
        refreshMeta: {
          mode: "full",
          fetchedFromDate: first.date,
          fetchedToDate: last.date,
          newBarsCount: candles.length,
          totalBarsCount: candles.length,
        },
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

function isValidCandle(c: unknown): c is Candle {
  if (!c || typeof c !== "object") return false;
  const item = c as Partial<Candle>;
  return (
    typeof item.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.date) &&
    typeof item.open === "number" && Number.isFinite(item.open) &&
    typeof item.high === "number" && Number.isFinite(item.high) &&
    typeof item.low === "number" && Number.isFinite(item.low) &&
    typeof item.close === "number" && Number.isFinite(item.close) && item.close > 0 &&
    typeof item.volume === "number" && Number.isFinite(item.volume) &&
    item.high >= item.low
  );
}

function mergeCandles(cached: Candle[], incoming: Candle[]): Candle[] {
  const byDate = new Map<string, Candle>();
  for (const candle of cached) byDate.set(candle.date, candle);
  for (const candle of incoming) byDate.set(candle.date, candle);
  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadIncrementalStockAnalysis(
  symbol: string,
  since: string,
  cachedCandles: Candle[],
): Promise<StockAnalysisResponse> {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(since) ||
    cachedCandles.length < 2 ||
    cachedCandles.length > 2000 ||
    !cachedCandles.every(isValidCandle)
  ) {
    return loadStockAnalysis(symbol, "2y");
  }

  const sinceMs = Date.parse(`${since}T00:00:00Z`);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(sinceMs) || nowSec - Math.floor(sinceMs / 1000) > 365 * 86400) {
    return loadStockAnalysis(symbol, "2y");
  }

  const period1 = Math.min(Math.floor(sinceMs / 1000), nowSec - 86400);
  const period2 = nowSec;
  const previousLastDate = cachedCandles.at(-1)!.date;

  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const response = await fetch(
        `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d&includePrePost=false`,
        {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(12000),
        },
      );
      if (!response.ok) continue;

      const payload = (await response.json()) as {
        chart: { result: YahooResult[] | null; error?: { description?: string } };
      };
      const result = payload.chart.result?.[0];
      if (!result) continue;

      const { candles: deltaCandles } = extractCompletedCandles(result);
      const mergedCandles = mergeCandles(cachedCandles, deltaCandles);
      if (mergedCandles.length < 2) continue;

      const analysis = analyze(mergedCandles);
      const last = mergedCandles.at(-1)!;
      const previous = mergedCandles.at(-2)!;
      const completedBars = mergedCandles.map((c) => ({
        timestamp: Math.floor(Date.parse(`${c.date}T16:00:00Z`) / 1000),
        close: c.close,
      }));
      const quoteInfo: { marketPrice?: number; marketPriceAsOf?: string; marketPreviousClose?: number } =
        marketQuote(result.meta, completedBars);
      const extended = await fetchExtendedHours(
        host,
        symbol,
        quoteInfo.marketPrice ?? last.close,
        quoteInfo.marketPreviousClose ?? previous.close,
      );

      const newBarsCount = deltaCandles.filter((c) => c.date > previousLastDate).length;
      const fetchedFromDate = deltaCandles[0]?.date ?? since;
      const fetchedToDate = deltaCandles.at(-1)?.date ?? last.date;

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
        dataNote: buildDataNote(
          mergedCandles.length,
          analysis.levels.length,
          `incremental refresh from ${since}`,
        ),
        candles: mergedCandles,
        ...analysis,
        ...(extended.primary ? { extendedHours: extended.primary } : {}),
        ...(extended.sessions.length ? { extendedSessions: extended.sessions } : {}),
        refreshMeta: {
          mode: "incremental",
          sinceRequested: since,
          previousLastDate,
          fetchedFromDate,
          fetchedToDate,
          newBarsCount,
          totalBarsCount: mergedCandles.length,
        },
      };
    } catch {
      // Try next host or fall back to full load below
    }
  }

  return loadStockAnalysis(symbol, "2y");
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
  incremental?: IncrementalRefreshInput,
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

  const hasIncremental =
    forceRefresh &&
    Boolean(incremental?.since) &&
    Array.isArray(incremental?.candles) &&
    incremental!.candles.length >= 2;

  const pendingKey = hasIncremental
    ? `${valid}:refresh:${incremental!.since}:${incremental!.candles.length}`
    : forceRefresh
      ? `${valid}:refresh`
      : valid;

  try {
    let work = pending.get(pendingKey);
    if (!work) {
      work = hasIncremental
        ? loadIncrementalStockAnalysis(valid, incremental!.since, incremental!.candles)
        : loadStockAnalysis(valid);
      pending.set(pendingKey, work);
    }
    const data = await work;
    // Never store client-supplied incremental merges in the shared isolate cache.
    if (!hasIncremental || data.refreshMeta?.mode === "full") {
      if (cache.size >= 200) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey) cache.delete(oldestKey);
      }
      cache.set(valid, { data, timestamp: Date.now() });
    }
    return data;
  } finally {
    pending.delete(pendingKey);
  }
}
