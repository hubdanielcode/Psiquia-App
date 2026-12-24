export const COOKIE_CONSENT_STORAGE_KEY = "psiquia_cookie_consent_v1";
export const COOKIE_CONSENT_COOKIE_NAME = "psiquia_cookie_consent";
export const COOKIE_CONSENT_VERSION = "1.0";
export const COOKIE_CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

export interface CookieConsentPreferences {
  version: string;
  essential: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
}

/**
 * Builds the consent record for "accept all".
 *
 * @param now - The reference instant, passed explicitly for deterministic output.
 * @returns The consent preferences with every non-essential category enabled.
 */
export function createAcceptAllConsent(now: Date = new Date()): CookieConsentPreferences {
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    preferences: true,
    analytics: true,
    updatedAt: now.toISOString(),
  };
}

/**
 * Builds the consent record that keeps only strictly necessary cookies.
 *
 * @param now - The reference instant, passed explicitly for deterministic output.
 * @returns The consent preferences with every non-essential category disabled.
 */
export function createRejectNonEssentialConsent(now: Date = new Date()): CookieConsentPreferences {
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    preferences: false,
    analytics: false,
    updatedAt: now.toISOString(),
  };
}

/**
 * Builds a consent record from the categories the person selected.
 * Essential cookies always stay enabled.
 *
 * @param input - The selected preferences and analytics categories.
 * @param now - The reference instant, passed explicitly for deterministic output.
 * @returns The consent preferences with the selected categories.
 */
export function createCustomConsent(input: { preferences: boolean; analytics: boolean }, now: Date = new Date()): CookieConsentPreferences {
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    preferences: Boolean(input.preferences),
    analytics: Boolean(input.analytics),
    updatedAt: now.toISOString(),
  };
}

/**
 * Serializes consent preferences to the JSON stored on the client.
 *
 * @param consent - The consent preferences to store.
 * @returns The serialized JSON string.
 */
export function serializeCookieConsent(consent: CookieConsentPreferences): string {
  return JSON.stringify(consent);
}

/**
 * Safely parses stored consent JSON. Returns null on missing, malformed,
 * or outdated schema versions so the banner prompts again cleanly.
 *
 * @param raw - The stored JSON, possibly missing or malformed.
 * @returns The validated consent preferences, or `null` when they must be collected again.
 */
export function parseCookieConsent(raw: string | null | undefined): CookieConsentPreferences | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec = parsed as Record<string, unknown>;
    if (rec.version !== COOKIE_CONSENT_VERSION) return null;
    if (rec.essential !== true) return null;
    if (typeof rec.preferences !== "boolean") return null;
    if (typeof rec.analytics !== "boolean") return null;
    if (typeof rec.updatedAt !== "string" || Number.isNaN(Date.parse(rec.updatedAt))) {
      return null;
    }

    return {
      version: COOKIE_CONSENT_VERSION,
      essential: true,
      preferences: rec.preferences,
      analytics: rec.analytics,
      updatedAt: rec.updatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Builds the `document.cookie` string that persists the consent for its maximum age.
 *
 * @param consent - The consent preferences to persist.
 * @returns A cookie string ready to assign to `document.cookie`.
 */
export function buildConsentDocumentCookie(consent: CookieConsentPreferences): string {
  const encoded = encodeURIComponent(serializeCookieConsent(consent));
  return `${COOKIE_CONSENT_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${COOKIE_CONSENT_MAX_AGE_SECONDS}; SameSite=Lax`;
}
