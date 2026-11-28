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
3. Select your GitHub repository (`sethusrinivasan/levelwise`).
4. Set the build configuration:
   - **Project Name**: `levelscope`
   - **Framework preset**: `None`
   - **Build command**: `pnpm run build:web`
   - **Build output directory**: `artifacts/levelwise/dist`
   - **Root directory**: `/`
5. Environment Variables:
   - `NODE_VERSION`: `22`
   - `PNPM_VERSION`: `10.26.1`
6. Click **Save and Deploy**. Cloudflare will build the static web application and automatically compile `functions/` into your edge deployment at `https://levelscope.pages.dev`!

---

### Option B: Automated GitHub Actions Workflow

This repository includes `.github/workflows/cloudflare-deploy.yml`.

1. In your Cloudflare Dashboard, obtain an API Token with **Cloudflare Pages: Edit** permissions:
   - Go to **My Profile** > **API Tokens** > **Create Token** > **Edit Cloudflare Workers/Pages**.
2. Copy your **Account ID** from the Cloudflare Dashboard sidebar.
3. In your GitHub repository, go to **Settings** > **Secrets and variables** > **Actions** and add:
   - `CLOUDFLARE_API_TOKEN`: Your API token.
   - `CLOUDFLARE_ACCOUNT_ID`: Your Cloudflare account ID.
4. Every push to `main` will build and deploy the web version automatically.

---

### Option C: Manual CLI Deployment with Wrangler

```bash
# 1. Build the static web bundle
pnpm run build:web

# 2. Deploy to Cloudflare Pages
npx wrangler pages deploy artifacts/levelwise/dist --project-name=levelscope
```
