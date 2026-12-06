export const CONFIRMATION_STATUSES = [
  "PENDING",
  "REMINDER_SENT",
  "CONFIRMED",
  "CANCELLED",
  "RESCHEDULE_REQUESTED",
] as const;

export type ConfirmationStatus = (typeof CONFIRMATION_STATUSES)[number];

export function normalizeConfirmationStatus(
  raw: string | null | undefined
): ConfirmationStatus {
  const upper = (raw ?? "").trim().toUpperCase();
  if ((CONFIRMATION_STATUSES as readonly string[]).includes(upper)) {
    return upper as ConfirmationStatus;
  }
  return "PENDING";
}

export function formatConfirmationStatusLabel(
  status: ConfirmationStatus
): string {
  switch (status) {
    case "CONFIRMED":
      return "Confirmado";
    case "REMINDER_SENT":
      return "Lembrete enviado";
    case "CANCELLED":
      return "Cancelado";
    case "RESCHEDULE_REQUESTED":
      return "Remarcação";
    default:
      return "Pendente";
  }
}
