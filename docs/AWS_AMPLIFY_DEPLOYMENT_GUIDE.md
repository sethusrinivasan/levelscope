# AWS Amplify Hosting Deployment Guide

LevelScope includes repository-level AWS Amplify Hosting configuration via [`amplify.yml`](../amplify.yml) and [`customHttp.yml`](../customHttp.yml).

Because LevelScope's live `/api/*` edge functions run on Cloudflare Pages (`https://levelscope.pages.dev`) with CORS enabled, AWS Amplify builds and hosts the static Expo web application while calling the shared Cloudflare edge API via `EXPO_PUBLIC_API_URL` (the same architecture used for GitHub Pages).

---

## 1. Included Configuration Files

- [`amplify.yml`](../amplify.yml) — Enables `pnpm@10.26.1` via Corepack, installs dependencies (`--frozen-lockfile`), injects `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_BUILD_NUMBER`, and `EXPO_PUBLIC_BUILD_TIMESTAMP`, runs `pnpm run test` and `pnpm run typecheck`, builds `artifacts/levelscope/dist`, copies `+not-found.html` → `404.html`, and caches `.pnpm-store`.
- [`customHttp.yml`](../customHttp.yml) — Mirrors Cloudflare Pages security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) and immutable cache headers for `_expo/static/**` and `assets/**`.

---

## 2. Connect Repository in AWS Amplify Console

1. Open the [AWS Amplify Console](https://console.aws.amazon.com/amplify/home) and select your region.
2. Click **Create new app** → **GitHub** → authorize access to `sethusrinivasan/levelscope` → choose branch **`main`**.
3. Amplify automatically detects **`amplify.yml`** at the repository root. Confirm the artifact directory is **`artifacts/levelscope/dist`**.
4. Under **Advanced settings → Environment variables**, set (optional — defaults are already in `amplify.yml`):
   - `EXPO_PUBLIC_API_URL` = `https://levelscope.pages.dev` *(change only if you host the `/api/*` backend elsewhere)*
   - `EXPO_PUBLIC_FEEDBACK_URL` = *(leave unset for zero-backend local-only feedback)*
5. Ensure the build image uses **Node.js 22** (or configure `nvm use 22` in Amplify Build image settings).
6. Click **Save and deploy**.

---

## 3. Clean URLs / Rewrites (Recommended)

In **Amplify Console → App settings → Rewrites and redirects**, add clean-route handling for Expo Router static exports:

| Source address | Target address | Type |
|---|---|---|
| `^/(learn\|portfolio\|watchlist\|order-book\|about-data\|feedback)$` | `/$1.html` | `200 (Rewrite)` |
| `/<*>` | `/404.html` | `404 (Rewrite)` |

*(Note: verify `/`, `/learn`, `/order-book`, `/portfolio`, `/watchlist`, `/about-data`, and `/feedback` return HTTP `200` after your first Amplify deployment.)*

---

## 4. Frugal Full-Stack AWS Deployment (`template.yaml` + Zero-LocalStack AWS Emulator)

In addition to AWS Amplify Hosting, [`template.yaml`](../template.yaml) provisions the complete LevelScope stack using the most cost-effective serverless AWS services (pay-per-request, zero NAT gateways, zero RDS, **~$0/month under AWS Free Tier**):

| Layer | AWS Service | Why Frugal |
|---|---|---|
| Static Web | S3 (private, encrypted) + CloudFront (`PriceClass_100` + OAC + `UrlRewriteFunction`) | NA/EU cheapest edge tier; 1 TB/mo & 10M req/mo Free Tier |
| API Gateway | HTTP API v2 (`ThrottlingRateLimit: 25`, `Burst: 50`) | ~71% cheaper than REST API (`$1.00/M` vs `$3.50/M`); protects against runaway cost |
| Compute | Single Lambda (`arm64` Graviton2, `nodejs22.x`, `256 MB`, `15s`) | ~20% cheaper than x86_64; reuses `functions/api/*` directly |
| Profile DB | DynamoDB (`PAY_PER_REQUEST`, SSE enabled) | Scales to **$0/mo at idle**; stores optional Google-auth watchlists/preferences |
| Logs | CloudWatch Log Group (`RetentionInDays: 14`) | Caps log storage growth automatically |
| Cost Guard | Optional `AWS::Budgets::Budget` (`$5/mo`, 80% email alert) | Activated automatically when `BudgetAlertEmail` is supplied |

### Required Resource Tags (Applied to Every Taggable Resource)
- `Project=LevelScope`
- `Application=levelscope`
- `Environment=<dev|staging|prod>`
- `ManagedBy=SAM-CloudFormation`
- `Owner=<sethusrinivasan>`
- `CostCenter=<levelscope-app>`
- `Component=<static-web|cdn|api-gateway|api-lambda|database|observability>`

### Run the Exact Same Stack Locally (AWS Emulator — Zero LocalStack, Zero Docker)
```bash
./start-aws-emulator.sh
# or: ./start-aws-emulator.sh --skip-build --port 8789 --env dev
# or: pnpm run aws:emulator
```
Starts [`aws/emulator.ts`](../aws/emulator.ts) on `http://127.0.0.1:8789`, routing every `/api/*` request through the exact [`aws/lambda.ts`](../aws/lambda.ts) HTTP API v2 handler (with a local DynamoDB-compatible `user_profiles` store) and serving `artifacts/levelscope/dist` with the exact CloudFront clean-URL rewrites and CSP headers from `template.yaml`.

### Deploy to a Real AWS Account (Any Region)
```bash
# Preview exact commands without AWS credentials:
./deploy-aws.sh --region us-east-1 --env prod --dry-run

# Deploy stack, sync S3 assets with proper cache headers, invalidate CloudFront:
./deploy-aws.sh --region us-east-1 --env prod --budget-email you@example.com
```
[`deploy-aws.sh`](../deploy-aws.sh) validates `aws`, `sam`, and `pnpm`, runs `pnpm run test` and `pnpm run build:web`, deploys `template.yaml` with full resource + stack tags, uploads immutable static assets and short-cached HTML to the private S3 bucket, and invalidates CloudFront.
- Point `EXPO_PUBLIC_API_URL` in Amplify to `ApiUrl` if mixing Amplify + Lambda, or use `WebsiteUrl` directly for the single-stack CloudFront deployment.
