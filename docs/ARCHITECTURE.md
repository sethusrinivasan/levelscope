# Levelwise Architecture & System Design

Levelwise is a cross-platform financial research application that computes technical support and resistance zones, confluence weights, and indicators from Yahoo Finance public daily market data. The app is designed with a **privacy-first, client-side persistence** architecture with zero account requirements, zero cloud database lock-in, and zero server dependencies.

```
+-------------------------------------------------------------------------------+
|                                  CLIENTS                                      |
|                                                                               |
|   +--------------------------+               +----------------------------+   |
|   |   Android Native App     |               |    Cloudflare Web App      |   |
|   |  - Google Play (.aab)    |               |   - Cloudflare Pages       |   |
|   |  - Amazon Appstore (.apk)|               |   - Static HTML/CSS/JS     |   |
|   |  - Adaptive Icon / Splash|               |   - PWA / Responsive UI    |   |
|   |  - Material 3 & SAF      |               |   - Zero-install Browser   |   |
|   +------------+-------------+               +--------------+-------------+   |
|                |                                            |                 |
|                +---------------------+----------------------+                 |
|                                      |                                        |
+--------------------------------------v----------------------------------------+
                                       |
                   +-------------------+--------------------+
                   |       Shared API & Stock Engine        |
                   |       (@workspace/stock-core)          |
                   |                                        |
                   | - Pure TypeScript Algorithms           |
                   | - Swing Extremes, Pivots, Fibs, EMAs   |
                   | - Confluence Weighting (1-4)           |
                   | - Tolerance Zone Clustering            |
                   | - 126-Bar Range Touches                |
                   +-------------------+--------------------+
                                       |
         +-----------------------------+-----------------------------+
         |                                                           |
+--------v-----------------------+                 +-----------------v-----------------------+
|  Cloudflare Edge Functions     |                 |  Node / Express Server (Optional)       |
|  (functions/api/[[route]].ts)  |                 |  (artifacts/api-server)                 |
|  - Edge V8 Isolates (Zero-Cold)|                 |  - Local Dev & Self-Hosted Express 5    |
|  - Standard Web fetch & CORS   |                 |  - Docker & Node 22/24 environments     |
+----------------+---------------+                 +-----------------+-----------------------+
                 |                                                   |
                 +-----------------------------+---------------------+
                                               |
                               +---------------v---------------+
                               |  Yahoo Finance Public API     |
                               |  (v8/finance/chart unadjusted)|
                               +-------------------------------+
```

---

## 1. Core Principles

1. **Decoupled & Open**: Completely removed Replit-specific wrappers (`create-launch`, internal proxy headers, and container limits). The project now builds natively with standard Expo, Gradle, and Cloudflare Wrangler.
2. **Deterministic Technical Analysis**: Every level and indicator is mathematically derived from daily OHLC bars. No subjective human calls or fabricated levels.
3. **Local Privacy**: User watchlists, transaction histories, and portfolio cost bases remain on the user's device (`AsyncStorage` on native, `localStorage` on web). No account registration or external database needed.
4. **Resilient Data Feed**: Directly interfaces with Yahoo Finance public chart endpoints (`query1` / `query2`), with automatic fallback from 2-year to 5-year history when fewer than 20 zones are discovered.
5. **Universal Portability**: Identical visual rendering and mathematical output across Android (phones and tablets), Amazon Fire OS, iOS, and modern desktop/mobile web browsers.

---

## 2. Monorepo Organization

```
levelwise/
├── .github/
│   └── workflows/
│       ├── android-build.yml       # Automated AAB (Play Store) & APK (Amazon) pipeline
│       ├── cloudflare-deploy.yml   # Continuous deployment to Cloudflare Pages
│       └── ci.yml                  # PR validation (tests, typecheck, builds)
├── artifacts/
│   ├── levelwise/                  # Unified Expo React Native application
│   │   ├── app/                    # Expo Router file-based screens
│   │   ├── components/             # Reusable UI widgets, charts & modals
│   │   ├── constants/              # App color tokens & typography
│   │   ├── context/                # React context & query client providers
│   │   ├── hooks/                  # Custom React hooks (colors, responsiveness)
│   │   ├── lib/                    # Client portfolio, import/export adapters
│   │   ├── public/                 # Static assets, _headers, _routes.json
│   │   └── app.json                # First-class Android & Web Expo configuration
│   └── api-server/                 # Express 5 development server
├── functions/                      # Cloudflare Pages Functions
│   └── api/
│       ├── healthz.ts              # GET /api/healthz
│       └── stocks/
│           └── [symbol]/
│               ├── analysis.ts     # GET /api/stocks/:symbol/analysis
│               └── refresh.ts      # POST /api/stocks/:symbol/refresh
├── lib/
│   ├── stock-core/                 # Shared calculation engine (pure TypeScript)
│   ├── api-client-react/           # TanStack React Query hooks & fetch client
│   ├── api-spec/                   # OpenAPI 3.1.0 specifications
│   └── api-zod/                    # Generated Zod validation schemas
├── docs/                           # Publishing, deployment & methodology docs
├── wrangler.toml                   # Cloudflare Pages configuration
└── package.json                    # Monorepo root scripts & pnpm workspace
```

---

## 3. Technology Stack

- **Mobile Framework**: Expo SDK 58, React Native 0.88, React 19, Expo Router 58
- **Web Runtime**: Cloudflare Pages + Cloudflare Pages Functions (V8 edge isolates)
- **State Management**: TanStack Query (React Query) with client-side 24-hour cache
- **Graphics & Charts**: `react-native-svg` (vector-based candlestick & zone rendering)
- **Persistence**: `@react-native-async-storage/async-storage`
- **Build Systems**:
  - Android: Gradle 8.13, Android SDK 35 (Android 15)
  - Web: Metro Web Bundler + Expo Static Web Export
  - Cloudflare: Wrangler CLI
