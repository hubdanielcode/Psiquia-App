import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatCPF } from "@/modules/clinical/domain/clinic-utils";
import { formatDateDDMMYY, formatHourUTC3 } from "@/shared/datetime/date-utils";

export interface ExportPatientRecord {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  cpf: string | null;
  defaultPriceCents: number | null;
  packageCredits: number;
  packageTotal: number;
  notes: string | null;
  createdAt: string;
}

export interface ExportAppointmentRecord {
  id: string;
  patientId: string | null;
  name: string;
  date: string;
  dateUTC3: string;
  hourUTC3: string;
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  priceBRL: string | null;
  confirmationStatus: string;
  phone: string | null;
  meetLink: string | null;
  notes: string | null;
}

export interface ExportClinicalNoteRecord {
  id: string;
  patientId: string;
  patientName: string;
  appointmentId: string | null;
  sessionDate: string;
  sessionDateUTC3: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface ExportClinicalDocumentRecord {
  id: string;
  patientId: string;
  patientName: string;
  appointmentId: string | null;
  documentType: string;
  documentCode: string;
  status: string;
  title: string;
  sessionDate: string;
  sessionDateUTC3: string;
  issuedAt: string;
  revokedAt: string | null;
  payload: string;
}

export interface FullAccountExportPayload {
  schemaVersion: "1.0";
  exportedAt: string;
  timezone: "America/Sao_Paulo (UTC-3)";
  account: {
    name: string | null;
    email: string;
    clinicName: string | null;
    professionalTitle: string | null;
    professionalRegistry: string | null;
    professionalCpf: string | null;
    bookingSlug: string | null;
    pixKey: string | null;
    whatsappNeutralCopy: boolean;
  };
  totals: {
    patients: number;
    appointments: number;
    clinicalNotes: number;
    clinicalDocuments?: number;
    blockedSlots: number;
  };
  patients: ExportPatientRecord[];
  appointments: ExportAppointmentRecord[];
  clinicalNotes: ExportClinicalNoteRecord[];
  clinicalDocuments?: ExportClinicalDocumentRecord[];
  blockedSlots: Array<{
    id: string;
    title: string;
    dayOfWeek: number | null;
    dateIso: string | null;
    startMinutes: number;
    endMinutes: number;
  }>;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection: Excel/Sheets execute cells that start with
  // = + - @ TAB or CR, so any of those leading characters gets an apostrophe guard.
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[;"\r\n,]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Formats a full account backup payload as pretty-printed UTF-8 JSON (anti-lock-in guarantee).
 *
 * @param payload - Aggregated account export data including patients, appointments, and decrypted clinical notes.
 * @returns Pretty-printed UTF-8 JSON string of the backup payload.
 */
export function buildAccountExportJson(payload: FullAccountExportPayload): string {
  return JSON.stringify(payload, null, 2);
}

/**
 * Formats all patients, appointments, and decrypted clinical notes into a single
 * UTF-8 BOM semicolon-delimited CSV compatible with Excel PT-BR and Google Sheets.
 *
 * @param payload - Aggregated account export data to flatten into CSV rows.
 * @returns UTF-8 BOM semicolon-delimited CSV string with CRLF line endings.
 */
export function buildAccountExportCsv(payload: FullAccountExportPayload): string {
  const lines: string[] = [];

  lines.push(
    [
      "Tipo",
      "ID",
      "Paciente",
      "Data",
      "Horário",
      "Duração (min)",
      "Valor (R$)",
      "Status Pagamento / Créditos",
      "Confirmação",
      "Telefone / E-mail / CPF",
      "Título / Observações / Evolução",
    ].join(";")
  );

  for (const p of payload.patients) {
    const contact = [
      p.phone ? `Tel: ${p.phone}` : null,
      p.email ? `Email: ${p.email}` : null,
      p.cpf ? `CPF: ${formatCPF(p.cpf)}` : null,
    ]
      .filter(Boolean)
      .join(" | ");

    lines.push(
      [
        "PACIENTE",
        p.id,
        p.name,
        formatDateDDMMYY(new Date(p.createdAt)),
        "",
        "",
        typeof p.defaultPriceCents === "number" ? formatBRL(p.defaultPriceCents) : "",
        `Pacote: ${p.packageCredits}/${p.packageTotal}`,
        "",
        contact,
        p.notes ?? "",
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  for (const a of payload.appointments) {
    lines.push(
      [
        "AGENDAMENTO",
        a.id,
        a.name,
        a.dateUTC3,
        a.hourUTC3,
        a.durationMinutes,
        a.priceBRL ?? "",
        a.isPaid ? "Pago" : "Pendente",
        a.confirmationStatus,
        a.phone ?? "",
        [a.notes, a.meetLink ? `Meet: ${a.meetLink}` : null]
          .filter(Boolean)
          .join(" | "),
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  for (const n of payload.clinicalNotes) {
    lines.push(
      [
        "PRONTUARIO",
        n.id,
        n.patientName,
        n.sessionDateUTC3,
        formatHourUTC3(new Date(n.sessionDate)),
        "",
        "",
        "Criptografado em repouso (AES-256-GCM)",
        "",
        "",
        `${n.title}: ${n.content}`,
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  for (const d of payload.clinicalDocuments ?? []) {
    lines.push(
      [
        "DOCUMENTO_CLINICO",
        d.id,
        d.patientName,
        d.sessionDateUTC3,
        formatHourUTC3(new Date(d.sessionDate)),
        "",
        "",
        `${d.documentType} (${d.status})`,
        d.documentCode,
        "",
        `${d.title}: ${d.payload}`,
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  // UTF-8 BOM for clean PT-BR accents in Microsoft Excel
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
