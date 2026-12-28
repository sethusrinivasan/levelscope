import { computeAvgVolume, getOrFetchAnalysis, getSecMarketCap } from "../../../../lib/stock-core";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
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

export const onRequestGet = async (context: PagesContext) => {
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

  // Edge cache lookup: reuse public read-only ticker data across all users
  let cacheKey: Request | null = null;
  const cfCaches = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;

  if (cfCaches) {
    try {
      const url = new URL(context.request.url);
      url.pathname = `/api/stocks/${encodeURIComponent(normalizedSymbol)}/analysis`;
      url.search = "";
      cacheKey = new Request(url.toString(), { method: "GET" });

      const cached = await cfCaches.match(cacheKey);
      if (cached) {
        const hit = new Response(cached.body, cached);
        hit.headers.set("X-Cache-Status", "HIT");
        Object.entries(CORS_HEADERS).forEach(([k, v]) => hit.headers.set(k, v));
        return hit;
      }
    } catch {
      // Ignore cache match errors and proceed to load
    }
  }

  try {
    const raw = await getOrFetchAnalysis(normalizedSymbol, false);
    const avgVolume30d = computeAvgVolume(raw.candles, 30);
    const activePrice = raw.marketPrice ?? raw.price;
    const minMarketCap = avgVolume30d !== undefined && activePrice > 0 ? avgVolume30d * activePrice : undefined;
    const secCap = await getSecMarketCap(normalizedSymbol, activePrice, { minMarketCap }).catch(() => null);
    const data = {
      ...raw,
      ...(avgVolume30d !== undefined ? { avgVolume30d } : {}),
      ...(secCap
        ? {
            marketCap: secCap.marketCap,
            marketCapAsOf: secCap.marketCapAsOf,
            marketCapSource: secCap.marketCapSource,
          }
        : {}),
    };
    const response = new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
        "X-Cache-Status": "MISS",
        ...CORS_HEADERS,
      },
    });

    if (cfCaches && cacheKey) {
      try {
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

export const onRequestHead = async (context: PagesContext) => {
  const res = await onRequestGet(context);
  return new Response(null, { status: res.status, headers: res.headers });
};
