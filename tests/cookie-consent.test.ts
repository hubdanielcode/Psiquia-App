import test from "node:test";
import assert from "node:assert/strict";
import {
  COOKIE_CONSENT_COOKIE_NAME,
  COOKIE_CONSENT_VERSION,
  buildConsentDocumentCookie,
  createAcceptAllConsent,
  createCustomConsent,
  createRejectNonEssentialConsent,
  parseCookieConsent,
  serializeCookieConsent,
} from "@/shared/privacy/cookie-consent";

test("createAcceptAllConsent and createRejectNonEssentialConsent keep essential locked true", () => {
  const fixedNow = new Date("2026-12-06T18:00:00.000Z");

  const accepted = createAcceptAllConsent(fixedNow);
  assert.equal(accepted.version, COOKIE_CONSENT_VERSION);
  assert.equal(accepted.essential, true);
  assert.equal(accepted.preferences, true);
  assert.equal(accepted.analytics, true);
  assert.equal(accepted.updatedAt, "2026-12-06T18:00:00.000Z");

  const rejected = createRejectNonEssentialConsent(fixedNow);
  assert.equal(rejected.essential, true);
  assert.equal(rejected.preferences, false);
  assert.equal(rejected.analytics, false);
});

test("parseCookieConsent round-trips serialized preferences and rejects invalid or outdated payloads", () => {
  const custom = createCustomConsent({ preferences: true, analytics: false });
  const parsed = parseCookieConsent(serializeCookieConsent(custom));
  assert.deepEqual(parsed, custom);

  // Rejects null, empty, malformed JSON, wrong version, essential=false, and invalid timestamps
  for (const bad of [
    null,
    undefined,
    "",
    "not-json",
    JSON.stringify({ version: "0.9", essential: true, preferences: true, analytics: true, updatedAt: custom.updatedAt }),
    JSON.stringify({ version: COOKIE_CONSENT_VERSION, essential: false, preferences: true, analytics: true, updatedAt: custom.updatedAt }),
    JSON.stringify({ version: COOKIE_CONSENT_VERSION, essential: true, preferences: "yes", analytics: false, updatedAt: custom.updatedAt }),
    JSON.stringify({ version: COOKIE_CONSENT_VERSION, essential: true, preferences: true, analytics: false, updatedAt: "not-a-date" }),
  ]) {
    assert.equal(parseCookieConsent(bad), null);
  }
});

test("buildConsentDocumentCookie emits SameSite=Lax path=/ cookie string", () => {
  const consent = createRejectNonEssentialConsent();
  const cookieStr = buildConsentDocumentCookie(consent);
  assert.ok(cookieStr.startsWith(`${COOKIE_CONSENT_COOKIE_NAME}=`));
  assert.ok(cookieStr.includes("Path=/"));
  assert.ok(cookieStr.includes("SameSite=Lax"));
});
