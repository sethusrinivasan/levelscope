import {
  onRequestGet as healthGet,
  onRequestHead as healthHead,
  onRequestOptions as healthOptions,
} from "../functions/api/healthz";
import {
  onRequestGet as analysisGet,
  onRequestHead as analysisHead,
  onRequestOptions as analysisOptions,
} from "../functions/api/stocks/[symbol]/analysis";
import {
  onRequestPost as refreshPost,
  onRequestOptions as refreshOptions,
} from "../functions/api/stocks/[symbol]/refresh";
import {
  onRequestGet as eventsGet,
  onRequestHead as eventsHead,
  onRequestOptions as eventsOptions,
} from "../functions/api/stocks/[symbol]/events";
import {
  onRequestPost as feedbackPost,
  onRequestOptions as feedbackOptions,
} from "../functions/api/feedback";
import {
  onRequestGet as profileGet,
  onRequestPut as profilePut,
  onRequestDelete as profileDelete,
  onRequestOptions as profileOptions,
} from "../functions/api/profile";

export interface LambdaHttpEventV2 {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    http?: {
      method?: string;
    };
  };
}

export interface LambdaHttpResultV2 {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface ProfileRow {
  watchlist_json: string;
  preferences_json: string;
  updated_at: string;
}

export interface ProfileStore {
  get(userId: string): Promise<ProfileRow | null>;
  put(userId: string, row: ProfileRow): Promise<void>;
  delete(userId: string): Promise<void>;
}

/**
 * Wrap a DynamoDB / local-emulator ProfileStore with the minimal D1-like interface
 * expected by functions/api/profile.ts so both Cloudflare and AWS share 100% of logic.
 */
function toD1Adapter(store: ProfileStore) {
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...values: unknown[]) {
          args = values;
          return stmt;
        },
        async first<T = Record<string, unknown>>(): Promise<T | null> {
          if (sql.includes("SELECT")) {
            const row = await store.get(String(args[0] ?? ""));
            return (row as unknown as T) ?? null;
          }
          return null;
        },
        async run(): Promise<{ success: boolean }> {
          if (sql.includes("INSERT INTO user_profiles")) {
            await store.put(String(args[0] ?? ""), {
              watchlist_json: String(args[1] ?? "[]"),
              preferences_json: String(args[2] ?? "{}"),
              updated_at: String(args[3] ?? new Date().toISOString()),
            });
          } else if (sql.includes("DELETE FROM user_profiles")) {
            await store.delete(String(args[0] ?? ""));
          }
          return { success: true };
        },
      };
      return stmt;
    },
  };
}

export interface LambdaHandlerOptions {
  profileStore?: ProfileStore;
  env?: {
    GITHUB_FEEDBACK_TOKEN?: string;
    GITHUB_FEEDBACK_REPO?: string;
    GOOGLE_CLIENT_ID?: string;
  };
}

/**
 * Pure AWS Lambda HTTP API v2 adapter wrapping LevelScope's Web Standard handlers.
 * Runs directly on real AWS Lambda (arm64 Node.js 22) or locally via aws/emulator.ts — zero LocalStack or Docker.
 */
export async function handler(
  event: LambdaHttpEventV2,
  options?: LambdaHandlerOptions,
): Promise<LambdaHttpResultV2> {
  const method = (event.requestContext?.http?.method || "GET").toUpperCase();
  const pathname = event.rawPath || "/";
  const query = event.rawQueryString ? `?${event.rawQueryString}` : "";
  const url = `https://lambda.levelscope.local${pathname}${query}`;

  const headers = new Headers();
  for (const [k, v] of Object.entries(event.headers || {})) {
    if (typeof v === "string") headers.set(k, v);
  }

  const rawBody =
    method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && event.body
      ? event.isBase64Encoded
        ? Buffer.from(event.body, "base64")
        : event.body
      : undefined;

  const request = new Request(url, { method, headers, body: rawBody });
  const env = {
    GITHUB_FEEDBACK_TOKEN: options?.env?.GITHUB_FEEDBACK_TOKEN ?? process.env.GITHUB_FEEDBACK_TOKEN,
    GITHUB_FEEDBACK_REPO: options?.env?.GITHUB_FEEDBACK_REPO ?? process.env.GITHUB_FEEDBACK_REPO,
    GOOGLE_CLIENT_ID: options?.env?.GOOGLE_CLIENT_ID ?? process.env.GOOGLE_CLIENT_ID,
    USER_PROFILES_DB: options?.profileStore ? toD1Adapter(options.profileStore) : undefined,
  };

  let res: Response;
  if (pathname === "/api/healthz") {
    res =
      method === "OPTIONS"
        ? await healthOptions()
        : method === "HEAD"
          ? await healthHead()
          : method === "GET"
            ? await healthGet()
            : new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405 });
  } else if (pathname === "/api/feedback") {
    res =
      method === "OPTIONS"
        ? await feedbackOptions()
        : method === "POST"
          ? await feedbackPost({ request, env })
          : new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405 });
  } else if (pathname === "/api/profile") {
    res =
      method === "OPTIONS"
        ? await profileOptions()
        : method === "GET"
          ? await profileGet({ request, env })
          : method === "PUT"
            ? await profilePut({ request, env })
            : method === "DELETE"
              ? await profileDelete({ request, env })
              : new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405 });
  } else {
    const match = /^\/api\/stocks\/([^/]+)\/(analysis|refresh|events)$/.exec(pathname);
    if (!match) {
      res = new Response(JSON.stringify({ error: "Not found." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    } else {
      const symbol = decodeURIComponent(match[1]!);
      const action = match[2]!;
      const ctx = { params: { symbol }, request };
      if (action === "analysis") {
        res =
          method === "OPTIONS"
            ? await analysisOptions()
            : method === "HEAD"
              ? await analysisHead(ctx)
              : method === "GET"
                ? await analysisGet(ctx)
                : new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405 });
      } else if (action === "refresh") {
        res =
          method === "OPTIONS"
            ? await refreshOptions()
            : method === "POST"
              ? await refreshPost(ctx)
              : new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405 });
      } else {
        res =
          method === "OPTIONS"
            ? await eventsOptions()
            : method === "HEAD"
              ? await eventsHead(ctx)
              : method === "GET"
                ? await eventsGet(ctx)
                : new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405 });
      }
    }
  }

  const outHeaders: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    outHeaders[key] = value;
  });

  return {
    statusCode: res.status,
    headers: outHeaders,
    body: method === "HEAD" ? "" : await res.text(),
  };
}
