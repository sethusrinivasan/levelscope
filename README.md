# Levelwise

[![CI Verification](https://github.com/sethusrinivasan/levelwise/actions/workflows/ci.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/ci.yml)
[![Build Android](https://github.com/sethusrinivasan/levelwise/actions/workflows/android-build.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/android-build.yml)
[![Cloudflare Deploy](https://github.com/sethusrinivasan/levelwise/actions/workflows/cloudflare-deploy.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/cloudflare-deploy.yml)
[![CodeQL Security Scan](https://github.com/sethusrinivasan/levelwise/actions/workflows/codeql.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/codeql.yml)
[![Security Audit](https://github.com/sethusrinivasan/levelwise/actions/workflows/security.yml/badge.svg)](https://github.com/sethusrinivasan/levelwise/actions/workflows/security.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Levelwise** is an independent, transparent stock research application designed for **Android** (Google Play Store and Amazon Appstore) and **Web** (hostable serverlessly on Cloudflare Pages).

Levelwise calculates support and resistance price ladders, dynamic tolerance zones, and confluence weights (1–4) using Yahoo Finance's unadjusted public daily feed. The entire application is built around transparent mathematics, honest data labeling, and client-side privacy with **zero accounts, zero ads, zero telemetry, and zero cloud databases**.

---

## Key Features

- **Transparent Technical Analysis**: Calculates swing highs/lows, classic floor pivots ($P$, $S_1$, $S_2$, $R_1$, $R_2$), Fibonacci retracements ($0\%$–$100\%$), and EMAs (20, 50, 200).
- **Dynamic Tolerance Zones**: Non-chain clustering based on $\max(0.5\% \times \text{Price}, 0.5 \times \text{ATR}_{14})$. Arithmetic mean zone pricing with absolute high/low limits.
- **Confluence Scoring (Weight 1–4)**: Measures method family confluence (Swing, Pivot, Fib, EMA). Weight is an indicator of supporting technical families, not a probability or recommendation.
- **Nearest-10 Price Ladder**: Clear display of the nearest 10 resistance zones above and 10 support zones below daily close.
- **Historical Touches**: Counts daily candlestick overlaps across the past 126 trading days.
- **Local Portfolio & Watchlist**:
  - Saved directly on device storage (`AsyncStorage` on native Android, `localStorage` on web).
  - Fractional share support and weighted-average purchase cost calculations.
  - Multi-currency portfolio valuation, daily gain/loss, and unrealized profit/loss.
  - UTF-8 CSV import (`Date,StockTicker,Quantity,PurchasePrice`) with preview and snapshot export.
- **Native Android First-Class Experience**:
  - Edge-to-edge layout, adaptive icon (`#09361c`), themed splash screen.
  - Hardware back button and Android gesture navigation support.
  - Scoped storage file picker (Storage Access Framework) requiring zero invasive permissions.
  - Responsive orientation: automatically follows portrait and landscape.
- **Cloudflare Edge Web Architecture**:
  - Fully hostable on Cloudflare Pages.
  - Edge Functions API (`functions/api/`) running in V8 isolates without cold starts.
  - Same-origin API routing with zero CORS issues.

---

## Architecture & Project Structure

```
levelwise/
├── .github/workflows/
│   ├── android-build.yml       # Builds Google Play AAB & Amazon Appstore APK
│   ├── cloudflare-deploy.yml   # Auto-deploys web frontend + edge functions to Cloudflare Pages
│   └── ci.yml                  # PR validation: tests, typechecks, and web build
├── artifacts/
│   ├── levelwise/              # Cross-platform Expo React Native application
│   │   ├── app/                # Expo Router screens (tabs: analyze, watchlist, learn)
│   │   ├── components/         # LevelChart, PriceLadder, WatchRow, HoldingEditor
│   │   ├── assets/             # 1024x1024 icon, adaptive-icon, splash-icon
│   │   ├── public/             # Cloudflare Pages _headers and _routes.json
│   │   └── app.json            # Android package com.levelwise.app & web config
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

### Prerequisites

- **Node.js**: v20 or v22+
- **pnpm**: v10.26+ (`corepack enable pnpm`)
- **Android SDK & Java 17** (optional, for local native Android builds; GitHub Actions builds automatically)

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

### 1. Web Version (via Cloudflare Wrangler)

```bash
# Build the static web distribution
pnpm run build:web

# Run with Cloudflare Pages local emulator (static files + edge functions)
npx wrangler pages dev artifacts/levelwise/dist --port 8788
```
Visit `http://localhost:8788` in your browser.

### 2. Android App (via Expo)

```bash
# Start Expo development server
cd artifacts/levelwise
pnpm run android
```

---

## Publishing to Google Play Store & Amazon Appstore

The included GitHub Actions workflow (`.github/workflows/android-build.yml`) automatically builds production-ready artifacts on every release tag or manual dispatch:

| Store | Required Artifact | Output Location / CI Artifact |
|---|---|---|
| **Google Play Store** | Android App Bundle (`.aab`) | `build-artifacts/levelwise-google-play.aab` |
| **Amazon Appstore** | Universal Standalone APK (`.apk`) | `build-artifacts/levelwise-amazon-appstore.apk` |

- **Google Play Guide**: See [docs/ANDROID_PUBLISHING_GUIDE.md](docs/ANDROID_PUBLISHING_GUIDE.md) for step-by-step instructions on Console declarations, Play App Signing, and targetSdk 35 compliance.
- **Amazon Appstore Guide**: See the Amazon section in [docs/ANDROID_PUBLISHING_GUIDE.md](docs/ANDROID_PUBLISHING_GUIDE.md) for Fire OS device targeting and APK upload.

---

## Deploying to Cloudflare Pages

1. **Automatic Git Deployment**:
   - In Cloudflare Dashboard, go to **Workers & Pages** > **Connect to Git**.
   - Build Command: `pnpm run build:web`
   - Build Output Directory: `artifacts/levelwise/dist`
2. **GitHub Actions Deployment**:
   - Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to your GitHub repository secrets.
   - Pushes to `main` will automatically build and deploy via `.github/workflows/cloudflare-deploy.yml`.
3. **Manual CLI**:
   ```bash
   pnpm run build:web
   npx wrangler pages deploy artifacts/levelwise/dist --project-name=levelwise
   ```

Detailed deployment instructions are in [docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md](docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md).

---

## Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Android Publishing Guide (Google Play & Amazon Appstore)](docs/ANDROID_PUBLISHING_GUIDE.md)
- [Cloudflare Pages Deployment Guide](docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md)
- [Technical Methodology & Math Formulas](docs/METHODOLOGY.md)
- [Promotional Artwork & Store Assets](docs/marketing/thumbnails/README.md)

---

## License

This project is licensed under the [MIT License](LICENSE). Market data provided by Yahoo Finance public feed for educational technical analysis.
