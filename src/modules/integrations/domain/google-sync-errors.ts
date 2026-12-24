/** Closed set of codes stored in `GoogleCalendarIntegration.lastSyncError`. */
export const GOOGLE_SYNC_ERROR_CODES = [
  "GOOGLE_AUTH_REVOKED",
  "GOOGLE_FORBIDDEN",
  "GOOGLE_RATE_LIMITED",
  "PROVIDER_TIMEOUT",
  "UNKNOWN",
] as const;

export type GoogleSyncErrorCode = (typeof GOOGLE_SYNC_ERROR_CODES)[number];

/**
 * Maps a sync failure to the code stored in the integration row.
 * The code is a closed value; provider messages are never persisted.
 *
 * @param error - The value caught while talking to Google.
 * @returns A code from `GOOGLE_SYNC_ERROR_CODES`.
 */
export function classifyGoogleSyncError(error: unknown): GoogleSyncErrorCode {
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "PROVIDER_TIMEOUT";
  }

  const status = (error as { status?: unknown } | null)?.status;
  if (status === 401) return "GOOGLE_AUTH_REVOKED";
  if (status === 403) return "GOOGLE_FORBIDDEN";
  if (status === 429) return "GOOGLE_RATE_LIMITED";

  return "UNKNOWN";
}

const GOOGLE_SYNC_ERROR_TEXT: Record<GoogleSyncErrorCode, string> = {
  GOOGLE_AUTH_REVOKED: "O acesso ao Google foi revogado. Conecte sua conta novamente.",
  GOOGLE_FORBIDDEN: "O Google não permitiu esta operação. Confira as permissões da conta conectada.",
  GOOGLE_RATE_LIMITED: "O Google pediu uma pausa. Tentaremos novamente em instantes.",
  PROVIDER_TIMEOUT: "O Google demorou para responder. Tentaremos novamente em instantes.",
  UNKNOWN: "Não foi possível sincronizar com o Google Agenda.",
};

/**
 * Translates a stored sync error code into PT-BR text for the interface.
 *
 * @param code - A value previously stored in `lastSyncError`.
 * @returns The PT-BR message, or `null` when there is no stored failure.
 */
export function googleSyncErrorText(code: string | null | undefined): string | null {
  if (!code) return null;
  return GOOGLE_SYNC_ERROR_TEXT[code as GoogleSyncErrorCode] ?? GOOGLE_SYNC_ERROR_TEXT.UNKNOWN;
}
