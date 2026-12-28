import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handler, type LambdaHttpEventV2, type ProfileRow, type ProfileStore } from "./lambda";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(REPO_ROOT, "artifacts/levelscope/dist");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

// Mirrors template.yaml SecurityHeadersPolicy
const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; img-src 'self' data: blob: https:; font-src 'self' data:; frame-src https://accounts.google.com; connect-src 'self' https://levelscope.pages.dev https://query1.finance.yahoo.com https://query2.finance.yahoo.com https://accounts.google.com; frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
};

/** Pure Node in-memory DynamoDB emulator for the user_profiles table (zero LocalStack / zero Docker). */
export function createLocalDynamoProfileStore(initial?: Record<string, ProfileRow>): ProfileStore {
  const rows = new Map<string, ProfileRow>(Object.entries(initial ?? {}));
  return {
    async get(userId: string) {
      return rows.get(userId) ?? null;
    },
    async put(userId: string, row: ProfileRow) {
      rows.set(userId, row);
    },
    async delete(userId: string) {
      rows.delete(userId);
    },
  };
}

function getArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(name);
  if (idx >= 0 && process.argv[idx + 1]) return process.argv[idx + 1]!;
  return fallback;
}

async function resolveStaticFile(pathname: string): Promise<string | null> {
  let clean: string;
  try {
    clean = path.posix.normalize(decodeURIComponent(pathname)).replace(/^\/+/, "");
  } catch {
    return null;
  }
  const candidate = path.resolve(DIST_DIR, clean);
  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    return null;
  }

  // Mirrors template.yaml UrlRewriteFunction (CloudFront Function)
  const candidates =
    clean === ""
      ? [path.join(DIST_DIR, "index.html")]
      : [candidate, `${candidate}.html`, path.join(candidate, "index.html")];

  for (const file of candidates) {
    try {
      const stat = await fs.stat(file);
      if (stat.isFile()) return file;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function readBody(req: http.IncomingMessage): Promise<string | null> {
  const method = (req.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return chunks.length > 0 ? Buffer.concat(chunks).toString("utf8") : null;
}

export function createAwsEmulatorServer(options?: {
  profileStore?: ProfileStore;
  environment?: string;
}) {
  const store = options?.profileStore ?? createLocalDynamoProfileStore();
  const environment = options?.environment ?? process.env.ENVIRONMENT ?? "dev";

  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const method = (req.method || "GET").toUpperCase();

    if (reqUrl.pathname.startsWith("/api/")) {
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        headers[k] = Array.isArray(v) ? v.join(", ") : v;
      }
      const event: LambdaHttpEventV2 = {
        rawPath: reqUrl.pathname,
        rawQueryString: reqUrl.search ? reqUrl.search.slice(1) : "",
        headers,
        body: await readBody(req),
        requestContext: { http: { method } },
      };
      const result = await handler(event, {
        profileStore: store,
        env: {
          GITHUB_FEEDBACK_REPO: process.env.GITHUB_FEEDBACK_REPO,
          GITHUB_FEEDBACK_TOKEN: process.env.GITHUB_FEEDBACK_TOKEN,
          GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
        },
      });
      res.writeHead(result.statusCode, {
        ...result.headers,
        "X-AWS-Emulator": `http-api-v2+lambda-arm64+dynamodb (${environment})`,
      });
      res.end(method === "HEAD" ? "" : result.body);
      return;
    }

    const staticFile = await resolveStaticFile(reqUrl.pathname);
    if (!staticFile) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
      res.end("Not found");
      return;
    }
    const ext = path.extname(staticFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    let data = await fs.readFile(staticFile);
    if (ext === ".html") {
      const html = data.toString("utf8");
      const meta = `<meta name="levelscope-runtime" content="Local AWS Emulator" />`;
      const injected = html.includes("</head>")
        ? html.replace("</head>", `${meta}</head>`)
        : `${meta}${html}`;
      data = Buffer.from(injected, "utf8");
    }
    res.writeHead(200, {
      "Content-Type": contentType,
      ...SECURITY_HEADERS,
      "X-AWS-Emulator": `s3+cloudfront-oac-priceclass100 (${environment})`,
    });
    res.end(method === "HEAD" ? undefined : data);
  });
}

// Run directly when invoked via CLI: pnpm run aws:emulator
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(getArg("--port", process.env.PORT || "8789"));
  const host = getArg("--host", process.env.HOST || "127.0.0.1");
  const environment = getArg("--env", process.env.ENVIRONMENT || "dev");

  const server = createAwsEmulatorServer({ environment });
  server.listen(port, host, () => {
    console.log(`LevelScope AWS Emulator (zero LocalStack / zero Docker) listening on http://${host}:${port}`);
    console.log(`  Stack   : S3 + CloudFront (PriceClass_100) + HTTP API v2 + Lambda (arm64, nodejs22.x) + DynamoDB (PAY_PER_REQUEST)`);
    console.log(`  Tags    : Project=LevelScope, Application=levelscope, Environment=${environment}, ManagedBy=SAM-CloudFormation, Owner=sethusrinivasan, CostCenter=levelscope-app`);
  });
}
