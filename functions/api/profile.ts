import {
  validateProfilePayload,
  verifyGoogleIdToken,
  type SyncedProfileData,
} from "../../lib/stock-core/src/google-auth";

interface D1PreparedStatement {
  bind: (...values: unknown[]) => D1PreparedStatement;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  run: () => Promise<unknown>;
}

interface D1DatabaseBinding {
  prepare: (sql: string) => D1PreparedStatement;
}

interface ProfileEnv {
  GOOGLE_CLIENT_ID?: string;
  USER_PROFILES_DB?: D1DatabaseBinding;
}

interface PagesContext {
  request: Request;
  env?: ProfileEnv;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Trace-Id",
};

const MAX_PROFILE_BYTES = 32 * 1024;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      ...CORS_HEADERS,
    },
  });
}

export const onRequestOptions = async () =>
  new Response(null, { status: 204, headers: CORS_HEADERS });

async function authenticate(
  context: PagesContext,
): Promise<{ userId: string; db: D1DatabaseBinding } | Response> {
  const clientId = context.env?.GOOGLE_CLIENT_ID?.trim();
  const db = context.env?.USER_PROFILES_DB;
  if (!clientId || !db) {
    return json(
      {
        error:
          "Optional Google profile sync is not enabled on this deployment. LevelScope continues to work fully offline using local device storage.",
      },
      503,
    );
  }

  const authHeader = context.request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) {
    return json({ error: "Missing Authorization Bearer Google ID token." }, 401);
  }

  try {
    const identity = await verifyGoogleIdToken(match[1]!, clientId);
    return { userId: identity.sub, db };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid Google ID token.";
    return json({ error: message }, 401);
  }
}

export const onRequestGet = async (context: PagesContext) => {
  const auth = await authenticate(context);
  if (auth instanceof Response) return auth;

  const row = await auth.db
    .prepare(
      "SELECT watchlist_json, preferences_json, updated_at FROM user_profiles WHERE user_id = ?",
    )
    .bind(auth.userId)
    .first<{
      watchlist_json: string;
      preferences_json: string;
      updated_at: string;
    }>();

  if (!row) {
    return json(
      {
        exists: false,
        profile: {
          watchlist: [],
          preferences: { showPosition: false, debugMode: false },
          updatedAt: null,
        },
      },
      200,
    );
  }

  const profile: SyncedProfileData = {
    watchlist: JSON.parse(row.watchlist_json) as string[],
    preferences: JSON.parse(row.preferences_json) as SyncedProfileData["preferences"],
    updatedAt: row.updated_at,
  };
  return json({ exists: true, profile }, 200);
};

export const onRequestPut = async (context: PagesContext) => {
  const auth = await authenticate(context);
  if (auth instanceof Response) return auth;

  const contentLength = Number(context.request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_PROFILE_BYTES) {
    return json({ error: "Profile payload exceeds 32 KB limit." }, 413);
  }

  let validated: SyncedProfileData;
  try {
    const raw = await context.request.text();
    if (!raw || raw.length > MAX_PROFILE_BYTES) {
      return json({ error: "Profile payload is empty or exceeds 32 KB limit." }, 400);
    }
    validated = validateProfilePayload(JSON.parse(raw));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid profile payload.";
    return json({ error: message }, 400);
  }

  await auth.db
    .prepare(
      `INSERT INTO user_profiles (user_id, watchlist_json, preferences_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         watchlist_json = excluded.watchlist_json,
         preferences_json = excluded.preferences_json,
         updated_at = excluded.updated_at`,
    )
    .bind(
      auth.userId,
      JSON.stringify(validated.watchlist),
      JSON.stringify(validated.preferences),
      validated.updatedAt,
    )
    .run();

  return json({ saved: true, profile: validated }, 200);
};

export const onRequestDelete = async (context: PagesContext) => {
  const auth = await authenticate(context);
  if (auth instanceof Response) return auth;

  await auth.db
    .prepare("DELETE FROM user_profiles WHERE user_id = ?")
    .bind(auth.userId)
    .run();

  return json({ deleted: true }, 200);
};
