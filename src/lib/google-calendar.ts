import crypto from "node:crypto";
import { z } from "zod";
import { decryptClinicalText, encryptClinicalText } from "./clinical-crypto";
import { getAppBaseUrl } from "./stripe";

export const GOOGLE_CALENDAR_SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/userinfo.email"] as const;
export const GOOGLE_OAUTH_NONCE_COOKIE = "psiquia_google_oauth_nonce";

export const googleCalendarSettingsSchema = z.object({
  syncEnabled: z.boolean(),
  autoCreateMeetLinks: z.boolean(),
});

export type GoogleCalendarSettingsInput = z.infer<typeof googleCalendarSettingsSchema>;

/**
 * Reports whether the Google OAuth client pair is present.
 *
 * @returns `true` when the calendar integration can start a consent flow.
 */
export function isGoogleCalendarOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

/**
 * Builds the Google OAuth redirect URI from the single application origin helper.
 *
 * @returns The absolute callback URL for the Google integration.
 */
export function getGoogleCalendarRedirectUri(): string {
  return `${getAppBaseUrl()}/api/integrations/google/callback`;
}

function getOAuthStateSecret(secretOverride?: string): string {
  const secret = (secretOverride ?? process.env.GOOGLE_OAUTH_STATE_SECRET ?? "").trim();
  if (!secret) {
    throw new Error("GOOGLE_OAUTH_STATE_SECRET is required to sign Google Calendar OAuth state.");
  }
  return secret;
}



/**
 * Generates an HMAC-SHA256 signed OAuth `state` token bound to userId with a 10-minute TTL.
 *
 * @param userId - The professional the consent belongs to.
 * @param nowMs - The signing instant in epoch milliseconds.
 * @param secretOverride - An explicit signing secret, used by tests.
 * @returns The base64url payload and signature.
 * @throws {Error} When no dedicated OAuth state secret is configured.
 */
export function createSignedOAuthState(userId: string, nowMs: number = Date.now(), secretOverride?: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: nowMs }), "utf8").toString("base64url");

  const sig = crypto.createHmac("sha256", getOAuthStateSecret(secretOverride)).update(payload, "utf8").digest("base64url");

  return `${payload}.${sig}`;
}

/**
 * Verifies a signed Google OAuth `state` token using constant-time HMAC comparison.
 *
 * @param state - Signed `state` query parameter returned by Google OAuth.
 * @param nowMs - Current epoch timestamp in milliseconds for TTL validation.
 * @param ttlMs - Maximum allowed token age in milliseconds (defaults to 10 minutes).
 * @param secretOverride - Optional HMAC secret override for deterministic tests.
 * @returns Bound `userId` when valid and unexpired, or `null` otherwise.
 */
export function verifySignedOAuthState(
  state: string | null | undefined,
  nowMs: number = Date.now(),
  ttlMs = 10 * 60_000,
  secretOverride?: string,
): string | null {
  if (!state || !state.includes(".")) return null;
  const parts = state.split(".");
  if (parts.length !== 2) return null;

  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return null;

  try {
    const expectedSig = crypto.createHmac("sha256", getOAuthStateSecret(secretOverride)).update(payload, "utf8").digest("base64url");

    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid?: unknown; iat?: unknown };

    if (typeof decoded.uid !== "string" || typeof decoded.iat !== "number") {
      return null;
    }

    if (nowMs - decoded.iat > ttlMs || decoded.iat > nowMs + 60_000) {
      return null;
    }

    return decoded.uid;
  } catch {
    return null;
  }
}

/**
 * Builds the Google consent URL for the calendar scope.
 *
 * @param state - A signed state token minted for the professional.
 * @param clientIdOverride - An explicit client ID, used by tests.
 * @param redirectUriOverride - An explicit redirect URI, used by tests.
 * @returns The absolute Google authorization URL.
 */
