export type IssueCategory =
  | 'api-rate-limit'
  | 'api-timeout'
  | 'api-5xx'
  | 'api-4xx'
  | 'network-offline'
  | 'storage-quota'
  | 'js-runtime-error'
  | 'unhandled-rejection'
  | 'data-quality'
  | 'ui-interaction'
  | 'user-feedback';

export type IssueSeverity = 'P0' | 'P1' | 'P2' | 'P3';

export interface IncomingFlightEvent {
  seq?: number;
  ts?: string;
  kind?: string;
  name?: string;
  detail?: Record<string, unknown>;
}

export interface IncomingFeedbackBundle {
  schemaVersion?: number;
  app?: {
    name?: string;
    version?: string;
    buildNumber?: string;
    deployedAt?: string;
  };
  environment?: {
    platform?: string;
    viewport?: string;
    timezone?: string;
    currentPath?: string;
  };
  consent?: {
    explicitUserConsent?: boolean;
  };
  userFeedback?: {
    category?: string;
    message?: string;
    includeLogs?: boolean;
    includeScreenshot?: boolean;
  };
  events?: IncomingFlightEvent[];
}

export interface SanitizedFeedbackEvent {
  ts: string;
  kind: string;
  name: string;
  detail?: Record<string, string | number | boolean | null>;
}

export interface FeedbackClassification {
  category: IssueCategory;
  severity: IssueSeverity;
  fingerprint: string;
  title: string;
  summary: string;
  route: string;
  topEndpoint: string | null;
  topError: string | null;
  cfRays: string[];
  traceIds: string[];
  suggestedFiles: string[];
  labels: string[];
  redactedEventCount: number;
  issueBody: string;
}

const SENSITIVE_KEY_RE =
  /password|token|secret|cookie|authorization|apikey|api_key|credential|shares|quantity|averagecost|average_cost|costbasis|cost_basis|purchaseprice|purchase_price|holdings|portfolio|orderbook|order_book|csv|notes|email|phone|useragent|user_agent|origin|ip|dataurl|data_url|screenshot/i;

/** Defense-in-depth scrubbing of secrets, PII, IPs, query strings, and Markdown injection. */
export function scrubText(input: unknown, maxLen = 200): string {
  if (typeof input !== 'string') return '';
  let out = input
    // Secret tokens
    .replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [REDACTED]')
    .replace(/\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[GITHUB_TOKEN]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[AWS_KEY]')
    .replace(/\bAIza[0-9A-Za-z_\-]{30,}\b/g, '[GOOGLE_KEY]')
    .replace(/\bsk-[A-Za-z0-9_\-]{20,}\b/g, '[API_KEY]')
    // Emails, phone numbers, IPv4/IPv6
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL]')
    .replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, '[PHONE]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]')
    // Strip URL query strings and fragments (keep host/path minimal)
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s)]*/gi, '$1')
    // Prevent huge base64 blobs
    .replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{32,}/gi, '[IMAGE_REDACTED]')
    // Defuse GitHub @mentions, #issue auto-links, and HTML tags to prevent spam/phishing
    .replace(/@([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)/g, '@\u200b$1')
    .replace(/#(\d+)/g, '#\u200b$1')
    .replace(/[<>]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim();

  if (out.length > maxLen) out = `${out.slice(0, maxLen - 1)}…`;
  return out;
}

export function normalizeRoute(raw?: string): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '/';
  const cleaned = raw.split('?')[0]?.split('#')[0] ?? '/';
  if (/^\/(learn|portfolio|watchlist|order-book|about-data|feedback)$/.test(cleaned)) {
    return cleaned;
  }
  if (cleaned === '/' || cleaned === '') return '/';
  return '/other';
}

export function normalizeEndpointPath(raw?: string): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.split('?')[0]?.split('#')[0] ?? '';
  const match = /(?:GET|POST|PUT|DELETE|HEAD)?\s*(\/api\/[a-z0-9/_:-]+)/i.exec(cleaned);
  if (!match) return null;
  return match[1]!.replace(/\/api\/stocks\/[^/]+\//i, '/api/stocks/:symbol/');
}

function bucketViewport(raw?: string): string {
  if (typeof raw !== 'string') return 'unknown';
  const m = /^(\d{2,5})x(\d{2,5})$/.exec(raw.trim());
  if (!m) return 'unknown';
  const w = Number(m[1]);
  if (w < 480) return 'mobile (<480px)';
  if (w < 900) return 'tablet/compact (480–899px)';
  return 'desktop (>=900px)';
}

function sanitizeEvent(e: IncomingFlightEvent): SanitizedFeedbackEvent | null {
  if (!e || typeof e !== 'object') return null;
  if (typeof e.kind !== 'string' || typeof e.name !== 'string') return null;
  const ts = typeof e.ts === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(e.ts)
    ? e.ts.slice(0, 24)
    : new Date().toISOString();
  const out: SanitizedFeedbackEvent = {
    ts,
    kind: scrubText(e.kind, 32),
    name: scrubText(e.name, 80),
  };
  if (e.detail && typeof e.detail === 'object') {
    const cleanDetail: Record<string, string | number | boolean | null> = {};
    for (const [key, val] of Object.entries(e.detail)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        cleanDetail[key] = '[REDACTED]';
      } else if (typeof val === 'boolean' || val === null) {
        cleanDetail[key] = val;
      } else if (typeof val === 'number') {
        cleanDetail[key] = Number.isFinite(val) ? val : null;
      } else if (typeof val === 'string') {
        cleanDetail[key] = scrubText(val, 140);
      }
    }
    if (Object.keys(cleanDetail).length > 0) out.detail = cleanDetail;
  }
  return out;
}

