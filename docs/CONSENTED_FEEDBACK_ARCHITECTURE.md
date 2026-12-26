# Consent-Based Local Flight Recorder & Feedback Architecture

LevelScope is privacy-first and **zero-telemetry by default**: no analytics scripts, no tracking cookies, no remote database, and **no automatic uploads**. This document describes how diagnostic interactions are captured locally right from boot, what is strictly redacted, how screenshots are attached safely, and how to connect an optional central Cloudflare collector later when a user explicitly consents to share.

---

## 1. Design Principles

1. **Local-first from boot**: `FlightRecorderProvider` mounts above `<LaunchDisclaimer>` in `artifacts/levelscope/app/_layout.tsx` so lifecycle, navigation, API metadata, and errors are recorded locally right from launch—without making any network request.
2. **Bounded storage footprint**: The ring buffer in `artifacts/levelscope/lib/flight-recorder.ts` caps storage at **250 events** and **128 KB serialized** (`AsyncStorage` / `localStorage`), safely inside Android's default 6 MB SQLite limit.
3. **Allowlist & redaction by default**: Sensitive financial fields, free-form user inputs, CSV payloads, Bearer tokens, and inline email addresses are stripped *before* entering the buffer.
4. **Explicit per-submission consent**: Every export, GitHub Issue, email, or future central upload requires an **unchecked-by-default** consent switch, and users can inspect the exact JSON payload before sharing.

---

## 2. Data Flow

```mermaid
flowchart TD
  Boot["App Boot (_layout.tsx)"] --> FR["FlightRecorder (In-Memory Ring Buffer)"]
  Nav["Route Transitions (usePathname)"] --> FR
  Click["Web Clicks (role / testID / aria-label only)"] --> FR
  Fetch["/api/* Fetch Metadata (status, ms, cache header)"] --> FR
  Err["Errors, Promise Rejections, console.warn/error"] --> FR
  FR --> Redact["Redaction & Bounds (max 250 events / 128 KB)"]
  Redact --> Local["Device Storage (AsyncStorage / localStorage)"]
  Local --> UI["/feedback Screen (Footer Link on Every Page)"]
  Shot["Web getDisplayMedia / Image File Picker (<= 2 MB)"] --> UI
  UI --> Preview["Exact JSON Payload Preview + Unchecked Consent Toggle"]
  Preview -->|"Download / Share"| File["JSON Bundle (Zero Backend)"]
  Preview -->|"Pre-filled Link"| GH["GitHub Issue / Email"]
  Preview -->|"Optional EXPO_PUBLIC_FEEDBACK_URL"| CF["Future Cloudflare /api/feedback (R2 + D1)"]
```

---

## 3. What Is Captured vs. Never Captured

| Captured locally (redacted) | Never captured |
|---|---|
| App boot, version, build number, deploy timestamp | Portfolio holdings, shares, quantities, cost bases |
| Route/screen path transitions (`/`, `/order-book`, etc.) | Order Book rows, notes, or tax calculations |
| Click target metadata (`testID`, `aria-label`, `role`) | Form `<input>` / `<textarea>` values or typed text |
| `/api/*` normalized path (`/api/stocks/:symbol/analysis`), HTTP status, duration ms, `X-Cache-Status` | API request/response bodies or full query strings |
| `console.warn` / `console.error`, uncaught JS errors, unhandled promise rejections | Authentication headers, `Bearer` tokens, or inline email addresses |
| Optional user-captured/attached screenshot (only on `/feedback` action) | Automatic background screenshots or screen recording |

---

## 4. Screenshot Capture Strategy

- **Desktop / modern Web (`Platform.OS === 'web'`)**: Uses the browser's built-in `navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })` API with zero extra npm dependencies. It draws a single frame to `<canvas>` (max width `1440px`, JPEG quality `0.82`, capped at `2 MB`) and immediately stops all media tracks so no indicator stays active.
- **Android Chrome / WebViews / fallback**: Uses `expo-document-picker` (`image/png`, `image/jpeg`, `image/webp`, capped at `2 MB`).
- **Native Android APK/AAB**: Uses `expo-document-picker` with no camera or broad media storage permissions required.

---

## 5. Footer Coverage

