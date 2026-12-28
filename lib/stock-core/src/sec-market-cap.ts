export interface SecMarketCapInfo {
  marketCap: number;
  marketCapAsOf: string; // YYYY-MM-DD end date of reported share count
  marketCapSource: string; // e.g. "SEC 10-Q (2026-10-23)"
  sharesOutstanding: number;
}

interface SecTickerEntry {
  cik_str: number;
  ticker: string;
}

interface SecConceptFact {
  end?: string;
  val?: number;
  form?: string;
  filed?: string;
}

const SEC_USER_AGENT = "LevelScope/1.0 (https://levelscope.pages.dev)";
const TICKER_MAP_TTL_MS = 24 * 60 * 60 * 1000;
const SHARES_TTL_MS = 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_SHARE_AGE_DAYS = 550; // ~18 months; rejects stale legacy share-class tags

let tickerMapCache: { map: Map<string, string>; expiresAt: number } | null = null;
let pendingTickerMap: Promise<Map<string, string> | null> | null = null;
const sharesCache = new Map<
  string,
  { value: { val: number; end: string; form: string } | null; expiresAt: number }
>();

/** Compute average daily trading volume over the last `window` completed bars. */
export function computeAvgVolume(
  candles: ReadonlyArray<{ volume?: number }>,
  window = 30,
): number | undefined {
  if (!Array.isArray(candles) || candles.length === 0) return undefined;
  const slice = candles.slice(-Math.max(1, window));
  let sum = 0;
  let count = 0;
  for (const bar of slice) {
    if (typeof bar?.volume === "number" && Number.isFinite(bar.volume) && bar.volume >= 0) {
      sum += bar.volume;
      count += 1;
    }
  }
  if (count === 0) return undefined;
  return Math.round(sum / count);
}

async function getTickerCikMap(fetchImpl: typeof fetch): Promise<Map<string, string> | null> {
  if (tickerMapCache && Date.now() < tickerMapCache.expiresAt) {
    return tickerMapCache.map;
  }
  if (pendingTickerMap) return pendingTickerMap;

  pendingTickerMap = (async () => {
    try {
      const res = await fetchImpl("https://www.sec.gov/files/company_tickers.json", {
        headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as Record<string, SecTickerEntry>;
      const map = new Map<string, string>();
      for (const entry of Object.values(data)) {
        if (entry?.ticker && Number.isFinite(entry?.cik_str)) {
          const cik = String(entry.cik_str).padStart(10, "0");
          const upper = entry.ticker.toUpperCase();
          map.set(upper, cik);
          // Mirror Yahoo's dash notation for share classes (BRK-B vs BRK.B)
          if (upper.includes(".")) map.set(upper.replace(/\./g, "-"), cik);
          if (upper.includes("-")) map.set(upper.replace(/-/g, "."), cik);
        }
      }
      tickerMapCache = { map, expiresAt: Date.now() + TICKER_MAP_TTL_MS };
      return map;
    } catch {
      return null;
    } finally {
      pendingTickerMap = null;
    }
  })();

  return pendingTickerMap;
}

function pickLatestFreshFact(
  facts: SecConceptFact[] | undefined,
  nowMs: number,
): { val: number; end: string; form: string } | null {
  if (!Array.isArray(facts) || facts.length === 0) return null;
  let best: { val: number; end: string; form: string; endMs: number } | null = null;
  for (const f of facts) {
    if (typeof f?.val !== "number" || !Number.isFinite(f.val) || f.val <= 0) continue;
    if (typeof f?.end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(f.end)) continue;
    const endMs = Date.parse(`${f.end}T00:00:00Z`);
    if (!Number.isFinite(endMs)) continue;
    const ageDays = (nowMs - endMs) / (24 * 60 * 60 * 1000);
    if (ageDays > MAX_SHARE_AGE_DAYS || ageDays < -7) continue;
    if (!best || endMs > best.endMs) {
      best = { val: f.val, end: f.end, form: f.form || "SEC", endMs };
    }
  }
  return best ? { val: best.val, end: best.end, form: best.form } : null;
}

const SHARE_CONCEPTS = [
  "dei/EntityCommonStockSharesOutstanding",
  "us-gaap/CommonStockSharesOutstanding",
  "us-gaap/WeightedAverageNumberOfSharesOutstandingBasic",
] as const;

export async function getSecMarketCap(
  symbol: string,
  price: number,
  options?: { fetchImpl?: typeof fetch; nowMs?: number; skipCache?: boolean; minMarketCap?: number },
): Promise<SecMarketCapInfo | null> {
  if (!symbol || !Number.isFinite(price) || price <= 0) return null;
  const normalized = symbol.trim().toUpperCase();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const nowMs = options?.nowMs ?? Date.now();

  let sharesEntry: { val: number; end: string; form: string } | null = null;
  const cached = !options?.skipCache ? sharesCache.get(normalized) : undefined;
  if (cached && nowMs < cached.expiresAt) {
    sharesEntry = cached.value;
  } else {
    const cikMap = await getTickerCikMap(fetchImpl);
    const cik = cikMap?.get(normalized);
    if (!cik) {
      if (!options?.skipCache) {
        sharesCache.set(normalized, { value: null, expiresAt: nowMs + NEGATIVE_TTL_MS });
      }
      return null;
    }

    for (const concept of SHARE_CONCEPTS) {
      try {
        const res = await fetchImpl(
          `https://data.sec.gov/api/xbrl/companyconcept/CIK${cik}/${concept}.json`,
          {
            headers: { "User-Agent": SEC_USER_AGENT, Accept: "application/json" },
            signal: AbortSignal.timeout(2500),
          },
        );
        if (!res.ok) continue;
        const json = (await res.json()) as { units?: { shares?: SecConceptFact[] } };
        const picked = pickLatestFreshFact(json?.units?.shares, nowMs);
        if (picked) {
          sharesEntry = picked;
          break;
        }
      } catch {
        // Non-blocking fallback to next concept
      }
    }

    if (!options?.skipCache) {
      if (sharesCache.size >= 500) {
        const oldest = sharesCache.keys().next().value;
        if (oldest) sharesCache.delete(oldest);
      }
      sharesCache.set(normalized, {
        value: sharesEntry,
        expiresAt: nowMs + (sharesEntry ? SHARES_TTL_MS : NEGATIVE_TTL_MS),
      });
    }
  }

  if (!sharesEntry) return null;
  const marketCap = Math.round(price * sharesEntry.val);
  if (!Number.isFinite(marketCap) || marketCap <= 0) return null;
  // Guard against rare XBRL filings tagged in thousands (e.g., computed cap < 1 day of dollar volume).
  if (typeof options?.minMarketCap === "number" && marketCap < options.minMarketCap) {
    return null;
  }

  return {
    marketCap,
    marketCapAsOf: sharesEntry.end,
    marketCapSource: `SEC ${sharesEntry.form} (${sharesEntry.end})`,
    sharesOutstanding: sharesEntry.val,
  };
}
