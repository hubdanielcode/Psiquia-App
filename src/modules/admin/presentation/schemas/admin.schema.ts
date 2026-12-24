import { z } from "zod";
import { LEAD_STATUSES, formatLeadStatusLabel, type LeadStatus } from "@/modules/directory/domain/directory-utils";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";

/**
 * Pure Zod schemas and CSV helpers for the Psiquia Admin Hub (`/admin`).
 */

export const adminSubscriptionOverrideSchema = z.object({
  userId: z.string().uuid("Identificador de usuário inválido."),
  action: z.enum(["GRANT_PRO", "GRANT_ULTRA", "REVOKE_PRO"]),
  durationDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).optional().default(365),
});

export type AdminSubscriptionOverrideInput = z.infer<typeof adminSubscriptionOverrideSchema>;

export const adminRevokeSessionSchema = z.object({
  userId: z.string().uuid("Identificador de usuário inválido."),
});

export type AdminRevokeSessionInput = z.infer<typeof adminRevokeSessionSchema>;

export const adminToggleDirectorySchema = z.object({
  userId: z.string().uuid("Identificador de usuário inválido."),
  directoryListed: z.boolean(),
});

export type AdminToggleDirectoryInput = z.infer<typeof adminToggleDirectorySchema>;

export const adminUpdateUserRoleSchema = z.object({
  userId: z.string().uuid("Identificador de usuário inválido."),
  role: z.enum(["PATIENT", "PROFESSIONAL", "ADMIN"], {
    errorMap: () => ({ message: "Selecione um perfil válido (Admin, Psicólogo ou Paciente)." }),
  }),
  crpCode: z.string().trim().max(24).optional().nullable(),
});

export type AdminUpdateUserRoleInput = z.infer<typeof adminUpdateUserRoleSchema>;

export const adminUpdateLeadStatusSchema = z.object({
  leadId: z.string().uuid("Identificador do lead inválido."),
  status: z.enum(LEAD_STATUSES, {
    errorMap: () => ({ message: "Selecione um status de comissão válido." }),
  }),
});

export type AdminUpdateLeadStatusInput = z.infer<typeof adminUpdateLeadStatusSchema>;

/**
 * Neutralizes CSV formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) and escapes quotes.
 */
export function sanitizeAdminCsvCell(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  // Newlines are flattened because this cell is always wrapped in quotes; the guard
  // neutralizes spreadsheet formula injection (= + - @ TAB CR and a leading comma).
  const cleaned = str.replace(/\r?\n/g, " ").trim();
  const guarded = /^[=+\-@\t\r,]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export interface AdminLeadCsvRow {
  id: string;
  createdAt: Date | string;
  clinicianName: string;
  clinicianEmail: string;
  crpCode: string | null;
  source: string;
  sessionPriceCents: number;
  commissionPercent: number;
  commissionCents: number;
  status: LeadStatus;
}

function formatCentsPtBr(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/**
 * Builds a Brazilian Excel-compatible CSV (UTF-8 BOM + `;` delimiter) for Marketplace commissions.
 */
export function buildAdminLeadsCsv(rows: AdminLeadCsvRow[]): string {
  const headers = [
    "ID Lead",
    "Data (UTC-3)",
    "Profissional",
    "E-mail",
    "CRP",
    "Origem",
    "Valor Sessão (R$)",
    "Comissão (%)",
    "Comissão (R$)",
    "Status",
  ];

  const lines = [headers.map(sanitizeAdminCsvCell).join(";")];

  for (const row of rows) {
    const dateObj = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
    lines.push(
      [
        row.id,
        formatDateDDMMYY(dateObj),
        row.clinicianName,
        row.clinicianEmail,
        row.crpCode ?? "",
        row.source,
        formatCentsPtBr(row.sessionPriceCents),
        `${row.commissionPercent}%`,
        formatCentsPtBr(row.commissionCents),
        formatLeadStatusLabel(row.status),
      ]
        .map(sanitizeAdminCsvCell)
        .join(";")
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

