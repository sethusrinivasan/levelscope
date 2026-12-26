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

/**
 * Pure AWS Lambda HTTP API v2 adapter wrapping LevelScope's Web Standard handlers.
 * Runs directly on real AWS Lambda or plain Node 22 tests — no LocalStack or Docker required.
 */
export async function handler(event: LambdaHttpEventV2): Promise<LambdaHttpResultV2> {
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
    GITHUB_FEEDBACK_TOKEN: process.env.GITHUB_FEEDBACK_TOKEN,
    GITHUB_FEEDBACK_REPO: process.env.GITHUB_FEEDBACK_REPO,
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
