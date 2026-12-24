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

const MAX_IN_MEMORY_BUCKETS = 10_000;

const UPSTASH_FIXED_WINDOW_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return {current, ttl}
`.trim();

function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

export function isDistributedRateLimitConfigured(): boolean {
  return getUpstashConfig() !== null;
}

/**
 * Whether the process should refuse to start without a distributed limiter.
 *
 * The in-memory fallback counts per process. On Vercel/Serverless every cold start and every
 * parallel instance gets its own counter, so a brute-force on `/entrar` (limit 6 / 15 min) or
 * on the AI copilot simply resets by hitting a different instance. In production that is a
 * silent security downgrade, so it becomes a startup error instead of a "recommended" note.
 *
 * @param env - Environment flags (defaults to `process.env`), injectable for tests.
 * @returns `true` when production traffic is served without Upstash configured.
 */
export function requiresDistributedRateLimit(env: NodeJS.ProcessEnv = process.env): boolean {
  if (isDistributedRateLimitConfigured()) return false;
  const isProduction =
    env.NODE_ENV === "production" || env.APP_ENV === "production" || env.VERCEL_ENV === "production";
  return isProduction;
}

const globalForRateLimitWarning = globalThis as unknown as { __psiquiaRateLimitWarned?: boolean };

/**
 * Emits a single startup warning when the in-memory limiter is used outside production
 * (local dev and preview deploys), so the trade-off is visible without spamming logs.
 */
export function warnIfRateLimitIsProcessLocal(env: NodeJS.ProcessEnv = process.env): void {
  if (globalForRateLimitWarning.__psiquiaRateLimitWarned) return;
  if (isDistributedRateLimitConfigured()) return;
  if (requiresDistributedRateLimit(env)) return;
  globalForRateLimitWarning.__psiquiaRateLimitWarned = true;
  console.warn(
    "[rate-limit] UPSTASH_REDIS_REST_URL/TOKEN ausentes: limite em memória por processo. " +
      "Configure o Upstash antes de servir tráfego real (obrigatório em produção)."
  );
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

  // Enforce a hard upper bound on in-memory keys to prevent unbounded growth.
  if (store.size > MAX_IN_MEMORY_BUCKETS) {
    const overflow = store.size - MAX_IN_MEMORY_BUCKETS;
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

/**
 * Sliding-window in-memory rate limiter for Server Actions and Route Handlers.
 * Automatically prunes expired keys and enforces a hard max-key bound.
 *
 * @param key - Bucket identifier scoping the limit (e.g. route + IP or user ID).
 * @param config - Maximum request count and sliding window duration in milliseconds.
 * @param nowMs - Current epoch timestamp in milliseconds (defaults to `Date.now()`).
 * @returns {@link RateLimitResult} indicating whether the request is allowed, remaining quota, and retry delay.
 */
export function checkRateLimit(key: string, config: RateLimitConfig, nowMs: number = Date.now()): RateLimitResult {
  const store = getStore();
  globalForRateLimit.__psiquiaRateLimitPruneCounter = (globalForRateLimit.__psiquiaRateLimitPruneCounter ?? 0) + 1;
  if (globalForRateLimit.__psiquiaRateLimitPruneCounter % 100 === 0 || store.size > MAX_IN_MEMORY_BUCKETS) {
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
 * Distributed rate limiter backed by Upstash Redis REST API (`UPSTASH_REDIS_REST_URL` +
 * `UPSTASH_REDIS_REST_TOKEN`). Automatically falls back to the bounded in-memory limiter
 * in local development, tests, or if Upstash is temporarily unreachable.
 */
export async function checkDistributedRateLimit(
  key: string,
  config: RateLimitConfig,
  nowMs: number = Date.now(),
): Promise<RateLimitResult> {
  const upstash = getUpstashConfig();
  if (!upstash) {
    return checkRateLimit(key, config, nowMs);
  }

  try {
    const redisKey = `psiquia:rl:${key}`;
    const response = await fetch(upstash.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["EVAL", UPSTASH_FIXED_WINDOW_LUA, "1", redisKey, String(config.windowMs)]),
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });

    if (!response.ok) {
      return checkRateLimit(key, config, nowMs);
    }

    const payload = (await response.json()) as { result?: [number, number] };
    const tuple = payload.result;
    if (!Array.isArray(tuple) || typeof tuple[0] !== "number") {
      return checkRateLimit(key, config, nowMs);
    }

    const count = tuple[0];
    const ttlMs = typeof tuple[1] === "number" && tuple[1] > 0 ? tuple[1] : config.windowMs;

    if (count > config.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, config.limit - count),
      retryAfterSeconds: 0,
    };
  } catch {
    return checkRateLimit(key, config, nowMs);
  }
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
    normalizeProxyIp(headerReader.get("x-vercel-forwarded-for")) ??
    normalizeProxyIp(headerReader.get("x-real-ip"));
  if (platformIp) return platformIp;

  const forwarded = headerReader.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",");
    // In production behind a reverse proxy, prefer the rightmost hop to resist client-supplied header spoofing.
    const ordered = process.env.NODE_ENV === "production" ? parts.reverse() : parts;
    for (const part of ordered) {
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
