import type { AppointmentDTO } from "@/shared/contracts/appointments.dto";

export interface PatientDTO {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  cpf: string | null;
  defaultPriceCents: number | null;
  packageCredits: number;
  packageTotal: number;
  notes: string | null;
  appointmentCount: number;
  unpaidCount: number;
  created_at: string;
  updated_at: string;
}

export interface PatientHistoryDTO {
  patient: PatientDTO;
  appointments: AppointmentDTO[];
}

export interface PatientSerializableRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  cpf: string | null;
  defaultPriceCents: number | null;
  packageCredits: number;
  packageTotal: number;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Pure mapper converting a Prisma `Patient` row into a browser-safe {@link PatientDTO}.
 */
export function serializePatient(
  row: PatientSerializableRow,
  stats?: { appointmentCount: number; unpaidCount: number },
): PatientDTO {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    cpf: row.cpf,
    defaultPriceCents: row.defaultPriceCents,
    packageCredits: row.packageCredits,
    packageTotal: row.packageTotal,
    notes: row.notes,
    appointmentCount: stats?.appointmentCount ?? 0,
    unpaidCount: stats?.unpaidCount ?? 0,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}
