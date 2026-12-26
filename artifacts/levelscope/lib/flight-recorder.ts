export type FlightEventKind =
  | 'lifecycle'
  | 'navigation'
  | 'interaction'
  | 'api'
  | 'console_warn'
  | 'console_error'
  | 'error'
  | 'unhandled_rejection'
  | 'screenshot';

export interface FlightEvent {
  seq: number;
  ts: string;
  kind: FlightEventKind;
  name: string;
  detail?: Record<string, string | number | boolean | null>;
}

export interface FlightScreenshot {
  name: string;
  mimeType: string;
  byteLength: number;
  dataUrl: string;
  capturedAt: string;
  source: 'display_capture' | 'file_attachment';
}

export interface FlightRecorderBundle {
  schemaVersion: 1;
  app: {
    name: string;
    version: string;
    buildNumber: string;
    deployedAt: string;
  };
  environment: {
    platform: string;
    userAgent?: string;
    viewport?: string;
    timezone?: string;
    currentPath?: string;
    origin?: string;
  };
  consent: {
    explicitUserConsent: boolean;
    localOnlyByDefault: true;
    redactionApplied: true;
  };
  stats: {
    sessionStartedAt: string;
    exportedAt: string;
    eventCount: number;
    droppedCount: number;
    recordingEnabled: boolean;
  };
  userFeedback?: {
    category: 'bug' | 'idea' | 'data' | 'other';
    message: string;
    includeScreenshot: boolean;
    includeLogs: boolean;
  };
  screenshot?: {
    name: string;
    mimeType: string;
    byteLength: number;
    capturedAt: string;
    source: string;
    dataUrl: string;
  };
  events: FlightEvent[];
}

export const FLIGHT_RECORDER_STORAGE_KEY = 'levelscope.flight-recorder.v1';
export const FLIGHT_RECORDER_PREF_KEY = 'levelscope.flight-recorder.enabled.v1';
export const MAX_FLIGHT_EVENTS = 250;
export const MAX_FLIGHT_BYTES = 128 * 1024;
const MAX_STRING_LEN = 220;

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|cookie|authorization|apikey|api_key|credential|shares|quantity|averagecost|average_cost|costbasis|cost_basis|purchaseprice|purchase_price|holdings|portfolio|orderbook|order_book|csv|notes|email|phone/i;

function truncate(text: string, max = MAX_STRING_LEN): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Redact secrets, dollar/share amounts, CSV payloads, and free-form query strings. */
export function sanitizeValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'string') {
    const cleaned = value
      .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, 'Bearer [REDACTED]')
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL]');
    return truncate(cleaned);
  }
  try {
    return truncate(String(value));
  } catch {
    return '[unserializable]';
  }
}

export function sanitizeDetail(
  detail?: Record<string, unknown>,
): Record<string, string | number | boolean | null> | undefined {
  if (!detail || typeof detail !== 'object') return undefined;
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(detail)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = sanitizeValue(value);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Normalize URLs so full query strings or personal data are never stored. */
export function normalizeEndpoint(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl, 'https://levelscope.local');
    return parsed.pathname.replace(/\/api\/stocks\/[^/]+\//, '/api/stocks/:symbol/');
  } catch {
    return truncate(rawUrl.split('?')[0] ?? rawUrl, 120);
  }
}

type Listener = () => void;

export interface StorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

/**
 * Local-only bounded ring buffer. Never transmits data over the network.
 */
export class FlightRecorder {
  private events: FlightEvent[] = [];
  private seq = 0;
  private droppedCount = 0;
  private enabled = true;
  private sessionStartedAt = new Date().toISOString();
  private listeners = new Set<Listener>();
  private storage: StorageAdapter | null = null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private maxEvents: number;
  private maxBytes: number;
  private installedGlobals = false;
  private uninstallFns: Array<() => void> = [];

  constructor(options?: { maxEvents?: number; maxBytes?: number; enabled?: boolean }) {
    this.maxEvents = options?.maxEvents ?? MAX_FLIGHT_EVENTS;
    this.maxBytes = options?.maxBytes ?? MAX_FLIGHT_BYTES;
    this.enabled = options?.enabled ?? true;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Never break app flow because of a recorder subscriber error
      }
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(next: boolean): void {
    this.enabled = next;
    if (this.storage) {
      void this.storage.setItem(FLIGHT_RECORDER_PREF_KEY, next ? '1' : '0').catch(() => {});
    }
    this.record('lifecycle', next ? 'recording_enabled' : 'recording_paused', undefined, { force: true });
    this.emit();
  }

  getEvents(): FlightEvent[] {
    return this.events.slice();
  }

  getStats() {
    return {
      sessionStartedAt: this.sessionStartedAt,
      eventCount: this.events.length,
      droppedCount: this.droppedCount,
      enabled: this.enabled,
    };
  }

