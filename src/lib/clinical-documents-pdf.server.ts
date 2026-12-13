import "server-only";
import { decryptClinicalText } from "@/lib/clinical-crypto";
import { generateClinicalDocumentPdfBytes } from "@/lib/clinical-documents-pdf";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
import type { ClinicalDocumentPayload, ClinicalDocumentType } from "@/lib/clinical-documents";

export interface StoredClinicalDocumentForPdf {
  userId: string;
  patientId: string;
  documentCode: string;
  documentType: string;
  title: string;
  sessionDate: Date;
  issuedAt: Date;
  encryptedPayload: string;
  iv: string;
  authTag: string;
  patient: {
    name: string;
    cpf: string | null;
  };
}

export interface StoredClinicConfigForPdf {
  clinicName: string | null;
  professionalTitle: string | null;
  crpCode: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  city: string | null;
  state: string | null;
}

/**
 * Single server-side source of truth that decrypts an encrypted `ClinicalDocument`
 * and renders its CFP nº 06/2019 PDF 1.4 buffer.
 */
export function renderStoredClinicalDocumentPdf(
  doc: StoredClinicalDocumentForPdf,
  configRow: StoredClinicConfigForPdf | null,
  fallbackProfessionalName: string,
): Buffer {
  const decryptedJson = decryptClinicalText(
    {
      encryptedContent: doc.encryptedPayload,
      iv: doc.iv,
      authTag: doc.authTag,
    },
    `clinical-doc:${doc.userId}:${doc.patientId}`,
  );
  const payload = JSON.parse(decryptedJson) as ClinicalDocumentPayload;

  const registry = configRow?.crpCode
    ? formatCrpRegistryLabel(configRow.crpCode)
    : configRow?.professionalRegistry ?? null;
  const cityState =
    configRow?.city && configRow?.state
      ? `${configRow.city} - ${configRow.state}`
      : configRow?.city ?? null;

  return generateClinicalDocumentPdfBytes({
    documentCode: doc.documentCode,
    documentType: doc.documentType as ClinicalDocumentType,
    title: doc.title,
    professionalName: configRow?.clinicName || fallbackProfessionalName || "Psicólogo(a)",
    professionalTitle: configRow?.professionalTitle ?? "Psicólogo(a)",
    professionalRegistry: registry,
    professionalCpf: configRow?.professionalCpf ?? null,
    cityState,
    patientName: doc.patient.name,
    patientCpf: doc.patient.cpf ?? null,
    sessionDate: doc.sessionDate,
    issuedAt: doc.issuedAt,
    payload,
  });
}