export function buildGoogleCalendarAuthUrl(state: string, clientIdOverride?: string, redirectUriOverride?: string): string {
  const clientId = clientIdOverride ?? process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const redirectUri = redirectUriOverride ?? getGoogleCalendarRedirectUri();

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_CALENDAR_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

export interface EncryptedGoogleTokenPair {
  encryptedAccessToken: string;
  accessTokenIv: string;
  accessTokenAuthTag: string;
  encryptedRefreshToken: string;
  refreshTokenIv: string;
  refreshTokenAuthTag: string;
}

/**
 * Encrypts Google OAuth access & refresh tokens with AES-256-GCM bound to userId.
 *
 * @param userId - The professional the tokens belong to, bound as additional authenticated data.
 * @param accessToken - The plaintext access token.
 * @param refreshToken - The plaintext refresh token.
 * @param keyOverride - An explicit encryption key, used by tests.
 * @returns The ciphertext, IV, and auth tag for each token.
 * @throws {Error} When the encryption key is missing or invalid.
 */
export function encryptGoogleTokens(userId: string, accessToken: string, refreshToken: string, keyOverride?: string): EncryptedGoogleTokenPair {
  const aad = `google-calendar-oauth:${userId}`;
  const encAccess = encryptClinicalText(accessToken, `${aad}:access`, keyOverride);
  const encRefresh = encryptClinicalText(refreshToken, `${aad}:refresh`, keyOverride);
  return {
    encryptedAccessToken: encAccess.encryptedContent,
    accessTokenIv: encAccess.iv,
    accessTokenAuthTag: encAccess.authTag,
    encryptedRefreshToken: encRefresh.encryptedContent,
    refreshTokenIv: encRefresh.iv,
    refreshTokenAuthTag: encRefresh.authTag,
  };
}

/**
 * Decrypts the stored Google OAuth tokens, verifying they belong to `userId`.
 *
 * @param userId - The professional the tokens must belong to.
 * @param row - The stored ciphertext, IV, and auth tag for each token.
 * @param keyOverride - An explicit encryption key, used by tests.
 * @returns The plaintext access and refresh tokens.
 * @throws {Error} When the ciphertext, tag, or bound user does not match.
 */
export function decryptGoogleTokens(
  userId: string,
  row: EncryptedGoogleTokenPair,
  keyOverride?: string,
): { accessToken: string; refreshToken: string } {
  const aad = `google-calendar-oauth:${userId}`;
  const accessToken = decryptClinicalText(
    {
      encryptedContent: row.encryptedAccessToken,
      iv: row.accessTokenIv,
      authTag: row.accessTokenAuthTag,
    },
    `${aad}:access`,
    keyOverride,
  );
  const refreshToken = decryptClinicalText(
    {
      encryptedContent: row.encryptedRefreshToken,
      iv: row.refreshTokenIv,
      authTag: row.refreshTokenAuthTag,
    },
    `${aad}:refresh`,
    keyOverride,
  );
  return { accessToken, refreshToken };
}

export interface GoogleCalendarEventResource {
  id?: string;
  status?: string;
  summary?: string;
  description?: string;
  hangoutLink?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
  conferenceData?: {
    entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
  };
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

export interface GoogleEventWritePayload {
  summary: string;
  description: string;
  start: { dateTime: string; timeZone: "America/Sao_Paulo" };
  end: { dateTime: string; timeZone: "America/Sao_Paulo" };
  attendees?: Array<{ email: string; displayName?: string }>;
  guestsCanModify?: boolean;
  guestsCanInviteOthers?: boolean;
  guestsCanSeeOtherGuests?: boolean;
  extendedProperties: {
    private: {
      psiquiaAppointmentId: string;
    };
  };
  conferenceData?: {
    createRequest: {
      requestId: string;
      conferenceSolutionKey: { type: "hangoutsMeet" };
    };
  };
}

/**
 * Formats an appointment into a Google Calendar v3 Event payload (UTC-3 / `America/Sao_Paulo`)
 * with optional automatic Google Meet link creation.
 *
 * @param appt - Appointment details including date, duration, payment status, and optional patient contact info.
 * @param options - Conference creation toggle and optional deterministic `requestId`.
 * @returns Google Calendar v3 event write payload.
 */
export function buildGoogleEventBody(
  appt: {
    id: string;
    name: string;
    date: Date;
    durationMinutes: number;
    isPaid: boolean;
    notes?: string | null;
    phone?: string | null;
    patientEmail?: string | null;
  },
  options: {
    autoCreateMeetLinks: boolean;
    requestId?: string;
  },
): GoogleEventWritePayload {
  const startDate = appt.date;
  const durationMs = Math.max(15, appt.durationMinutes) * 60_000;
  const endDate = new Date(startDate.getTime() + durationMs);

  const descriptionLines = [`Paciente: ${appt.name}`, `Pagamento: ${appt.isPaid ? "Pago" : "Pendente"}`];
  if (appt.phone) descriptionLines.push(`WhatsApp: ${appt.phone}`);
  if (appt.notes) descriptionLines.push(`Observações: ${appt.notes}`);
  descriptionLines.push("Sincronizado via Psiquia.");

  const cleanPatientEmail = appt.patientEmail?.trim().toLowerCase();
  const hasValidPatientEmail = Boolean(cleanPatientEmail && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanPatientEmail));

  const body: GoogleEventWritePayload = {
    summary: `Consulta — ${appt.name}`,
    description: descriptionLines.join("\n"),
    start: {
      dateTime: startDate.toISOString(),
      timeZone: "America/Sao_Paulo",
    },
    end: {
      dateTime: endDate.toISOString(),
      timeZone: "America/Sao_Paulo",
    },
    ...(hasValidPatientEmail
      ? {
          attendees: [{ email: cleanPatientEmail!, displayName: appt.name }],
          guestsCanModify: false,
          guestsCanInviteOthers: false,
          guestsCanSeeOtherGuests: false,
        }
      : {}),
    extendedProperties: {
      private: {
        psiquiaAppointmentId: appt.id,
      },
    },
  };

  if (options.autoCreateMeetLinks) {
    body.conferenceData = {
      createRequest: {
        requestId: options.requestId ?? `psiquia-${appt.id}-${Date.now()}`,
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }

  return body;
}

/**
 * Extracts the Google Meet video link from a Google Calendar v3 Event resource.
 *
 * @param event - Google Calendar event resource, or null/undefined.
 * @returns Trimmed Google Meet URL, or `null` if none is attached.
 */
export function extractGoogleMeetLink(event: GoogleCalendarEventResource | null | undefined): string | null {
  if (!event) return null;
  if (typeof event.hangoutLink === "string" && event.hangoutLink.trim()) {
    return event.hangoutLink.trim();
  }
  const entryPoints = event.conferenceData?.entryPoints;
  if (Array.isArray(entryPoints)) {
    const video = entryPoints.find((ep) => ep.entryPointType === "video" && typeof ep.uri === "string" && ep.uri.trim().length > 0);
    if (video?.uri) return video.uri.trim();
  }
  return null;
}

export interface MappedGoogleEvent {
  googleEventId: string;
  cancelled: boolean;
  psiquiaAppointmentId: string | null;
  name: string;
  date: Date | null;
  durationMinutes: number;
  meetLink: string | null;
  notes: string | null;
}

/**
 * Normalizes a Google Calendar v3 event into Psiquia appointment fields.
 *
 * @param event - Google Calendar event resource returned by the Calendar API.
 * @returns Normalized {@link MappedGoogleEvent}, or `null` for events without an ID or non-cancelled all-day events.
 */
export function mapGoogleEventTopsiquiaFields(event: GoogleCalendarEventResource): MappedGoogleEvent | null {
  if (!event.id) return null;

  const psiquiaAppointmentId = event.extendedProperties?.private?.psiquiaAppointmentId ?? null;

  if (event.status === "cancelled") {
    return {
      googleEventId: event.id,
      cancelled: true,
      psiquiaAppointmentId,
      name: "",
      date: null,
      durationMinutes: 60,
      meetLink: null,
      notes: null,
    };
  }

  if (!event.start?.dateTime) {
    // Skip all-day Google Calendar events (they only have `start.date`)
    return null;
  }

  const startDate = new Date(event.start.dateTime);
  if (Number.isNaN(startDate.getTime())) return null;

  let durationMinutes = 60;
  if (event.end?.dateTime) {
    const endDate = new Date(event.end.dateTime);
    if (!Number.isNaN(endDate.getTime())) {
      const rawMinutes = Math.round((endDate.getTime() - startDate.getTime()) / 60_000);
      if (rawMinutes >= 15) {
        durationMinutes = Math.min(240, rawMinutes);
      }
    }
  }

  const rawSummary = (event.summary ?? "").trim();
  const strippedName = rawSummary.replace(/^consulta\s*[—–-]\s*/i, "").trim();
  const name = (strippedName || rawSummary || "Evento Google Calendar").slice(0, 120);

  const rawNotes = (event.description ?? "").trim();
  const notes = rawNotes.length > 0 ? rawNotes.slice(0, 500) : null;

  return {
    googleEventId: event.id,
    cancelled: false,
    psiquiaAppointmentId,
    name,
    date: startDate,
    durationMinutes,
    meetLink: extractGoogleMeetLink(event),
    notes,
  };
}
