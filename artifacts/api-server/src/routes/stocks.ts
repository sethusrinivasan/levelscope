import { Router, type RequestHandler } from "express";
import { getOrFetchAnalysis } from "@workspace/stock-core";

const router = Router();

const handleAnalysis: RequestHandler = async (req, res) => {
  const symbol = String(req.params.symbol);
  const forceRefresh = req.method === "POST";
  try {
    const data = await getOrFetchAnalysis(symbol, forceRefresh);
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
