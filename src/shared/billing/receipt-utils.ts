/**
 * Formats the canonical 8-character uppercase receipt number for an appointment.
 * Single source of truth used by both the fiscal workspace and PDF receipt route.
 */
export function formatReceiptNumber(appointmentId: string): string {
  return appointmentId.slice(0, 8).toUpperCase();
}
