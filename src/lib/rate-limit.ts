export interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
  windowMs: number;
}

const globalForRateLimit = globalThis as unknown as {
  __psiquiaRateLimitStore?: Map<string, BucketEntry>;
  __psiquiaRateLimitPruneCounter?: number;
};

function getStore(): Map<string, BucketEntry> {
  if (!globalForRateLimit.__psiquiaRateLimitStore) {
    globalForRateLimit.__psiquiaRateLimitStore = new Map<string, BucketEntry>();
  }
  return globalForRateLimit.__psiquiaRateLimitStore;
}

function pruneExpiredBuckets(nowMs: number): void {
  const store = getStore();
  for (const [key, entry] of store.entries()) {
    const cutoff = nowMs - entry.windowMs;
    const recent = entry.timestamps.filter((ts) => ts > cutoff);
    if (recent.length === 0) {
      store.delete(key);
    } else {
      entry.timestamps = recent;
    }
  }
}

/**
 * Sliding-window in-memory rate limiter for Server Actions and Route Handlers.
 * Automatically prunes expired keys to keep memory bounded.
 *
 * @param key - Bucket identifier scoping the limit (e.g. route + IP or user ID).
 * @param config - Maximum request count and sliding window duration in milliseconds.
 * @param nowMs - Current epoch timestamp in milliseconds (defaults to `Date.now()`).
 * @returns {@link RateLimitResult} indicating whether the request is allowed, remaining quota, and retry delay.
 */
export function checkRateLimit(key: string, config: RateLimitConfig, nowMs: number = Date.now()): RateLimitResult {
  const store = getStore();
  globalForRateLimit.__psiquiaRateLimitPruneCounter = (globalForRateLimit.__psiquiaRateLimitPruneCounter ?? 0) + 1;
  if (globalForRateLimit.__psiquiaRateLimitPruneCounter % 100 === 0) {
    pruneExpiredBuckets(nowMs);
  }

  const cutoff = nowMs - config.windowMs;
  const existing = store.get(key);
  const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (recent.length >= config.limit) {
    const oldestInWindow = recent[0] ?? nowMs;
    const retryAfterMs = Math.max(1000, oldestInWindow + config.windowMs - nowMs);
    store.set(key, { timestamps: recent, windowMs: config.windowMs });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(nowMs);
  store.set(key, { timestamps: recent, windowMs: config.windowMs });

  return {
    allowed: true,
    remaining: Math.max(0, config.limit - recent.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Clears rate-limit state (primarily for deterministic unit tests).
 */
export function resetRateLimitStore(): void {
  getStore().clear();
}

function normalizeProxyIp(raw: string | null | undefined): string | null {
  const value = raw?.trim().replace(/^\[|\]$/g, "") ?? "";
  if (!value) return null;

  // Reject anything that is not a syntactically valid IPv4 or IPv6 literal.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
    const octets = value.split(".").map((part) => Number(part));
    return octets.every((octet) => octet >= 0 && octet <= 255) ? value : null;
  }
  if (value.includes(":") && /^[0-9a-f:.]+$/i.test(value) && value.length <= 45) {
    return value;
  }
  return null;
}

/**
 * Extracts a normalized client IP address from proxy headers.
 * Prefers `x-real-ip` and `x-vercel-forwarded-for`, falling back to the first valid IP in `x-forwarded-for`.
 *
 * @param headerReader - Request header reader exposing `.get(name)`.
 * @returns Normalized IPv4/IPv6 literal, or `"unknown"` when no valid client IP is present.
 */
export function getClientIpFromHeaders(headerReader: { get(name: string): string | null } | null | undefined): string {
  if (!headerReader) return "unknown";

  const platformIp =
    normalizeProxyIp(headerReader.get("x-real-ip")) ??
    normalizeProxyIp(headerReader.get("x-vercel-forwarded-for"));
  if (platformIp) return platformIp;

  const forwarded = headerReader.get("x-forwarded-for");
  if (forwarded) {
    for (const part of forwarded.split(",")) {
      const ip = normalizeProxyIp(part);
      if (ip) return ip;
    }
  }

  return "unknown";
}

/**
 * Builds the PT-BR message shown when a rate limit rejects a request.
 *
 * @param retryAfterSeconds - The seconds the caller must wait.
 * @returns A PT-BR message with a rounded wait time.
 */
export function formatRateLimitMessage(retryAfterSeconds: number): string {
  if (retryAfterSeconds >= 60) {
    const mins = Math.ceil(retryAfterSeconds / 60);
    return `Muitas tentativas em sequência. Aguarde ${mins} minuto(s) e tente novamente.`;
  }
  return `Muitas tentativas em sequência. Aguarde ${Math.max(1, retryAfterSeconds)} segundo(s) e tente novamente.`;
}
