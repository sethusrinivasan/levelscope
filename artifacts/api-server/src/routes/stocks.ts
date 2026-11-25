import { Router, type RequestHandler } from "express";
import { analyze, type Candle } from "../lib/stock-analysis";

const router = Router();
interface YahooResult {
  meta: {
    symbol?: string;
    longName?: string;
    shortName?: string;
    currency?: string;
    fullExchangeName?: string;
    exchangeName?: string;
    regularMarketPrice?: number;
    regularMarketTime?: number;
    currentTradingPeriod?: { regular?: { start: number; end: number } };
  };
  timestamp?: number[];
  indicators: { quote: Array<{
    open: Array<number | null>; high: Array<number | null>;
    low: Array<number | null>; close: Array<number | null>;
    volume: Array<number | null>;
  }> };
}
const cache = new Map<string, { data: unknown }>();
const pending = new Map<string, Promise<unknown>>();

async function load(symbol: string, range: "2y" | "5y" = "2y"): Promise<unknown> {
  let lastStatus = 502;
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    try {
      const response = await fetch(`https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&includePrePost=false`, {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
        cache: "no-store",
      });
      lastStatus = response.status;
      if (!response.ok) continue;
      const payload = await response.json() as {
        chart: { result: YahooResult[] | null; error?: { description?: string } };
      };
      const result = payload.chart.result?.[0];
      if (!result) throw new Error("Yahoo returned no data for this symbol.");
      const quote = result.indicators.quote[0];
      if (!quote || !result.timestamp) throw new Error("Yahoo daily prices are unavailable.");
      const session = result.meta.currentTradingPeriod?.regular;
      const now = Date.now() / 1000;
      const candles: Candle[] = [];
      result.timestamp.forEach((timestamp, i) => {
        if (session && timestamp >= session.start && now < session.end) return;
        const open = quote.open[i], high = quote.high[i], low = quote.low[i], close = quote.close[i], volume = quote.volume[i];
        if ([open, high, low, close, volume].some(v => typeof v !== "number" || !Number.isFinite(v))) return;
        if (close! <= 0 || high! < low!) return;
        candles.push({
          date: new Date(timestamp * 1000).toISOString().slice(0, 10),
          open: open!, high: high!, low: low!, close: close!, volume: volume!,
        });
      });
      const analysis = analyze(candles);
      // Load a longer real history rather than manufacturing extra levels.
      if (analysis.levels.length < 20 && range === "2y") return load(symbol, "5y");
      const last = candles.at(-1)!;
      const previous = candles.at(-2)!;
      return {
        symbol: result.meta.symbol ?? symbol,
        name: result.meta.longName ?? result.meta.shortName ?? symbol,
        currency: result.meta.currency ?? "USD",
        exchange: result.meta.fullExchangeName ?? result.meta.exchangeName ?? "Yahoo Finance",
        price: last.close,
        ...(Number.isFinite(result.meta.regularMarketPrice) && result.meta.regularMarketPrice! > 0 &&
            Number.isFinite(result.meta.regularMarketTime) && result.meta.regularMarketTime! > 0 ? {
          marketPrice: result.meta.regularMarketPrice!,
          marketPriceAsOf: new Date(result.meta.regularMarketTime! * 1000).toISOString(),
        } : {}),
        previousClose: previous.close,
        change: last.close - previous.close,
        changePercent: (last.close / previous.close - 1) * 100,
        asOf: last.date,
        fetchedAt: new Date().toISOString(),
        source: "Yahoo Finance · public daily feed",
        dataNote: `Latest completed daily bar, not a live quote. Unadjusted OHLCV. ${candles.length} daily bars loaded (${range} requested). Market data provided by Yahoo Finance and may be delayed. Calculated details are cached until you explicitly refresh; cached results are marked stale after 24 hours.${analysis.levels.length < 20 ? ` Only ${analysis.levels.length} distinct zones were found; no artificial levels have been added.` : ""}`,
        candles, ...analysis,
      };
    } catch (error) {
      if (error instanceof Error && error.message.includes("200 valid")) throw error;
      if (host === "query2.finance.yahoo.com") throw error;
    }
  }
  const error = new Error(lastStatus === 404 ? "Symbol not found. Check the Yahoo ticker, including exchange suffix if needed." :
    "Yahoo's public feed is temporarily unavailable or rate-limited. Please retry shortly.");
  Object.assign(error, { status: lastStatus === 404 ? 404 : 502 });
  throw error;
}

const handleAnalysis: RequestHandler = async (req, res) => {
  const symbol = String(req.params.symbol).trim().toUpperCase();
  if (!/^[A-Z0-9^][A-Z0-9.^=-]{0,19}$/.test(symbol)) {
    res.status(400).json({ error: "Enter a valid Yahoo ticker, such as PLTR, AAPL or RELIANCE.NS." });
    return;
  }
  const cached = cache.get(symbol);
  const forceRefresh = req.method === "POST";
  if (!forceRefresh && cached) {
    res.json(cached.data);
    return;
  }
  const pendingKey = forceRefresh ? `${symbol}:refresh` : symbol;
  try {
    let work = pending.get(pendingKey);
    if (!work) {
      work = load(symbol);
      pending.set(pendingKey, work);
    }
    const data = await work;
    if (cache.size >= 200) cache.delete(cache.keys().next().value!);
    cache.set(symbol, { data });
    res.json(data);
  } catch (error) {
    req.log.warn({ err: error, symbol }, "Stock feed request failed");
    const status = (error as { status?: number }).status ?? 502;
    res.status(status).json({ error: error instanceof Error ? error.message : "Stock data could not be loaded." });
  } finally {
    pending.delete(pendingKey);
  }
};
router.get("/stocks/:symbol/analysis", handleAnalysis);
router.post("/stocks/:symbol/refresh", handleAnalysis);

export default router;
