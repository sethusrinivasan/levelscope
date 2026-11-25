# Levelwise

Levelwise is an iPhone and Android stock-research app focused on support/resistance zones, level weights, and transparent calculation explanations using Yahoo's public daily feed.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/levelwise run dev` — managed Expo mobile workflow
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

- Credit Yahoo Finance for market data and explain Levelwise's documented technical-analysis method. Do not mention reference or inspiration sites anywhere in the app.
- Use completed daily prices rather than presenting delayed daily bars as live quotes.
- Yahoo's unauthenticated public feed is requested server-side; it may change or be rate-limited. Do not silently substitute fabricated prices.
- Confluence counts distinct method families, not repeated hits or probability of success. Watchlists remain local to each device; no accounts or database are needed.

## Product

- Analyze stocks with Yahoo Finance daily candles, transparent indicators, and a nearest-10-per-side support/resistance ladder.
- Support portrait and landscape, following device orientation automatically when the device permits rotation.
- Keep an ordered watchlist with fractional share quantities and average purchase prices, saved on the device.
- Import UTF-8 purchase CSVs (`Date,StockTicker,Quantity,PurchasePrice`) from a file or pasted text. Preview grouped shares and quantity-weighted purchase prices before atomically replacing included holdings; unrelated holdings stay unchanged.
- Export recorded holdings as import-compatible CSV snapshots, downloading on web or saving/sharing on phones. Export dates are snapshot dates and purchase prices are average costs, not reconstructed original trades.
- View invested amount, portfolio valuation and unrealized gain/loss grouped by quote currency. Market quote timestamps and daily-close fallbacks are explicit; no currency conversion is implied.
- Calculated analysis remains cached across restarts and changes only on explicit refresh. Labels show age and mark cached results stale after 24 hours.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
