# LevelScope

[![CI Verification](https://github.com/sethusrinivasan/levelwise/actions/workflows/ci.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/ci.yml)
[![Build Android](https://github.com/sethusrinivasan/levelwise/actions/workflows/android-build.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/android-build.yml)
[![Cloudflare Deploy](https://github.com/sethusrinivasan/levelwise/actions/workflows/cloudflare-deploy.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/cloudflare-deploy.yml)
[![CodeQL Security Scan](https://github.com/sethusrinivasan/levelwise/actions/workflows/codeql.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/codeql.yml)
[![Security Audit](https://github.com/sethusrinivasan/levelwise/actions/workflows/security.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**LevelScope** is an independent, transparent stock research application designed for **Android** (Google Play Store and Amazon Appstore) and **Web** (hostable serverlessly on Cloudflare Pages).

LevelScope calculates support and resistance price ladders, dynamic tolerance zones, and confluence weights (1–4) using Yahoo Finance's unadjusted public daily feed. The entire application is built around transparent mathematics, honest data labeling, and client-side privacy with **zero accounts, zero ads, zero telemetry, and zero cloud databases**.

---

## Key Features

- **Transparent Technical Analysis**: Calculates swing highs/lows, classic floor pivots ($P$, $S_1$, $S_2$, $R_1$, $R_2$), Fibonacci retracements ($0\%$–$100\%$), and EMAs (20, 50, 200).
- **Dynamic Tolerance Zones**: Non-chain clustering based on $\max(0.5\% \times \text{Price}, 0.5 \times \text{ATR}_{14})$. Arithmetic mean zone pricing with absolute high/low limits.
- **Confluence Scoring (Weight 1–4)**: Measures method family confluence (Swing, Pivot, Fib, EMA). Weight is an indicator of supporting technical families, not a probability or recommendation.
- **Nearest-10 Price Ladder & 3-Level Horizontal Bands**:
  - Clear display of nearest 10 resistance zones above and 10 support zones below daily close.
  - Dedicated 3-level Support & Resistance horizontal bands visualizer with lighter-to-darker color gradations (Support in green, Resistance in red).
  - Tappable level inspector for deep evidence breakdown and touches.
- **Interactive Technical Charting**:
  - Time horizons: **1W (1 Week)**, 1M, 3M, 6M, 1Y.
  - Candlestick price chart with 20, 50, and 200 daily EMAs.
  - **Volume Graph Overlay**: Toggleable on/off directly from chart controls.
  - Interactive crosshair hover tooltip with full OHLCV statistics and price pill on axis.
- **Portfolio Quick Navigator**:
  - Browse seamlessly through saved portfolio stocks with `< Prev` and `Next >` controls or the ticker chip strip without leaving the Analyze page.
  - Keyboard navigation (Left/Right arrow keys) supported on Web.
- **Dedicated Portfolio Tab & Detailed Breakdown**:
  - Full breakdown of stock holdings, purchase quantities, average cost basis, current market price, and unrealized gain/loss ($ and %).
  - Long vs. Short holding classification badge.
  - Direct hyperlinks linking each position back to its full Analyze page.
  - Portfolio weight allocation, currency subtotals, and one-tap CSV export.
- **Streamlined Watchlist with View & Edit Modes**:
  - **View Mode (Default)**: Clean presentation of ticker performance, key 3-level bands, and position summary. Tap any row to open full analysis.
  - **Edit Mode**: Reveals UX controls for reordering ticker positions (Move Up/Down), removing items, editing holdings, and adding stocks.
- **Local Portfolio & Storage**:
  - Saved directly on device storage (`AsyncStorage` on native Android, `localStorage` on web).
  - Fractional share support and weighted-average purchase cost calculations.
  - Multi-currency portfolio valuation, daily gain/loss, and unrealized profit/loss.
  - UTF-8 CSV import (`Date,StockTicker,Quantity,PurchasePrice`) with preview and snapshot export.
- **Native Android First-Class Experience**:
  - Package ID: `com.levelscope.app`
  - Edge-to-edge layout, adaptive icon (`#09361c`), themed splash screen.
  - Hardware back button and Android gesture navigation support.
  - Scoped storage file picker (Storage Access Framework) requiring zero invasive permissions.
  - Responsive orientation: automatically follows portrait and landscape.
- **Cloudflare Edge Web Architecture**:
  - Hostable on Cloudflare Pages (`https://levelscope.pages.dev`).
  - Edge Functions API (`functions/api/`) running in V8 isolates without cold starts.
  - Same-origin API routing with zero CORS issues.

---

## Architecture & Project Structure

```
levelwise/
├── .github/workflows/
│   ├── android-build.yml       # Builds Google Play AAB & Amazon Appstore APK
│   ├── cloudflare-deploy.yml   # Auto-deploys web frontend + edge functions to Cloudflare Pages
│   ├── codeql.yml              # CodeQL semantic static security scanner
│   ├── security.yml            # Gitleaks secret scanning & pnpm audit
│   └── ci.yml                  # PR validation: tests, typechecks, and web build
├── artifacts/
│   ├── levelwise/              # Cross-platform Expo React Native application
│   │   ├── app/                # Expo Router screens (tabs: analyze, watchlist, learn)
│   │   ├── components/         # LevelChart, PriceLadder, WatchRow, HoldingEditor
│   │   ├── assets/             # 1024x1024 icon, adaptive-icon, splash-icon
│   │   ├── public/             # Cloudflare Pages _headers and _routes.json
│   │   └── app.json            # Android package com.levelscope.app & web config
│   └── api-server/             # Optional Express 5 backend for local development
├── functions/api/              # Cloudflare Pages Functions (Edge API)
│   ├── healthz.ts              # GET /api/healthz
│   └── stocks/[symbol]/
│       ├── analysis.ts         # GET /api/stocks/:symbol/analysis
│       └── refresh.ts          # POST /api/stocks/:symbol/refresh
├── lib/
│   ├── stock-core/             # Shared TypeScript calculation & Yahoo loader engine
│   ├── api-client-react/       # React Query hooks & custom fetch client
│   ├── api-spec/               # OpenAPI 3.1.0 specifications
│   └── api-zod/                # Zod schemas & runtime validation
├── docs/                       # Publishing, architecture, and methodology guides
├── wrangler.toml               # Cloudflare Pages configuration
└── package.json                # Workspace scripts & dependencies
```

---

## Getting Started

### Installation

```bash
# Install workspace dependencies
pnpm install

# Run all test suites
pnpm run test

# Run typecheck across all packages and functions
pnpm run typecheck
```

---

## Running Locally

```bash
# Build web assets and run the local multi-port server (ports 8788, 8081, 5000, 3000)
pnpm run build:web
node scripts/dev-server.mjs
```
Visit `http://localhost:8788` or `http://localhost:8081` in your browser.

---

## Publishing to Google Play Store & Amazon Appstore

The GitHub Actions workflow (`.github/workflows/android-build.yml`) automatically builds production-ready artifacts on every release tag or manual dispatch:

| Store | Required Artifact | Output Location / CI Artifact |
|---|---|---|
| **Google Play Store** | Android App Bundle (`.aab`) | `build-artifacts/levelscope-google-play.aab` |
| **Amazon Appstore** | Universal Standalone APK (`.apk`) | `build-artifacts/levelscope-amazon-appstore.apk` |

- **Google Play Guide**: See [docs/ANDROID_PUBLISHING_GUIDE.md](docs/ANDROID_PUBLISHING_GUIDE.md) for step-by-step instructions on Console declarations, Play App Signing, and targetSdk 35 compliance.
- **Amazon Appstore Guide**: See the Amazon section in [docs/ANDROID_PUBLISHING_GUIDE.md](docs/ANDROID_PUBLISHING_GUIDE.md) for Fire OS device targeting and APK upload.

---

## Deploying to Cloudflare Pages

1. **Automatic Git Deployment**:
   - In Cloudflare Dashboard, go to **Workers & Pages** > **Connect to Git**.
   - Project Name: `levelscope`
   - Build Command: `pnpm run build:web`
   - Build Output Directory: `artifacts/levelwise/dist`
   - Production URL: `https://levelscope.pages.dev`
2. **GitHub Actions Deployment**:
   - Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to your GitHub repository secrets.
   - Pushes to `main` automatically deploy via `.github/workflows/cloudflare-deploy.yml`.

Detailed deployment instructions are in [docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md](docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md).

---

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Android Publishing Guide (Google Play & Amazon Appstore)](docs/ANDROID_PUBLISHING_GUIDE.md)
- [Cloudflare Pages Deployment Guide](docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md)
- [Technical Methodology & Math Formulas](docs/METHODOLOGY.md)
- [Security Policy](SECURITY.md)
