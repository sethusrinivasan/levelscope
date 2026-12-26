# LevelScope

[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare%20Pages-levelscope.pages.dev-F38020?logo=cloudflare&logoColor=white)](https://levelscope.pages.dev)
[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-sethusrinivasan.github.io%2Flevelscope-181717?logo=github&logoColor=white)](https://sethusrinivasan.github.io/levelscope/)
[![CI](https://github.com/sethusrinivasan/levelscope/actions/workflows/ci.yml/badge.svg)](https://github.com/sethusrinivasan/levelscope/actions/workflows/ci.yml)
[![Security](https://github.com/sethusrinivasan/levelscope/actions/workflows/security.yml/badge.svg)](https://github.com/sethusrinivasan/levelscope/actions/workflows/security.yml)
[![Android Build](https://github.com/sethusrinivasan/levelscope/actions/workflows/android-build.yml/badge.svg)](https://github.com/sethusrinivasan/levelscope/actions/workflows/android-build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Expo](https://img.shields.io/badge/Expo-React%20Native-000020?logo=expo&logoColor=white)](https://expo.dev/)
[![Privacy](https://img.shields.io/badge/Privacy-Zero%20Telemetry-10B981)](#privacy--ethics)

**LevelScope** is an independent, privacy-first technical analysis and portfolio tracking application built for Android and the Web. It calculates transparent support and resistance price ladders, dynamic confluence zones, and multi-session candlestick patterns using public daily market data.

Built on the principle of verifiable math and personal privacy: **zero accounts, zero ads, zero tracking, and zero remote databases**.

---

## Highlights

- **Transparent Technical Levels**: Computes classic floor pivots ($P$, $S_1$, $S_2$, $R_1$, $R_2$), swing extremes, Fibonacci retracements ($0\%$–$100\%$), and exponential moving averages (EMA 20, 50, 200).
- **Confluence Scoring (Weight 1–4)**: Groups nearby technical levels into dynamic tolerance clusters ($\max(0.5\% \times \text{Price}, 0.5 \times \text{ATR}_{14})$) to show where multiple independent methodologies align.
- **3-Level Support & Resistance Bands**: Clear, color-graduated cards showing the 3 nearest resistance ceilings (R1 to R3) and 3 nearest support floors (S1 to S3).
- **Candlestick Pattern Recognition**:
  - Automatically identifies key single- and multi-bar patterns (Doji, Dragonfly, Gravestone, Hammers, Shooting Stars, Engulfing, Marubozu, Spinning Tops).
  - Highlights patterned candles with amber frames and indicator markers.
  - **Click-to-Pin Inspector**: Tap any candle to lock an untruncated breakdown explaining what the pattern is, what technical analysis expects next, and a direct link to Investopedia.
- **Full Screen Charting & Portfolio Cycling**:
  - Expand any chart into an immersive full-screen view.
  - Cycle through your entire portfolio using `< Prev` and `Next >` buttons, quick-tap ticker chips, or desktop arrow keys without exiting full screen.
  - Keeps corporate events and published news conveniently visible towards the bottom.
- **Pre-Market & After-Hours Data**: Displays real-time extended-hours price action and change percentages alongside regular session quotes.
- **Corporate Calendar & Significant Events**: Shows published earnings dates, dividend distribution announcements, and key market catalysts.
- **Adaptive History Scaling**: Automatically adjusts technical indicators for newly listed stocks (such as recent IPOs or limited trading history) down to as few as 2 daily bars.
- **Portfolio & Tax Lots Tracking**:
  - Track holdings, cost basis, unrealized P&L, and portfolio weight allocations.
  - Supports fractional shares and weighted-average cost basis.
  - One-tap snapshot export and import via clean UTF-8 CSV (`Date,StockTicker,Quantity,PurchasePrice`).
- **Compact Watchlist**: Single-page dense layout displaying price changes, after-hours movement, and key support/resistance boundaries at a glance.

---

## Privacy & Ethics

LevelScope was built to respect users:
- **No accounts or logins**: All portfolio data and watchlists are stored entirely in local device storage (`AsyncStorage` / `localStorage`).
- **Zero telemetry & zero analytics**: No third-party tracking scripts, trackers, or cookies.
- **Transparent methodology**: Every calculation is deterministic, open source, and documented.

---

## Architecture

LevelScope is a privacy-first technical analysis application available on modern web browsers and Android devices. When a user requests a stock ticker, the lightweight edge backend queries public daily market bars from Yahoo Finance. A deterministic calculation engine computes mathematical support and resistance price ladders, Fibonacci retracements, moving averages, and candlestick patterns.

All user-specific data—such as personal watchlists, portfolios, transaction lots, and cost bases—remains strictly inside the user's local device storage. The system requires no user accounts, runs no tracking telemetry, and maintains no cloud database. Public market ticker calculations are cached at the network edge so multiple users exploring the same stock immediately reuse the computed results.

---

## Market Data & Attribution

Market data is retrieved via Yahoo Finance's public chart endpoints. Data may be delayed and is provided for research and informational purposes. LevelScope is an independent educational tool and is not affiliated with, sponsored by, or endorsed by Yahoo! Inc.

---

## Getting Started

### Prerequisites

- **Node.js**: `v20.x` or later
- **pnpm**: `v9.x` or later

### Installation

```bash
# Clone the repository
git clone https://github.com/sethusrinivasan/levelscope.git
cd levelscope

# Install workspace dependencies
pnpm install

# Run test suites
pnpm run test

# Typecheck the workspace
pnpm run typecheck
```

### Local Development

```bash
# Build web bundle and launch the local server
pnpm run build:web
node scripts/dev-server.mjs
```

Open [http://localhost:8788](http://localhost:8788) in your browser.

---

## Deployment & Builds

- **Cloudflare Pages**: Deploys statically with edge functions under `functions/api/`. Push to `main` triggers auto-deployment via GitHub Actions to [levelscope.pages.dev](https://levelscope.pages.dev).
- **Android**: Expo builds production Android App Bundles (`.aab`) for Google Play and standalone installable APKs via `.github/workflows/android-build.yml`.

---

## Documentation

- [Technical Methodology & Math](docs/METHODOLOGY.md)
- [Local VS Code Debugging Guide](docs/VSCODE_DEBUGGING.md)
- [Consented Feedback & Flight Recorder Architecture](docs/CONSENTED_FEEDBACK_ARCHITECTURE.md)
- [Optional Google Sign-In & D1 Profile Sync](docs/OPTIONAL_GOOGLE_AUTH_SETUP.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Android Publishing Guide](docs/ANDROID_PUBLISHING_GUIDE.md)
- [Cloudflare Pages Deployment](docs/CLOUDFLARE_DEPLOYMENT_GUIDE.md)
- [AWS Amplify Hosting Deployment](docs/AWS_AMPLIFY_DEPLOYMENT_GUIDE.md)
- [Security Policy](SECURITY.md)

---

## License

This project is licensed under the [MIT License](LICENSE). Market data attribution: Yahoo Finance.
