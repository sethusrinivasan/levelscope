import { getOrFetchAnalysis } from "../../../../lib/stock-core";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
};

export const onRequestPost = async (context: {
  params: { symbol: string | string[] };
  request: Request;
}) => {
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

  try {
    const data = await getOrFetchAnalysis(rawSymbol, true);
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        ...CORS_HEADERS,
      },
    });
  } catch (err: unknown) {
    const status = (err as { status?: number }).status ?? 502;
    const message = err instanceof Error ? err.message : "Stock data could not be loaded.";
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json", ...CORS_HEADERS },
    });
  }
};
