# Cloudflare Pages Deployment Guide

LevelScope includes a high-performance web version optimized for hosting on **Cloudflare Pages** with serverless **Cloudflare Pages Functions** at the edge.

---

## 1. Why Cloudflare Pages?

1. **Zero Server Maintenance**: No VPS, Docker containers, or Node.js processes to manage or restart.
2. **Global Edge CDN**: Static HTML, CSS, JavaScript, and icon assets are cached across Cloudflare's 300+ data centers.
3. **Edge Functions API**:
   - `GET /api/healthz`
   - `GET /api/stocks/:symbol/analysis`
   - `POST /api/stocks/:symbol/refresh`
   The API functions run directly in V8 edge isolates, fetching public market data from Yahoo Finance and executing the LevelScope technical analysis calculations without cold starts.
4. **Zero CORS Issues**: On web, the application communicates with `/api/...` on the same origin.
5. **Free SSL & Custom Domains**: Instant automatic HTTPS on your custom domain or `https://levelscope.pages.dev`.

---

## 2. Deployment Options

### Option A: Direct Cloudflare Pages Git Integration (Recommended)

1. Log in to your [Cloudflare Dashboard](https://dash.cloudflare.com/).
2. Navigate to **Workers & Pages** > **Create application** > **Pages** > **Connect to Git**.
3. Select your GitHub repository (`sethusrinivasan/levelscope`).
4. Set the build configuration:
   - **Project Name**: `levelscope`
   - **Framework preset**: `None`
   - **Build command**: `pnpm run build:web`
   - **Build output directory**: `artifacts/levelscope/dist`
   - **Root directory**: `/`
5. Environment Variables:
   - `NODE_VERSION`: `22`
   - `PNPM_VERSION`: `10.26.1`
6. Click **Save and Deploy**. Cloudflare will build the static web application and automatically compile `functions/` into your edge deployment at `https://levelscope.pages.dev`!

---

### Option B: Automated GitHub Actions Workflow

This repository includes `.github/workflows/cloudflare-deploy.yml` with isolated, least-privilege jobs (`build`, `deploy-cloudflare`, and `deploy-github-pages`).

1. In your Cloudflare Dashboard, obtain a scoped API Token with **Account → Cloudflare Pages: Edit** permissions only (and restrict it to your account):
   - Go to **My Profile** > **API Tokens** > **Create Token** > **Custom Token** (Permission: `Account` / `Cloudflare Pages` / `Edit`).
2. Copy your **Account ID** from the Cloudflare Dashboard sidebar.
3. In your GitHub repository, go to **Settings** > **Environments** > **`cloudflare-pages`** (recommended, with branch rule limited to `main`) or **Settings** > **Secrets and variables** > **Actions** and add:
   - `CLOUDFLARE_API_TOKEN`: Your scoped API token.
   - `CLOUDFLARE_ACCOUNT_ID`: Your Cloudflare account ID.
4. Every push to `main` builds once, deploys to `https://levelscope.pages.dev` (`--branch=main`), and verifies `/api/healthz` and `/order-book.html`.

---

### Option C: Manual CLI Deployment with Wrangler

```bash
# 1. Authenticate locally (once)
pnpm exec wrangler login

# 2. Build the static web bundle
pnpm run build:web

# 3. Deploy to Cloudflare Pages production
pnpm exec wrangler pages deploy artifacts/levelscope/dist --project-name=levelscope --branch=main
```
