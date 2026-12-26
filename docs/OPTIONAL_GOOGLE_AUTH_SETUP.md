# Optional Google Sign-In & Cloudflare D1 Profile Sync

LevelScope remains **100% usable without signing in**—all portfolios, watchlists, order books, and preferences live locally on the device by default.

This repository also includes **opt-in, zero-dependency Google ID Token verification and Cloudflare D1 profile sync** so users who choose to sign in can securely save and restore their **saved stock tickers (`watchlist`)** and **UI preferences (`showPosition`, `debugMode`)** across devices.

---

## Security & Privacy Design

- **Minimal PII**: D1 stores **only** Google's opaque `sub` identifier as `user_id`—no email addresses, display names, avatars, or raw tokens are persisted.
- **Holdings stay local**: Portfolio share counts, cost bases, tax lots, and Order Book entries are intentionally **not** synced to the cloud.
- **Strict cryptographic verification**: `lib/stock-core/src/google-auth.ts` verifies Google's RS256 ID token against Google's public JWKS (`https://www.googleapis.com/oauth2/v3/certs`) using Web Crypto (`iss`, `aud`, `exp`, `nbf`, `email_verified`, RS256 signature).
- **Row-level isolation**: Every `GET`, `PUT`, and `DELETE /api/profile` query binds `WHERE user_id = ?` strictly to the verified `sub` claim—users can never read, overwrite, or delete another user's profile.
- **No edge caching**: All `/api/profile` responses send `Cache-Control: private, no-store`.
- **Right to erasure**: `DELETE /api/profile` permanently deletes the user's synced row.
- **Fail-closed default**: When `GOOGLE_CLIENT_ID` or `USER_PROFILES_DB` is unset, `/api/profile` returns `503` cleanly and local-only mode continues unaffected.

---

## Setup Steps (Cloudflare D1 + Google OAuth)

### 1. Create a Cloudflare D1 Database & Apply Schema

```bash
pnpm exec wrangler d1 create levelscope-profiles
pnpm exec wrangler d1 execute levelscope-profiles --file=./migrations/0001_user_profiles.sql --remote
```

Copy the returned `database_id` and uncomment the `[[d1_databases]]` block in `wrangler.toml`:

```toml
[[d1_databases]]
binding = "USER_PROFILES_DB"
database_name = "levelscope-profiles"
database_id = "<YOUR_D1_DATABASE_ID>"
```

### 2. Create a Google OAuth 2.0 Client ID

1. Open [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create an **OAuth 2.0 Client ID** (type: **Web application**).
3. Add authorized JavaScript origins:
   - `https://levelscope.pages.dev`
   - `https://sethusrinivasan.github.io`
   - `http://localhost:8081` (local dev)
4. Copy the **Client ID** (`*.apps.googleusercontent.com`).

### 3. Configure Secrets & Build Variable

- In Cloudflare Pages → **Settings → Environment variables**:
  - `GOOGLE_CLIENT_ID` = `<your-client-id>.apps.googleusercontent.com`
- In build environments (when enabling the Sign in with Google button in the client UI):
  - `EXPO_PUBLIC_GOOGLE_CLIENT_ID` = `<your-client-id>.apps.googleusercontent.com`

*(Note: Keep `GOOGLE_CLIENT_ID` and `USER_PROFILES_DB` bound only when you are ready to turn on cloud sync; otherwise local-only mode remains active.)*

---

## API Contract

| Method | Endpoint | Auth | Behavior |
|---|---|---|---|
| `GET` | `/api/profile` | `Authorization: Bearer <Google ID token>` | Returns `{ exists, profile: { watchlist, preferences, updatedAt } }` |
| `PUT` | `/api/profile` | `Authorization: Bearer <Google ID token>` | Validates (`<= 100` valid tickers, `<= 32 KB`) and upserts caller's row |
| `DELETE` | `/api/profile` | `Authorization: Bearer <Google ID token>` | Permanently deletes caller's synced profile |
