import { Router, type RequestHandler } from "express";
import { getOrFetchAnalysis, type IncrementalRefreshInput } from "@workspace/stock-core";

const router = Router();

const handleAnalysis: RequestHandler = async (req, res) => {
  const symbol = String(req.params.symbol);
  const forceRefresh = req.method === "POST";
  let incremental: IncrementalRefreshInput | undefined;
  if (forceRefresh && req.body && typeof req.body === "object") {
    const body = req.body as Partial<IncrementalRefreshInput>;
    if (typeof body.since === "string" && Array.isArray(body.candles) && body.candles.length >= 2) {
      incremental = { since: body.since, candles: body.candles };
    }
  }
  try {
    const data = await getOrFetchAnalysis(symbol, forceRefresh, incremental);
    res.json(data);
  } catch (error) {
    req.log.warn({ err: error, symbol }, "Stock feed request failed");
    const status = (error as { status?: number }).status ?? 502;
    res.status(status).json({ error: error instanceof Error ? error.message : "Stock data could not be loaded." });
  }
};

router.get("/stocks/:symbol/analysis", handleAnalysis);
router.post("/stocks/:symbol/refresh", handleAnalysis);

export default router;
