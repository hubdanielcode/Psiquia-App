export const CONFIRMATION_STATUSES = ["PENDING", "REMINDER_SENT", "CONFIRMED", "CANCELLED", "RESCHEDULE_REQUESTED"] as const;

export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

/**
 * Normalizes a stored confirmation status to the closed enum.
 *
 * @param raw - The stored value, possibly in a different case or empty.
 * @returns A known status, or `PENDING` when the value is missing or unknown.
 */
export function normalizeConfirmationStatus(raw: string | null | undefined): ConfirmationStatus {
  const upper = (raw ?? "").trim().toUpperCase();
  if ((CONFIRMATION_STATUSES as readonly string[]).includes(upper)) {
    return upper as ConfirmationStatus;
  }
  return "PENDING";
}

/**
 * Translates a confirmation status to a PT-BR label for the interface.
 *
 * @param status - The normalized confirmation status.
 * @returns The PT-BR label.
 */
export function formatConfirmationStatusLabel(status: ConfirmationStatus): string {
  switch (status) {
    case "CONFIRMED":
      return "Confirmado";
    case "REMINDER_SENT":
      return "Lembrete enviado";
    case "CANCELLED":
      return "Cancelado";
    case "RESCHEDULE_REQUESTED":
      return "Reagendação";
    default:
      return "Pendente";
  }
}
