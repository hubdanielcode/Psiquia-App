import { normalizeConfirmationStatus, type ConfirmationStatus } from "@/modules/appointments/domain/confirmation-status";

/**
 * Serialized appointment representation shared across appointments, patients,
 * and client UI components.
 */
export interface AppointmentDTO {
  id: string;
  name: string;
  date: string; // ISO string representing exact UTC-3 instant
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  confirmationStatus: ConfirmationStatus;
  reminderSentAt: string | null;
  googleEventId: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  patientId: string | null;
  seriesId: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppointmentSerializableRow {
  id: string;
  name: string;
  date: Date;
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  confirmationStatus?: string | null;
  reminderSentAt?: Date | null;
  googleEventId?: string | null;
  meetLink?: string | null;
  whatsappCallLink?: string | null;
  patientId: string | null;
  seriesId: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Maps a Prisma appointment row into a browser-safe {@link AppointmentDTO}.
 * Single source of truth used by both `appointments` and `patients`.
 */
export function serializeAppointment(row: AppointmentSerializableRow): AppointmentDTO {
  return {
    id: row.id,
    name: row.name,
    date: row.date.toISOString(),
    durationMinutes: row.durationMinutes,
    isPaid: row.isPaid,
    priceCents: row.priceCents,
    phone: row.phone,
    notes: row.notes,
    confirmationStatus: normalizeConfirmationStatus(row.confirmationStatus),
    reminderSentAt: row.reminderSentAt ? row.reminderSentAt.toISOString() : null,
    googleEventId: row.googleEventId ?? null,
    meetLink: row.meetLink ?? null,
    whatsappCallLink: row.whatsappCallLink ?? null,
    patientId: row.patientId,
    seriesId: row.seriesId,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}
