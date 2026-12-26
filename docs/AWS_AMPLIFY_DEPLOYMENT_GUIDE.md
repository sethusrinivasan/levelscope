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

## 4. Direct AWS Lambda / API Gateway Backend (No LocalStack Required)

The repository includes a thin, zero-LocalStack AWS Lambda HTTP API v2 adapter and standard SAM/CloudFormation template:
- [`aws/lambda.ts`](../aws/lambda.ts) — Reuses `functions/api/*` and `lib/stock-core/*` directly for `GET/HEAD /api/healthz`, `GET/HEAD /api/stocks/:symbol/analysis`, `POST /api/stocks/:symbol/refresh`, `GET/HEAD /api/stocks/:symbol/events`, and `POST /api/feedback`.
- [`template.yaml`](../template.yaml) — Standard AWS Serverless template (`nodejs22.x`, esbuild bundling) for deploying directly to AWS Lambda + HTTP API.
- Tested directly in plain Node.js 22 by `artifacts/levelscope/scripts/test-local-server.cjs` with no Docker or LocalStack dependency.
- Point `EXPO_PUBLIC_API_URL` in Amplify to the stack's `ApiUrl` output if you want both frontend and API hosted on AWS.
