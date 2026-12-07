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
  __marcaiRateLimitStore?: Map<string, BucketEntry>;
  __marcaiRateLimitPruneCounter?: number;
};

function getStore(): Map<string, BucketEntry> {
  if (!globalForRateLimit.__marcaiRateLimitStore) {
    globalForRateLimit.__marcaiRateLimitStore = new Map<string, BucketEntry>();
  }
  return globalForRateLimit.__marcaiRateLimitStore;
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
 */
export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
  nowMs: number = Date.now()
): RateLimitResult {
  const store = getStore();
  globalForRateLimit.__marcaiRateLimitPruneCounter =
    (globalForRateLimit.__marcaiRateLimitPruneCounter ?? 0) + 1;
  if (globalForRateLimit.__marcaiRateLimitPruneCounter % 100 === 0) {
    pruneExpiredBuckets(nowMs);
  }

  const cutoff = nowMs - config.windowMs;
  const existing = store.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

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

/**
 * Extracts a normalized client IP address from standard proxy headers (`x-forwarded-for`, `x-real-ip`).
 */
export function getClientIpFromHeaders(
  headerReader: { get(name: string): string | null } | null | undefined
): string {
  if (!headerReader) return "unknown";
  const forwarded = headerReader.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headerReader.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function formatRateLimitMessage(retryAfterSeconds: number): string {
  if (retryAfterSeconds >= 60) {
    const mins = Math.ceil(retryAfterSeconds / 60);
    return `Muitas tentativas em sequência. Aguarde ${mins} minuto(s) e tente novamente.`;
  }
  return `Muitas tentativas em sequência. Aguarde ${Math.max(1, retryAfterSeconds)} segundo(s) e tente novamente.`;
}