function normalizeMessageForFingerprint(msg: string): string {
  return msg
    .toLowerCase()
    .replace(/\b\d+\b/g, 'N')
    .replace(/\b[0-9a-f]{8,}\b/g, 'HEX')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

const FILE_HINTS: Record<IssueCategory, string[]> = {
  'api-rate-limit': ['lib/stock-core/src/stock-service.ts', 'functions/api/stocks/[symbol]/analysis.ts'],
  'api-timeout': ['lib/stock-core/src/stock-service.ts', 'functions/api/stocks/[symbol]/refresh.ts'],
  'api-5xx': ['functions/api/stocks/[symbol]/analysis.ts', 'functions/api/stocks/[symbol]/refresh.ts', 'lib/stock-core/src/stock-service.ts'],
  'api-4xx': ['functions/api/stocks/[symbol]/analysis.ts', 'artifacts/levelscope/lib/refresh-analysis.ts'],
  'network-offline': ['artifacts/levelscope/context/RefreshContext.tsx', 'lib/api-client-react/src/custom-fetch.ts'],
  'storage-quota': ['artifacts/levelscope/context/AnalysisCache.tsx', 'artifacts/levelscope/lib/flight-recorder.ts'],
  'js-runtime-error': ['artifacts/levelscope/app/_layout.tsx', 'artifacts/levelscope/components/ErrorBoundary.tsx'],
  'unhandled-rejection': ['artifacts/levelscope/context/RefreshContext.tsx', 'artifacts/levelscope/context/OrderBookContext.tsx'],
  'data-quality': ['lib/stock-core/src/stock-analysis.ts', 'lib/stock-core/src/stock-service.ts'],
  'ui-interaction': ['artifacts/levelscope/app/(tabs)/index.tsx', 'artifacts/levelscope/components/LevelChart.tsx'],
  'user-feedback': ['artifacts/levelscope/app/feedback.tsx'],
};

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

export async function analyzeAndClassifyFeedback(
  bundle: IncomingFeedbackBundle,
): Promise<FeedbackClassification> {
  const rawEvents = Array.isArray(bundle.events) ? bundle.events.slice(-250) : [];
  const events = rawEvents
    .map(sanitizeEvent)
    .filter((e): e is SanitizedFeedbackEvent => Boolean(e));

  const route = normalizeRoute(bundle.environment?.currentPath);
  const platform = scrubText(bundle.environment?.platform ?? 'unknown', 24).toLowerCase() || 'unknown';
  const viewport = bucketViewport(bundle.environment?.viewport);
  const version = scrubText(bundle.app?.version ?? '1.0.0', 20) || '1.0.0';
  const buildNumber = scrubText(bundle.app?.buildNumber ?? 'unknown', 20) || 'unknown';
  const deployedAt = scrubText(bundle.app?.deployedAt ?? 'unknown', 32) || 'unknown';
  const fbCategory = scrubText(bundle.userFeedback?.category ?? 'other', 20).toLowerCase();
  const fbMessage = scrubText(bundle.userFeedback?.message ?? '', 300);

  const apiErrors = events.filter((e) => e.kind === 'api' && e.detail?.ok === false);
  const runtimeErrors = events.filter((e) => e.kind === 'error');
  const rejections = events.filter((e) => e.kind === 'unhandled_rejection');
  const consoleErrors = events.filter((e) => e.kind === 'console_error');

  const cfRays = Array.from(
    new Set(
      events
        .map((e) => (typeof e.detail?.cfRay === 'string' ? e.detail.cfRay : ''))
        .filter((v) => /^[A-Za-z0-9-]+$/.test(v)),
    ),
  ).slice(-5);
  const traceIds = Array.from(
    new Set(
      events
        .map((e) => (typeof e.detail?.traceId === 'string' ? e.detail.traceId : ''))
        .filter((v) => /^[A-Za-z0-9-]+$/.test(v)),
    ),
  ).slice(-5);

  const combinedErrors = [
    ...runtimeErrors,
    ...rejections,
    ...consoleErrors,
    ...apiErrors,
  ]
    .map((e) => String(e.detail?.message ?? e.detail?.error ?? e.name ?? ''))
    .join(' ');

  let category: IssueCategory = 'user-feedback';
  let severity: IssueSeverity = 'P3';
  let topEndpoint: string | null = null;
  let topError: string | null = null;

  if (/sqlite|quota|storage.*full|cursorwindow/i.test(combinedErrors)) {
    category = 'storage-quota';
    severity = 'P1';
    topError = 'Device storage quota / SQLite limit exceeded';
  } else if (apiErrors.some((e) => e.detail?.status === 429)) {
    category = 'api-rate-limit';
    severity = 'P1';
    const hit = apiErrors.find((e) => e.detail?.status === 429)!;
    topEndpoint = normalizeEndpointPath(hit.name);
    topError = 'HTTP 429 rate limited';
  } else if (apiErrors.some((e) => /timeout|abort/i.test(String(e.detail?.error ?? '')))) {
    category = 'api-timeout';
    severity = 'P1';
    const hit = apiErrors.find((e) => /timeout|abort/i.test(String(e.detail?.error ?? '')))!;
    topEndpoint = normalizeEndpointPath(hit.name);
    topError = 'API request timed out';
  } else if (apiErrors.some((e) => typeof e.detail?.status === 'number' && e.detail.status >= 500)) {
    category = 'api-5xx';
    severity = 'P1';
    const hit = apiErrors.find((e) => typeof e.detail?.status === 'number' && e.detail.status >= 500)!;
    topEndpoint = normalizeEndpointPath(hit.name);
    topError = `HTTP ${hit.detail?.status} server error`;
  } else if (apiErrors.some((e) => e.detail?.status === 0)) {
    category = 'network-offline';
    severity = 'P2';
    const hit = apiErrors.find((e) => e.detail?.status === 0)!;
    topEndpoint = normalizeEndpointPath(hit.name);
    topError = scrubText(hit.detail?.error ?? 'Network request failed', 120);
  } else if (runtimeErrors.length > 0) {
    category = 'js-runtime-error';
    severity = runtimeErrors.some((e) => e.detail?.fatal === true) ? 'P0' : 'P1';
    topError = scrubText(runtimeErrors.at(-1)?.detail?.message ?? runtimeErrors.at(-1)?.name ?? 'JS error', 140);
  } else if (rejections.length > 0) {
    category = 'unhandled-rejection';
    severity = 'P1';
    topError = scrubText(rejections.at(-1)?.detail?.message ?? 'Unhandled promise rejection', 140);
  } else if (apiErrors.some((e) => typeof e.detail?.status === 'number' && e.detail.status >= 400)) {
    category = 'api-4xx';
    severity = 'P2';
    const hit = apiErrors.find((e) => typeof e.detail?.status === 'number' && e.detail.status >= 400)!;
    topEndpoint = normalizeEndpointPath(hit.name);
    topError = `HTTP ${hit.detail?.status} client error`;
  } else if (fbCategory === 'data') {
    category = 'data-quality';
    severity = 'P2';
    topError = fbMessage ? fbMessage.slice(0, 120) : 'User-reported market data issue';
  } else if (fbCategory === 'bug') {
    category = 'ui-interaction';
    severity = 'P2';
    topError = fbMessage ? fbMessage.slice(0, 120) : 'User-reported UI bug';
  } else {
    category = 'user-feedback';
    severity = 'P3';
    topError = fbMessage ? fbMessage.slice(0, 120) : 'General feedback';
  }

  const majorVersion = version.split('.')[0] || '1';
  const fingerprintInput = [
    category,
    route,
    topEndpoint ?? 'none',
    normalizeMessageForFingerprint(topError ?? ''),
    `v${majorVersion}`,
  ].join('|');
  const fingerprint = await sha256Hex(fingerprintInput);

  const labelSuffix =
    topEndpoint ?? (topError ? topError.slice(0, 64) : route);
  const title = `[auto-triage][${severity}][${category}] ${labelSuffix}`;
  const summary = `Classified as ${category} (${severity}) on ${route}${topEndpoint ? ` calling ${topEndpoint}` : ''}.`;

  const recentApi = events
    .filter((e) => e.kind === 'api')
    .slice(-8)
    .map((e) => `- \`${e.ts}\` \`${e.name}\` status=${e.detail?.status ?? '?'} dur=${e.detail?.durationMs ?? '?'}ms cache=${e.detail?.cacheStatus ?? 'n/a'} ray=${e.detail?.cfRay ?? 'n/a'} trace=${e.detail?.traceId ?? 'n/a'}`)
    .join('\n');

  const recentTrail = events
    .slice(-10)
    .map((e) => `- \`${e.ts}\` **${e.kind}**: \`${e.name}\`${e.detail?.target ? ` (${e.detail.target})` : ''}${e.detail?.path ? ` @ ${e.detail.path}` : ''}${e.detail?.message ? ` — ${e.detail.message}` : ''}`)
    .join('\n');

  const suggestedFiles = FILE_HINTS[category];
  const labels = ['auto-triage', `severity:${severity}`, `area:${category}`];

  // Note: screenshots and raw unredacted payloads are intentionally NEVER sent to public GitHub Issues.
  const issueBody = [
    `<!-- levelscope-fingerprint: ${fingerprint} -->`,
    `### Auto-Triage Summary`,
    `- **Classification**: \`${category}\``,
    `- **Estimated Severity**: \`${severity}\``,
    `- **Fingerprint**: \`${fingerprint}\``,
    `- **Route**: \`${route}\``,
    topEndpoint ? `- **Endpoint**: \`${topEndpoint}\`` : null,
    topError ? `- **Top Signal**: ${topError}` : null,
    `- **Privacy Note**: Server-side redacted diagnostic report submitted with explicit user consent. Screenshots, holdings, quantities, cost bases, typed inputs, IPs, and tokens are excluded.`,
    '',
    `### Build & Environment`,
    `- **App Version**: \`v${version}\` (Build \`#${buildNumber}\`, Deployed \`${deployedAt}\`)`,
    `- **Platform / Viewport**: \`${platform}\` / \`${viewport}\``,
    cfRays.length ? `- **Cloudflare Ray IDs**: ${cfRays.map((r) => `\`${r}\``).join(', ')}` : null,
    traceIds.length ? `- **Trace IDs**: ${traceIds.map((t) => `\`${t}\``).join(', ')}` : null,
    '',
    fbMessage ? `### User Summary (Redacted)\n> ${fbMessage}\n` : null,
    recentApi ? `### Recent Device ↔ Cloud API Trace\n${recentApi}\n` : null,
    recentTrail ? `### Last 10 Redacted Breadcrumbs\n${recentTrail}\n` : null,
    `### Likely Code Paths (for Human / AI Agent Deep Dive)`,
    ...suggestedFiles.map((f) => `- \`${f}\``),
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    category,
    severity,
    fingerprint,
    title,
    summary,
    route,
    topEndpoint,
    topError,
    cfRays,
    traceIds,
    suggestedFiles,
    labels,
    redactedEventCount: events.length,
    issueBody,
  };
}