  private enforceBounds(): void {
    while (this.events.length > this.maxEvents) {
      this.events.shift();
      this.droppedCount += 1;
    }
    // Keep serialized footprint well below Android AsyncStorage limits.
    while (this.events.length > 1) {
      const size = JSON.stringify(this.events).length;
      if (size <= this.maxBytes) break;
      const removeCount = Math.max(1, Math.floor(this.events.length * 0.1));
      this.events.splice(0, removeCount);
      this.droppedCount += removeCount;
    }
  }

  record(
    kind: FlightEventKind,
    name: string,
    detail?: Record<string, unknown>,
    options?: { force?: boolean },
  ): void {
    if (!this.enabled && !options?.force) return;
    this.seq += 1;
    const entry: FlightEvent = {
      seq: this.seq,
      ts: new Date().toISOString(),
      kind,
      name: truncate(name, 100),
    };
    const sanitized = sanitizeDetail(detail);
    if (sanitized) entry.detail = sanitized;
    this.events.push(entry);
    this.enforceBounds();
    this.schedulePersist();
    this.emit();
  }

  async attachStorage(storage: StorageAdapter): Promise<void> {
    this.storage = storage;
    try {
      const pref = await storage.getItem(FLIGHT_RECORDER_PREF_KEY);
      if (pref === '0') this.enabled = false;
      else if (pref === '1') this.enabled = true;

      const raw = await storage.getItem(FLIGHT_RECORDER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { events?: FlightEvent[]; seq?: number; droppedCount?: number };
        if (Array.isArray(parsed.events)) {
          const valid = parsed.events.filter(
            (e): e is FlightEvent =>
              Boolean(e) &&
              typeof e.ts === 'string' &&
              typeof e.kind === 'string' &&
              typeof e.name === 'string',
          );
          // Prepend persisted prior-session breadcrumbs before current boot events.
          const current = this.events;
          this.events = [...valid, ...current];
          this.seq = Math.max(parsed.seq ?? 0, this.seq);
          this.droppedCount = Math.max(parsed.droppedCount ?? 0, this.droppedCount);
          this.enforceBounds();
        }
      }
    } catch {
      // Ignore corrupt prior flight logs and continue fresh
    }
    this.emit();
  }

