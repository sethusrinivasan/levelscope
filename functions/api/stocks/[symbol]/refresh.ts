import { getOrFetchAnalysis, type IncrementalRefreshInput } from "../../../../lib/stock-core";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Trace-Id",
  "Access-Control-Expose-Headers": "X-Cache-Status, cf-ray",
};

export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
};

interface PagesContext {
  params: { symbol: string | string[] };
  request: Request;
  waitUntil?: (promise: Promise<unknown>) => void;
}

export const onRequestPost = async (context: PagesContext) => {
  const rawSymbol = Array.isArray(context.params.symbol)
    ? context.params.symbol[0]
    : context.params.symbol;

  if (!rawSymbol) {
    return new Response(
      JSON.stringify({ error: "Stock symbol parameter is required." }),
      {
        status: 400,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS },
      },
    );
  }

  const normalizedSymbol = rawSymbol.trim().toUpperCase();

  const MAX_REFRESH_BODY_BYTES = 512 * 1024;
  const MAX_INCREMENTAL_CANDLES = 2000;

  let incremental: IncrementalRefreshInput | undefined;
  try {
    const contentLength = Number(context.request.headers.get("content-length") ?? "0");
    if (!Number.isFinite(contentLength) || contentLength <= MAX_REFRESH_BODY_BYTES) {
      const text = await context.request.text();
      if (text && text.length <= MAX_REFRESH_BODY_BYTES) {
        const body = JSON.parse(text) as Partial<IncrementalRefreshInput>;
        if (
          typeof body.since === "string" &&
          Array.isArray(body.candles) &&
          body.candles.length >= 2 &&
          body.candles.length <= MAX_INCREMENTAL_CANDLES
        ) {
          incremental = { since: body.since, candles: body.candles };
        }
      }
    }
  } catch {
    // Ignore optional body parse errors and run a full refresh
  }

  try {
    const data = await getOrFetchAnalysis(normalizedSymbol, true, incremental);
    const isClientIncremental = Boolean(incremental && data.refreshMeta?.mode === "incremental");
    const response = new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        // Never store client-supplied incremental merges in the shared edge cache.
        "Cache-Control": isClientIncremental
          ? "private, no-store"
          : "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
        "X-Cache-Status": "REFRESH",
        ...CORS_HEADERS,
      },
    });

    const cfCaches = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
    if (cfCaches && !isClientIncremental) {
      try {
        const url = new URL(context.request.url);
        url.pathname = `/api/stocks/${encodeURIComponent(normalizedSymbol)}/analysis`;
        url.search = "";
        const cacheKey = new Request(url.toString(), { method: "GET" });
        const putPromise = cfCaches.put(cacheKey, response.clone());
        if (typeof context.waitUntil === "function") {
          context.waitUntil(putPromise);
        }
      } catch {
        // Non-blocking
      }
    }

    return response;
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 502;
    const message = err instanceof Error ? err.message : "Stock data could not be loaded.";
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    });
  }
};
