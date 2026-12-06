export const COOKIE_CONSENT_STORAGE_KEY = "marcai_cookie_consent_v1";
export const COOKIE_CONSENT_COOKIE_NAME = "marcai_cookie_consent";
export const COOKIE_CONSENT_VERSION = "1.0";
export const COOKIE_CONSENT_MAX_AGE_SECONDS = 60 * 60 * 24 * 180; // 180 days

export interface CookieConsentPreferences {
  version: string;
  essential: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
}

export function createAcceptAllConsent(
  now: Date = new Date()
): CookieConsentPreferences {
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    preferences: true,
    analytics: true,
    updatedAt: now.toISOString(),
  };
}

export function createRejectNonEssentialConsent(
  now: Date = new Date()
): CookieConsentPreferences {
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    preferences: false,
    analytics: false,
    updatedAt: now.toISOString(),
  };
}

export function createCustomConsent(
  input: { preferences: boolean; analytics: boolean },
  now: Date = new Date()
): CookieConsentPreferences {
  return {
    version: COOKIE_CONSENT_VERSION,
    essential: true,
    preferences: Boolean(input.preferences),
    analytics: Boolean(input.analytics),
    updatedAt: now.toISOString(),
  };
}

export function serializeCookieConsent(
  consent: CookieConsentPreferences
): string {
  return JSON.stringify(consent);
}

/**
 * Safely parses stored consent JSON. Returns null on missing, malformed,
 * or outdated schema versions so the banner prompts again cleanly.
 */
export function parseCookieConsent(
  raw: string | null | undefined
): CookieConsentPreferences | null {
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

export function buildConsentDocumentCookie(
  consent: CookieConsentPreferences
): string {
  const encoded = encodeURIComponent(serializeCookieConsent(consent));
  return `${COOKIE_CONSENT_COOKIE_NAME}=${encoded}; Path=/; Max-Age=${COOKIE_CONSENT_MAX_AGE_SECONDS}; SameSite=Lax`;
}
