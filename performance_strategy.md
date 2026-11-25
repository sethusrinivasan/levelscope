# Performance Strategy

## Hot paths
- Express API: GET /api/stocks/:symbol/analysis and POST /api/stocks/:symbol/refresh; GET /api/healthz is trivial.
- Yahoo chart feed is external and potentially rate-limited. Analysis uses two years of daily OHLCV, extended to five when fewer than 20 zones exist; fallback hosts have 12-second per-attempt deadlines.
- API caches up to 200 analyses in-process and deduplicates in-flight requests per symbol/mode. Explicit refresh and ordinary GET have separate pending keys.
- Mobile startup restores persistent analyses before mounting navigation. Saved analyses must survive restarts and only change on explicit refresh; preserve this behavior in performance recommendations.
- Watchlist initial queries and portfolio useQueries can fan out across all uncached tickers. Explicit portfolio refresh and CSV verification already use three-worker queues.
- Production mobile service runs server/serve.js, serving platform manifests and timestamped launch bundles/assets.
- No production timing budget or traffic volume known. Retained development logs show a six-symbol load with 99–302 ms uncached responses and a subsequent 1 ms cached response; do not extrapolate production saturation.

## Large / growing tables
- No active database tables, migrations or application database queries. lib/db is unused scaffold with an empty schema. No database findings warranted.
- Device AsyncStorage contains portfolio snapshots and full analysis documents per ticker. Analysis entries accumulate across successful ticker lookups, with no cleanup; in-memory React Query GC is disabled. Existing device cache size is unknown.
- Watchlists and accumulated holdings have no total ticker cap; CSV import accepts up to 100 tickers and 5,000 rows per file (1 MB).

## Dismissed categories
- (None yet)

## Evidence limits
- RefreshAllLogs returned running workflow logs but no deployment or browser log content. Retained development workflow logs were also inspected.
- Scan is read-only: no database execution, endpoint load tests, project scripts, or service restarts performed.