Every screen renders the unified `<Disclaimer />` footer (`artifacts/levelscope/components/ui.tsx`), including:
- `app/(tabs)/index.tsx` (Analyze)
- `app/(tabs)/watchlist.tsx` (Watchlist)
- `app/(tabs)/portfolio.tsx` (Portfolio)
- `app/(tabs)/order-book.tsx` (Order Book)
- `app/(tabs)/learn.tsx` (Learn)
- `app/about-data.tsx` (About This Data)
- `app/feedback.tsx` (Feedback & Diagnostics)
- `app/+not-found.tsx` (404)

Each footer shows in small monospace font: `LevelScope v{version} · Build #{buildNumber} · Deployed {UTC timestamp}` and a direct **`Feedback & logs`** link to `/feedback` (also accessible from `HeaderMenuBar` → **Menu** → **Feedback & Diagnostics**).

---

## 6. Server-Side Auto-Analysis, Classification & GitHub `+1` Deduplication

LevelScope implements this in [`lib/stock-core/src/feedback-classifier.ts`](../lib/stock-core/src/feedback-classifier.ts) and [`functions/api/feedback.ts`](../functions/api/feedback.ts):

1. **Device-to-cloud correlation**: Every `/api/*` request made from the client attaches an ephemeral, random **`X-Trace-Id`** (not a persistent user ID) and captures HTTP status, latency, `X-Cache-Status`, **`cf-ray`**, and `navigator.onLine`, plus `online`/`offline` and `visibilitychange` lifecycle events.
2. **Defense-in-depth server-side scrubber** (never trusts client redaction):
   - Hard consent gate (`consent.explicitUserConsent === true`) and `256 KB` cap (screenshots never leave the device for GitHub Issues).
   - Strips Bearer tokens, GitHub/AWS/Google/API keys, emails, phone numbers, IPv4 addresses, URL query strings, base64 image blobs, HTML angle brackets, and defuses `@mentions` / `#issue` auto-links.
   - Redacts sensitive financial keys (`shares`, `averageCost`, `costBasis`, `portfolio`, `holdings`, `csv`, `notes`, `userAgent`, `origin`, `ip`).
3. **Deterministic classification & fingerprinting**:
   - Taxonomies: `api-rate-limit`, `api-timeout`, `api-5xx`, `api-4xx`, `network-offline`, `storage-quota`, `js-runtime-error`, `unhandled-rejection`, `data-quality`, `ui-interaction`, `user-feedback`.
   - Estimates severity (`P0`–`P3`) and computes a 16-hex **SHA-256 fingerprint** from `(category, normalizedRoute, normalizedEndpoint, normalizedTopError, majorVersion)`.
   - Produces an AI-agent-ready & human-ready Markdown body with `<!-- levelscope-fingerprint: <hash> -->`, `cf-ray` / `traceId` values, last 8 API calls, last 10 breadcrumbs, and suggested repository file paths.
4. **GitHub Issue catalog & `+1` deduplication**:
   - Without `GITHUB_FEEDBACK_TOKEN`: runs in **`analyzed_only`** mode — returns the classification, fingerprint, and redacted summary with zero storage.
   - With `GITHUB_FEEDBACK_TOKEN` (fine-grained PAT scoped strictly to **`Issues: Read & Write`** on `sethusrinivasan/levelscope` only, stored as a Cloudflare Pages secret): searches open issues for `levelscope-fingerprint: <hash>`.
     - **Existing match**: adds a **`+1` reaction** and compact redacted occurrence comment (build, platform bucket, route, `cf-ray`/`traceId`).
     - **New issue**: opens one deduplicated issue with `auto-triage`, `severity:*`, and `area:*` labels.
5. **Security & CISO Checklist**:
   - Do **not** store client IP addresses or raw screenshots on public GitHub Issues (use a separate private **Cloudflare R2** bucket with 30–90 day TTL only if screenshot retention is ever needed).
   - Enable Cloudflare WAF rate limiting on `POST /api/feedback` (e.g., 5 requests/hour/IP) before enabling `GITHUB_FEEDBACK_TOKEN` publicly.
   - Rotate `GITHUB_FEEDBACK_TOKEN` periodically and keep `EXPO_PUBLIC_FEEDBACK_URL` unset if running fully offline/air-gapped builds.
