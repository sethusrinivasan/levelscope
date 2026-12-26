import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DIST_DIR = path.join(REPO_ROOT, 'artifacts', 'levelscope', 'dist');
const FUNCTIONS_DIR = path.join(REPO_ROOT, 'functions', 'api');

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

type PagesContext = {
  params: Record<string, string>;
  request: Request;
  waitUntil: (promise: Promise<unknown>) => void;
};

type PagesHandler = (context: PagesContext) => Promise<Response> | Response;

interface ApiModule {
  onRequestGet?: PagesHandler;
  onRequestHead?: PagesHandler;
  onRequestPost?: PagesHandler;
  onRequestOptions?: PagesHandler;
}

function parseArgs(argv: string[]): { host: string; port: number } {
  let host = process.env.HOST || '127.0.0.1';
  let port = Number(process.env.PORT || '8788');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--host' && argv[i + 1]) {
      host = argv[i + 1];
      i += 1;
    } else if (arg === '--port' && argv[i + 1]) {
      port = Number(argv[i + 1]);
      i += 1;
    }
  }

  return { host, port };
}

const moduleCache = new Map<string, ApiModule>();

async function loadApiModule(relativeFile: string): Promise<ApiModule> {
  const cached = moduleCache.get(relativeFile);
  if (cached) return cached;

  const fullPath = path.join(FUNCTIONS_DIR, relativeFile);
  const mod = (await import(pathToFileURL(fullPath).href)) as ApiModule;
  moduleCache.set(relativeFile, mod);
  return mod;
}

function matchApiRoute(pathname: string): { file: string; params: Record<string, string> } | null {
  if (pathname === '/api/healthz') {
    return { file: 'healthz.ts', params: {} };
  }

  if (pathname === '/api/feedback') {
    return { file: 'feedback.ts', params: {} };
  }

  const stockMatch = /^\/api\/stocks\/([^/]+)\/(analysis|refresh|events)$/.exec(pathname);
  if (stockMatch) {
    return {
      file: path.join('stocks', '[symbol]', `${stockMatch[2]}.ts`),
      params: { symbol: decodeURIComponent(stockMatch[1]) },
    };
  }

  return null;
}

async function readRequestBody(req: http.IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return undefined;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function handleApiRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  requestUrl: URL,
  route: { file: string; params: Record<string, string> },
): Promise<void> {
  const mod = await loadApiModule(route.file);
  const method = (req.method || 'GET').toUpperCase();
  const handler =
    method === 'OPTIONS'
      ? mod.onRequestOptions
      : method === 'POST'
        ? mod.onRequestPost
        : method === 'HEAD'
          ? (mod.onRequestHead ?? mod.onRequestGet)
          : method === 'GET'
            ? mod.onRequestGet
            : undefined;

  if (!handler) {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Method ${method} not allowed.` }));
    return;
  }

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const v of value) headers.append(key, v);
    } else if (typeof value === 'string') {
      headers.set(key, value);
    }
  }

  const body = await readRequestBody(req);
  const webRequest = new Request(requestUrl.toString(), {
    method,
    headers,
    body: body ? new Uint8Array(body) : undefined,
  });

  const webResponse = await handler({
    params: route.params,
    request: webRequest,
    waitUntil: (promise) => {
      void promise.catch(() => {});
    },
  });

  const responseHeaders: Record<string, string> = {};
  webResponse.headers.forEach((value, key) => {
    responseHeaders[key] = value;
  });

  res.writeHead(webResponse.status, responseHeaders);
  if (method === 'HEAD') {
    res.end();
    return;
  }

  const arrayBuffer = await webResponse.arrayBuffer();
  res.end(Buffer.from(arrayBuffer));
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

async function resolveStaticFile(pathname: string): Promise<{ filePath: string; status: number } | null> {
  const normalized = path.posix.normalize(decodeURIComponent(pathname)).replace(/^\/+/, '');
  const candidate = path.resolve(DIST_DIR, normalized);
  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    return null;
  }

  const candidates =
    normalized === ''
      ? [path.join(DIST_DIR, 'index.html')]
      : [candidate, `${candidate}.html`, path.join(candidate, 'index.html')];

  for (const filePath of candidates) {
    if (await fileExists(filePath)) {
      return { filePath, status: 200 };
    }
  }

  const notFoundPath = path.join(DIST_DIR, '+not-found.html');
  if (await fileExists(notFoundPath)) {
    return { filePath: notFoundPath, status: 404 };
  }

  return null;
}

async function handleStaticRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  requestUrl: URL,
): Promise<void> {
  const resolved = await resolveStaticFile(requestUrl.pathname);
  if (!resolved) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(resolved.filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const data = await fs.readFile(resolved.filePath);

  res.writeHead(resolved.status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
  });
  if ((req.method || 'GET').toUpperCase() === 'HEAD') {
    res.end();
    return;
  }
  res.end(data);
}

const { host, port } = parseArgs(process.argv.slice(2));

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`);
    const apiRoute = matchApiRoute(requestUrl.pathname);

    if (apiRoute) {
      await handleApiRequest(req, res, requestUrl, apiRoute);
      return;
    }

    await handleStaticRequest(req, res, requestUrl);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: message }));
  }
});

server.listen(port, host, () => {
  console.log(`LevelScope Node local server listening on http://${host}:${port}`);
});
