-- Optional Cloudflare D1 schema for opt-in Google-authenticated user profiles.
-- Privacy design: keyed strictly by Google's opaque `sub` identifier (no email, name, or tokens stored).

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY,
  watchlist_json TEXT NOT NULL DEFAULT '[]',
  preferences_json TEXT NOT NULL DEFAULT '{"showPosition":false,"debugMode":false}',
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_updated_at ON user_profiles (updated_at);
