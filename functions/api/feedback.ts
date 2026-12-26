import {
  analyzeAndClassifyFeedback,
  type IncomingFeedbackBundle,
} from "../../lib/stock-core/src/feedback-classifier";

interface FeedbackEnv {
  GITHUB_FEEDBACK_TOKEN?: string;
  GITHUB_FEEDBACK_REPO?: string;
}

interface PagesContext {
  request: Request;
  env?: FeedbackEnv;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Trace-Id",
};

const MAX_BODY_BYTES = 256 * 1024;

export const onRequestOptions = async () =>
  new Response(null, { status: 204, headers: CORS_HEADERS });

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      ...CORS_HEADERS,
    },
  });
}

async function catalogOnGitHub(
  classification: Awaited<ReturnType<typeof analyzeAndClassifyFeedback>>,
  buildLabel: string,
  platform: string,
  token: string,
  repo: string,
): Promise<{ action: "created" | "deduplicated"; issueNumber: number; issueUrl: string }> {
  const ghHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "LevelScope-Feedback-Bot/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };

  // Search open issues for exact hidden fingerprint marker to deduplicate & +1
  const query = encodeURIComponent(
    `repo:${repo} is:issue is:open "levelscope-fingerprint: ${classification.fingerprint}"`,
  );
  const searchRes = await fetch(`https://api.github.com/search/issues?q=${query}&per_page=1`, {
    headers: ghHeaders,
    signal: AbortSignal.timeout(8000),
  });

  if (searchRes.ok) {
    const searchJson = (await searchRes.json()) as {
      items?: Array<{ number: number; html_url: string }>;
    };
    const existing = searchJson.items?.[0];
    if (existing) {
      // Add a +1 reaction and compact redacted occurrence comment (no PII)
      await fetch(
        `https://api.github.com/repos/${repo}/issues/${existing.number}/reactions`,
        {
          method: "POST",
          headers: ghHeaders,
          body: JSON.stringify({ content: "+1" }),
          signal: AbortSignal.timeout(6000),
        },
      ).catch(() => {});

      const commentBody = [
        `**+1 occurrence** (redacted, user-consented)`,
        `- Timestamp: \`${new Date().toISOString()}\``,
        `- Build: \`${buildLabel}\``,
        `- Platform: \`${platform}\``,
        `- Route: \`${classification.route}\``,
        classification.cfRays.length
          ? `- Cloudflare Ray IDs: ${classification.cfRays.map((r) => `\`${r}\``).join(", ")}`
          : null,
        classification.traceIds.length
          ? `- Trace IDs: ${classification.traceIds.map((t) => `\`${t}\``).join(", ")}`
          : null,
      ]
        .filter(Boolean)
        .join("\n");

      await fetch(
        `https://api.github.com/repos/${repo}/issues/${existing.number}/comments`,
        {
          method: "POST",
          headers: ghHeaders,
          body: JSON.stringify({ body: commentBody }),
          signal: AbortSignal.timeout(8000),
        },
      );

      return {
        action: "deduplicated",
        issueNumber: existing.number,
        issueUrl: existing.html_url,
      };
    }
  }

  // Create a new deduplicated issue when no matching open fingerprint exists
  const createRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: ghHeaders,
    body: JSON.stringify({
      title: classification.title,
      body: classification.issueBody,
      labels: classification.labels,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!createRes.ok) {
    throw new Error(`GitHub issue creation failed (HTTP ${createRes.status}).`);
  }
  const created = (await createRes.json()) as { number: number; html_url: string };
  return {
    action: "created",
    issueNumber: created.number,
    issueUrl: created.html_url,
  };
}

export const onRequestPost = async (context: PagesContext) => {
  const contentLength = Number(context.request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse(
      { error: "Feedback payload exceeds 256 KB limit. Screenshots are not posted to GitHub; export them locally instead." },
      413,
    );
  }

  let bundle: IncomingFeedbackBundle;
  try {
    const raw = await context.request.text();
    if (!raw || raw.length > MAX_BODY_BYTES) {
      return jsonResponse({ error: "Feedback payload is empty or exceeds 256 KB limit." }, 400);
    }
    bundle = JSON.parse(raw) as IncomingFeedbackBundle;
  } catch {
    return jsonResponse({ error: "Invalid JSON feedback payload." }, 400);
  }

  if (bundle?.schemaVersion !== 1) {
    return jsonResponse({ error: "Unsupported feedback schema version." }, 400);
  }
  if (bundle?.consent?.explicitUserConsent !== true) {
    return jsonResponse(
      { error: "Explicit user consent (consent.explicitUserConsent === true) is required." },
      400,
    );
  }

  // Never forward screenshot bytes to GitHub or external trackers.
  const classification = await analyzeAndClassifyFeedback(bundle);
  const buildLabel = `v${bundle.app?.version ?? "1.0.0"} #${bundle.app?.buildNumber ?? "?"}`;
  const platform = typeof bundle.environment?.platform === "string"
    ? bundle.environment.platform.slice(0, 24)
    : "unknown";

  const token = context.env?.GITHUB_FEEDBACK_TOKEN;
  const repo = context.env?.GITHUB_FEEDBACK_REPO || "sethusrinivasan/levelscope";

  if (!token) {
    return jsonResponse(
      {
        mode: "analyzed_only",
        id: classification.fingerprint,
        classification,
        message:
          "Analyzed and redacted on server. GitHub auto-cataloging is disabled until GITHUB_FEEDBACK_TOKEN is configured in Cloudflare Pages.",
      },
      200,
    );
  }

  try {
    const gh = await catalogOnGitHub(classification, buildLabel, platform, token, repo);
    return jsonResponse(
      {
        mode: gh.action,
        id: classification.fingerprint,
        issueNumber: gh.issueNumber,
        issueUrl: gh.issueUrl,
        classification,
      },
      gh.action === "created" ? 201 : 200,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not catalog feedback on GitHub.";
    return jsonResponse(
      {
        mode: "analyzed_only",
        id: classification.fingerprint,
        classification,
        error: message,
      },
      502,
    );
  }
};