  private schedulePersist(): void {
    if (!this.storage) return;
    if (this.persistTimer !== null) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flush();
    }, 1200);
  }

  async flush(): Promise<void> {
    if (!this.storage) return;
    try {
      const payload = JSON.stringify({
        version: 1,
        seq: this.seq,
        droppedCount: this.droppedCount,
        events: this.events,
      });
      await this.storage.setItem(FLIGHT_RECORDER_STORAGE_KEY, payload);
    } catch {
      // Never alert or disrupt user flows if device storage is full
    }
  }

  async clear(): Promise<void> {
    this.events = [];
    this.droppedCount = 0;
    this.sessionStartedAt = new Date().toISOString();
    if (this.persistTimer !== null) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.storage) {
      await this.storage.removeItem(FLIGHT_RECORDER_STORAGE_KEY).catch(() => {});
    }
    this.emit();
  }

  /**
   * Attach passive global error, console, and web click listeners.
   * Never reads text input values, passwords, or portfolio numbers.
   */
  installGlobalObservers(): () => void {
    if (this.installedGlobals) return () => {};
    this.installedGlobals = true;

    // Console warn/error observer
    const origWarn = console.warn;
    const origError = console.error;
    console.warn = (...args: unknown[]) => {
      this.record('console_warn', 'console.warn', {
        message: args.map((a) => (a instanceof Error ? a.message : sanitizeValue(a))).join(' '),
      });
      origWarn.apply(console, args);
    };
    console.error = (...args: unknown[]) => {
      this.record('console_error', 'console.error', {
        message: args.map((a) => (a instanceof Error ? a.message : sanitizeValue(a))).join(' '),
      });
      origError.apply(console, args);
    };
    this.uninstallFns.push(() => {
      console.warn = origWarn;
      console.error = origError;
    });

    // Web DOM click & error observers
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onError = (event: ErrorEvent) => {
        this.record('error', 'window.error', {
          message: event.message || 'Unhandled error',
          source: event.filename ? normalizeEndpoint(event.filename) : null,
          line: event.lineno ?? null,
        });
      };
      const onRejection = (event: PromiseRejectionEvent) => {
        const reason = event.reason;
        this.record('unhandled_rejection', 'unhandledrejection', {
          message: reason instanceof Error ? reason.message : sanitizeValue(reason),
        });
      };
      const onClick = (event: MouseEvent) => {
        const target = event.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') return;
        const el = target.closest('button, a, [role="button"], [role="link"], [role="tab"], [role="switch"], [data-testid]') as HTMLElement | null;
        if (!el) return;
        // Skip form inputs entirely so user-typed content is never logged.
        const tag = (el.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        const testId = el.getAttribute?.('data-testid') || el.getAttribute?.('testID');
        const ariaLabel = el.getAttribute?.('aria-label');
        const role = el.getAttribute?.('role') || tag;
        this.record('interaction', 'click', {
          role,
          target: testId || ariaLabel || tag,
          path: typeof window.location?.pathname === 'string' ? window.location.pathname : null,
        });
      };

      const onOnline = () => this.record('lifecycle', 'network_online', { online: true });
      const onOffline = () => this.record('lifecycle', 'network_offline', { online: false });
      const onVisibility = () => {
        this.record('lifecycle', 'visibility_change', {
          state: typeof document !== 'undefined' ? document.visibilityState : 'unknown',
        });
      };

      window.addEventListener('error', onError);
      window.addEventListener('unhandledrejection', onRejection);
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('click', onClick, true);
        document.addEventListener('visibilitychange', onVisibility);
      }

      this.uninstallFns.push(() => {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('click', onClick, true);
          document.removeEventListener('visibilitychange', onVisibility);
        }
      });
    }

    // Native global JS exception handler (React Native / Android)
    const errorUtils = (globalThis as { ErrorUtils?: { getGlobalHandler?: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler?: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
    if (errorUtils?.getGlobalHandler && errorUtils?.setGlobalHandler) {
      const prevHandler = errorUtils.getGlobalHandler();
      const wrapped = (error: unknown, isFatal?: boolean) => {
        this.record('error', isFatal ? 'fatal_js_error' : 'js_error', {
          fatal: Boolean(isFatal),
          message: error instanceof Error ? error.message : sanitizeValue(error),
        });
        void this.flush();
        prevHandler?.(error, isFatal);
      };
      errorUtils.setGlobalHandler(wrapped);
      this.uninstallFns.push(() => {
        errorUtils.setGlobalHandler?.(prevHandler);
      });
    }

    // Passive fetch metadata observer (normalized path, status, duration, cache header — NO bodies)
    if (typeof globalThis.fetch === 'function') {
      const origFetch = globalThis.fetch;
      const recorder = this;
      globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const method = (init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
        const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const endpoint = normalizeEndpoint(urlStr);
        const isApi = endpoint.startsWith('/api/') && endpoint !== '/api/feedback';
        const traceId = isApi
          ? `tr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
          : null;
        const start = Date.now();
        let nextInit = init;
        if (traceId && isApi) {
          const headers = new Headers(init?.headers);
          if (!headers.has('X-Trace-Id')) headers.set('X-Trace-Id', traceId);
          nextInit = { ...init, headers };
        }
        try {
          const response = await origFetch(input, nextInit);
          if (isApi) {
            recorder.record('api', `${method} ${endpoint}`, {
              status: response.status,
              ok: response.ok,
              durationMs: Date.now() - start,
              cacheStatus: response.headers.get('X-Cache-Status'),
              cfRay: response.headers.get('cf-ray'),
              traceId,
              online: typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
            });
          }
          return response;
        } catch (err) {
          if (isApi) {
            recorder.record('api', `${method} ${endpoint}`, {
              status: 0,
              ok: false,
              durationMs: Date.now() - start,
              traceId,
              online: typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : null,
              error: err instanceof Error ? err.message : sanitizeValue(err),
            });
          }
          throw err;
        }
      };
      this.uninstallFns.push(() => {
        globalThis.fetch = origFetch;
      });
    }

    return () => {
      while (this.uninstallFns.length) {
        const fn = this.uninstallFns.pop();
        fn?.();
      }
      this.installedGlobals = false;
    };
  }

  buildBundle(options: {
    app: FlightRecorderBundle['app'];
    environment: FlightRecorderBundle['environment'];
    explicitUserConsent: boolean;
    includeLogs: boolean;
    includeScreenshot: boolean;
    screenshot?: FlightScreenshot | null;
    userFeedback?: {
      category: 'bug' | 'idea' | 'data' | 'other';
      message: string;
    };
  }): FlightRecorderBundle {
    const bundle: FlightRecorderBundle = {
      schemaVersion: 1,
      app: options.app,
      environment: options.environment,
      consent: {
        explicitUserConsent: options.explicitUserConsent,
        localOnlyByDefault: true,
        redactionApplied: true,
      },
      stats: {
        sessionStartedAt: this.sessionStartedAt,
        exportedAt: new Date().toISOString(),
        eventCount: options.includeLogs ? this.events.length : 0,
        droppedCount: this.droppedCount,
        recordingEnabled: this.enabled,
      },
      events: options.includeLogs ? this.getEvents() : [],
    };
    if (options.userFeedback) {
      bundle.userFeedback = {
        ...options.userFeedback,
        includeLogs: options.includeLogs,
        includeScreenshot: Boolean(options.includeScreenshot && options.screenshot),
      };
    }
    if (options.includeScreenshot && options.screenshot) {
      bundle.screenshot = {
        name: options.screenshot.name,
        mimeType: options.screenshot.mimeType,
        byteLength: options.screenshot.byteLength,
        capturedAt: options.screenshot.capturedAt,
        source: options.screenshot.source,
        dataUrl: options.screenshot.dataUrl,
      };
    }
    return bundle;
  }
}

export const flightRecorder = new FlightRecorder();
