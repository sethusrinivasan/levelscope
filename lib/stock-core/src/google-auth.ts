import { validateTicker } from "./stock-service";

export interface GoogleJwk {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

export interface VerifiedGoogleIdentity {
  sub: string;
  emailVerified: boolean;
  expiresAt: number;
}

export interface SyncedProfileData {
  watchlist: string[];
  preferences: {
    showPosition: boolean;
    debugMode: boolean;
  };
  updatedAt: string;
}

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const VALID_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const MAX_WATCHLIST_ITEMS = 100;

let jwksCache: { keys: GoogleJwk[]; expiresAtMs: number } | null = null;

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJsonSegment<T>(segment: string): T {
  const bytes = base64UrlToBytes(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

async function getGoogleJwks(
  fetchImpl: typeof fetch = fetch,
  forceRefresh = false,
): Promise<GoogleJwk[]> {
  if (!forceRefresh && jwksCache && Date.now() < jwksCache.expiresAtMs) {
    return jwksCache.keys;
  }
  const res = await fetchImpl(GOOGLE_JWKS_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`Could not fetch Google signing keys (HTTP ${res.status}).`);
  }
  const cacheControl = res.headers.get("cache-control") ?? "";
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSec = maxAgeMatch ? Math.min(Math.max(Number(maxAgeMatch[1]), 300), 86400) : 3600;
  const payload = (await res.json()) as { keys?: GoogleJwk[] };
  const keys = Array.isArray(payload.keys) ? payload.keys : [];
  jwksCache = { keys, expiresAtMs: Date.now() + ttlSec * 1000 };
  return keys;
}

export function clearGoogleJwksCacheForTests(): void {
  jwksCache = null;
}

/**
 * Cryptographically verifies a Google ID token (RS256) using Web Crypto.
 * Compatible with Cloudflare Workers and Node.js 22 with zero external dependencies.
 */
export async function verifyGoogleIdToken(
  token: string,
  expectedClientId: string,
  options?: {
    nowSec?: number;
    keysOverride?: GoogleJwk[];
    fetchImpl?: typeof fetch;
  },
): Promise<VerifiedGoogleIdentity> {
  if (!expectedClientId) {
    throw new Error("Google OAuth client ID is not configured.");
  }
  const parts = token.trim().split(".");
  if (parts.length !== 3 || parts.some((p) => !p)) {
    throw new Error("Malformed ID token.");
  }
  const [headerSeg, payloadSeg, sigSeg] = parts as [string, string, string];

  const header = decodeJsonSegment<{ alg?: string; kid?: string }>(headerSeg);
  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Unsupported token signing algorithm.");
  }

  const payload = decodeJsonSegment<{
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    nbf?: number;
    email_verified?: boolean | string;
  }>(payloadSeg);

  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  if (!payload.iss || !VALID_ISSUERS.has(payload.iss)) {
    throw new Error("Invalid token issuer.");
  }
  if (payload.aud !== expectedClientId) {
    throw new Error("Token audience mismatch.");
  }
  if (!payload.sub || typeof payload.sub !== "string" || payload.sub.length > 128) {
    throw new Error("Invalid token subject.");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Token has expired.");
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 60) {
    throw new Error("Token is not valid yet.");
  }
  const emailVerified = payload.email_verified === true || payload.email_verified === "true";
  if (!emailVerified) {
    throw new Error("Google account email must be verified.");
  }

  let keys = options?.keysOverride ?? (await getGoogleJwks(options?.fetchImpl));
  let jwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA" && k.n && k.e);
  // If Google rotated signing keys while our JWKS cache was warm, force-refresh once.
  if (!jwk && !options?.keysOverride) {
    keys = await getGoogleJwks(options?.fetchImpl, true);
    jwk = keys.find((k) => k.kid === header.kid && k.kty === "RSA" && k.n && k.e);
  }
  if (!jwk) {
    throw new Error("Signing key not found.");
  }

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );

  const signedBytes = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const signatureBytes = base64UrlToBytes(sigSeg);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    signatureBytes,
    signedBytes,
  );
  if (!valid) {
    throw new Error("Invalid token signature.");
  }

  return {
    sub: payload.sub,
    emailVerified,
    expiresAt: payload.exp,
  };
}

/** Validate and normalize incoming profile sync payloads (watchlist + UI preferences only). */
export function validateProfilePayload(raw: unknown): SyncedProfileData {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid profile payload.");
  }
  const input = raw as {
    watchlist?: unknown;
    preferences?: unknown;
  };
  if (!Array.isArray(input.watchlist)) {
    throw new Error("watchlist must be an array of stock tickers.");
  }
  if (input.watchlist.length > MAX_WATCHLIST_ITEMS) {
    throw new Error(`Watchlist cannot exceed ${MAX_WATCHLIST_ITEMS} tickers.`);
  }

  const seen = new Set<string>();
  const watchlist: string[] = [];
  for (const item of input.watchlist) {
    if (typeof item !== "string") {
      throw new Error("Each watchlist entry must be a ticker string.");
    }
    const valid = validateTicker(item);
    if (!valid) {
      throw new Error(`Invalid ticker symbol in watchlist: ${item.slice(0, 24)}`);
    }
    if (!seen.has(valid)) {
      seen.add(valid);
      watchlist.push(valid);
    }
  }

  const prefsObj =
    input.preferences && typeof input.preferences === "object"
      ? (input.preferences as { showPosition?: unknown; debugMode?: unknown })
      : {};

  return {
    watchlist,
    preferences: {
      showPosition: typeof prefsObj.showPosition === "boolean" ? prefsObj.showPosition : false,
      debugMode: typeof prefsObj.debugMode === "boolean" ? prefsObj.debugMode : false,
    },
    updatedAt: new Date().toISOString(),
  };
}
