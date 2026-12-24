import "server-only";
import { decryptClinicalText } from "@/modules/clinical/infrastructure/clinical-crypto";
import { buildUTC3Date } from "@/shared/datetime/date-utils";
import { formatCrpRegistryLabel } from "@/modules/directory/domain/crp-validation";
import type {
  ClinicalDocumentChannel,
  ClinicalDocumentPayload,
  ClinicalDocumentStatus,
  ClinicalDocumentType,
} from "@/modules/clinical/domain/clinical-documents";

export interface ClinicalDocumentDeliveryLogDTO {
  id: string;
  channel: ClinicalDocumentChannel;
  recipient: string;
  status: string;
  created_at: string;
}

export interface ClinicalDocumentDTO {
  id: string;
  patientId: string;
  appointmentId: string | null;
  documentType: ClinicalDocumentType;
  documentCode: string;
  status: ClinicalDocumentStatus;
  title: string;
  sessionDate: string;
  issuedAt: string;
  sentAt: string | null;
  revokedAt: string | null;
  shareExpiresAt: string | null;
  payload: ClinicalDocumentPayload | null;
  /**
   * `true` when the stored payload could not be decrypted or parsed with the current key.
   * The document stays listed with its non-sensitive metadata so the rest of the list remains usable.
   */
  decryptionFailed?: boolean;
  deliveryLogs: ClinicalDocumentDeliveryLogDTO[];
}

export interface CreatedClinicalDocumentResult {
  document: ClinicalDocumentDTO;
  shareUrl: string;
  whatsappCloudConfigured: boolean;
}

export interface SendClinicalDocumentResult {
  channel: "WHATSAPP_LINK" | "WHATSAPP_CLOUD" | "EMAIL";
  whatsappUrl?: string;
  shareUrl: string;
  sentAt: string;
}

export function parseIsoDateToUTC3Noon(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return buildUTC3Date(y, m - 1, d, 12, 0);
}

export function documentAad(userId: string, patientId: string): string {
  return `clinical-doc:${userId}:${patientId}`;
}

export function decryptDocumentPayload(
  row: { encryptedPayload: string; iv: string; authTag: string },
  userId: string,
  patientId: string,
): ClinicalDocumentPayload {
  const raw = decryptClinicalText(
    {
      encryptedContent: row.encryptedPayload,
      iv: row.iv,
      authTag: row.authTag,
    },
    documentAad(userId, patientId),
  );
  return JSON.parse(raw) as ClinicalDocumentPayload;
}

export function resolveProfessionalDisplay(
  user: { name: string | null; email: string | null } | null,
  config: {
    clinicName: string | null;
    crpCode: string | null;
    professionalRegistry: string | null;
  } | null,
): { name: string; registry: string | null } {
  const name =
    config?.clinicName?.trim() ||
    user?.name?.trim() ||
    user?.email?.trim() ||
    "Psicólogo(a)";
  const registry = config?.crpCode
    ? formatCrpRegistryLabel(config.crpCode)
    : config?.professionalRegistry?.trim() || null;
  return { name, registry };
}
