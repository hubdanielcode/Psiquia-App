/**
 * Closed set of codes stored in `WhatsAppReminderLog.errorMessage` and returned by
 * the Meta WhatsApp Cloud API sender. Provider text is never persisted or shown.
 */
export const WHATSAPP_ERROR_CODES = [
  "WHATSAPP_NOT_CONFIGURED",
  "PROVIDER_REJECTED",
  "PROVIDER_RATE_LIMITED",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "UNKNOWN",
] as const;

export type WhatsAppErrorCode = (typeof WHATSAPP_ERROR_CODES)[number];

const WHATSAPP_ERROR_TEXT: Record<WhatsAppErrorCode, string> = {
  WHATSAPP_NOT_CONFIGURED: "O envio automático de WhatsApp não está configurado.",
  PROVIDER_REJECTED: "O WhatsApp não aceitou esta mensagem. Confira o número do paciente.",
  PROVIDER_RATE_LIMITED: "O WhatsApp pediu uma pausa. Tentaremos novamente em instantes.",
  PROVIDER_TIMEOUT: "O WhatsApp demorou para responder. Tentaremos novamente em instantes.",
  PROVIDER_UNAVAILABLE: "O WhatsApp está indisponível no momento. Tentaremos novamente em instantes.",
  UNKNOWN: "Não foi possível enviar a mensagem de WhatsApp.",
};

/**
 * Classifies a failed Meta send into a code from `WHATSAPP_ERROR_CODES`.
 *
 * @param status - The HTTP status returned by the Graph API, or `null` when no response arrived.
 * @param error - The value caught while talking to Meta, when applicable.
 * @returns A closed error code suitable for storage or display mapping.
 */
export function classifyMetaSendError(status: number | null, error?: unknown): WhatsAppErrorCode {
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "PROVIDER_TIMEOUT";
  }
  if (status === 429) return "PROVIDER_RATE_LIMITED";
  if (typeof status === "number" && status >= 500) return "PROVIDER_UNAVAILABLE";
  if (typeof status === "number" && status >= 400) return "PROVIDER_REJECTED";
  if (status === null && error) return "PROVIDER_UNAVAILABLE";
  return "UNKNOWN";
}

/**
 * Translates a stored WhatsApp error code into PT-BR text for the interface.
 *
 * @param code - A value previously stored in `WhatsAppReminderLog.errorMessage`.
 * @returns The PT-BR message, or `null` when there is no stored failure.
 */
export function whatsappErrorText(code: string | null | undefined): string | null {
  if (!code) return null;
  return WHATSAPP_ERROR_TEXT[code as WhatsAppErrorCode] ?? WHATSAPP_ERROR_TEXT.UNKNOWN;
}
