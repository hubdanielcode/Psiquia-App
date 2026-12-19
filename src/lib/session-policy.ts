export interface SessionPolicyClaims {
  remember?: boolean;
  sessionStartedAt?: number;
  sessionExpiresAt?: number;
}

export const SESSION_TTL_SECONDS = 8 * 60 * 60;
export const SESSION_MAX_LIFETIME_SECONDS = 24 * 60 * 60;
export const REMEMBER_TTL_SECONDS = 7 * 24 * 60 * 60;
export const REMEMBER_MAX_LIFETIME_SECONDS = 15 * 24 * 60 * 60;
export const RENEW_INTERVAL_SECONDS = 60 * 60;

/**
 * Selects the session window and hard lifetime for a normal or "remember me" session.
 *
 * @param remember - Whether the person chose "remember me".
 * @returns The window and maximum lifetime in seconds.
 */
export function resolveSessionPolicy(remember: boolean): {
  windowSeconds: number;
  maxLifetimeSeconds: number;
} {
  return remember
    ? { windowSeconds: REMEMBER_TTL_SECONDS, maxLifetimeSeconds: REMEMBER_MAX_LIFETIME_SECONDS }
    : { windowSeconds: SESSION_TTL_SECONDS, maxLifetimeSeconds: SESSION_MAX_LIFETIME_SECONDS };
}

/**
 * Stamps or refreshes the signed session claims on a JWT.
 * A session past its window or its hard lifetime is invalidated.
 *
 * @param token - The JWT claims to update.
 * @param options - The current instant, the "remember me" choice, and whether this is a new session.
 * @returns The updated claims, or `null` when the session must be rejected.
 */
export function applySessionClaims(
  token: SessionPolicyClaims,
  options: { nowMs: number; remember: boolean; isNewSession: boolean }
): SessionPolicyClaims | null {
  const { nowMs, remember, isNewSession } = options;
  const { windowSeconds, maxLifetimeSeconds } = resolveSessionPolicy(remember);

  if (isNewSession) {
    token.remember = remember;
    token.sessionStartedAt = nowMs;
    token.sessionExpiresAt = nowMs + windowSeconds * 1000;
    return token;
  }

  if (typeof token.sessionStartedAt !== "number" || typeof token.sessionExpiresAt !== "number") {
    return null;
  }

  if (token.sessionExpiresAt <= nowMs) {
    return null;
  }

  const hardCap = token.sessionStartedAt + maxLifetimeSeconds * 1000;
  if (nowMs >= hardCap) {
    return null;
  }

  const renewedUntil = Math.min(nowMs + windowSeconds * 1000, hardCap);
  if (renewedUntil - token.sessionExpiresAt >= RENEW_INTERVAL_SECONDS * 1000) {
    token.sessionExpiresAt = renewedUntil;
  }

  return token;
}

/**
 * Checks whether the signed session claims are present and have not expired.
 *
 * @param token - The JWT claims to check.
 * @param nowMs - The reference instant in epoch milliseconds.
 * @returns `true` when the claims are complete and not expired.
 */
export function isSessionClaimValid(token: SessionPolicyClaims, nowMs = Date.now()): boolean {
  return (
    typeof token.sessionStartedAt === "number" &&
    typeof token.sessionExpiresAt === "number" &&
    token.sessionExpiresAt > nowMs
  );
}
