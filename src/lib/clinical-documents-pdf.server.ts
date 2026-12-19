import "server-only";
import { prisma } from "@/lib/prisma";
import { decryptClinicalText } from "@/lib/clinical-crypto";
import { generateClinicalDocumentPdfBytes } from "@/lib/clinical-documents-pdf";
import {
  buildDocumentVerificationUrl,
  computeClinicalDocumentFingerprint,
  computeSha256Hex,
  formatShortFingerprint,
} from "@/lib/clinical-documents-security";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
import { getAppBaseUrl } from "@/lib/stripe";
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
 * Merges `User.cpf` as a fallback when `ClinicScheduleConfig.professionalCpf` is empty,
 * so official PDFs and receipts never show "Não informado" when the clinician already has a CPF on their account.
 */
export function withProfessionalCpfFallback(
  configRow: StoredClinicConfigForPdf | null,
  fallbackUserCpf: string | null | undefined,
): StoredClinicConfigForPdf | null {
  const resolvedCpf = configRow?.professionalCpf?.trim() || fallbackUserCpf?.trim() || null;
  if (!configRow) {
    if (!resolvedCpf) return null;
    return {
      clinicName: null,
      professionalTitle: null,
      crpCode: null,
      professionalRegistry: null,
      professionalCpf: resolvedCpf,
      city: null,
      state: null,
    };
  }
  return {
    ...configRow,
    professionalCpf: resolvedCpf,
  };
}

/**
 * Resolves a patient's CPF from their `Patient` record, falling back to a matching
 * `User` account by email when `patient.cpf` is empty.
 */
export async function resolvePatientCpfWithUserFallback(patient: {
  cpf: string | null;
  email?: string | null;
}): Promise<string | null> {
  if (patient.cpf?.trim()) return patient.cpf.trim();
  const normalizedEmail = patient.email?.trim().toLowerCase();
  if (!normalizedEmail) return null;
  const matchedUser = await prisma.user.findFirst({
    where: { email: { equals: normalizedEmail, mode: "insensitive" } },
    select: { cpf: true },
  });
  return matchedUser?.cpf?.trim() || null;
}

export interface RenderedClinicalDocumentWithIntegrity {
  pdfBytes: Buffer;
  /** Full 64-char SHA-256 of the exact deterministic PDF bytes. */
  pdfSha256: string;
  /** Full 64-char SHA-256 of the canonical immutable clinical document payload. */
  contentFingerprint: string;
  /** Short 16-hex grouped fingerprint printed inside the PDF authenticity seal. */
  shortFingerprint: string;
  /** Public verification URL embedded in the PDF QR Code. */
  verificationUrl: string;
}

/**
 * Computes only the canonical SHA-256 content fingerprint for a stored encrypted `ClinicalDocument`,
 * avoiding QR Code and PDF byte generation when only public verification metadata is needed.
 */
export function computeStoredClinicalDocumentFingerprint(
  doc: StoredClinicalDocumentForPdf,
  configRow: StoredClinicConfigForPdf | null,
  fallbackProfessionalName: string,
): { contentFingerprint: string; shortFingerprint: string } {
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
  const professionalName = configRow?.clinicName || fallbackProfessionalName || "Psicólogo(a)";

  const contentFingerprint = computeClinicalDocumentFingerprint({
    documentCode: doc.documentCode,
    documentType: doc.documentType,
    title: doc.title,
    professionalName,
    professionalRegistry: registry,
    professionalCpf: configRow?.professionalCpf ?? null,
    patientName: doc.patient.name,
    patientCpf: doc.patient.cpf ?? null,
    sessionDate: doc.sessionDate,
    issuedAt: doc.issuedAt,
    payload,
  });

  return {
    contentFingerprint,
    shortFingerprint: formatShortFingerprint(contentFingerprint),
  };
}

/**
 * Single server-side source of truth that decrypts an encrypted `ClinicalDocument`,
 * embeds its scannable QR Code + SHA-256 authenticity seal, and returns both the PDF
 * buffer and its cryptographic integrity hashes.
 */
export function renderStoredClinicalDocumentPdfWithIntegrity(
  doc: StoredClinicalDocumentForPdf,
  configRow: StoredClinicConfigForPdf | null,
  fallbackProfessionalName: string,
): RenderedClinicalDocumentWithIntegrity {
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
  const professionalName = configRow?.clinicName || fallbackProfessionalName || "Psicólogo(a)";
  const verificationUrl = buildDocumentVerificationUrl(doc.documentCode, getAppBaseUrl());

  const contentFingerprint = computeClinicalDocumentFingerprint({
    documentCode: doc.documentCode,
    documentType: doc.documentType,
    title: doc.title,
    professionalName,
    professionalRegistry: registry,
    professionalCpf: configRow?.professionalCpf ?? null,
    patientName: doc.patient.name,
    patientCpf: doc.patient.cpf ?? null,
    sessionDate: doc.sessionDate,
    issuedAt: doc.issuedAt,
    payload,
  });
  const shortFingerprint = formatShortFingerprint(contentFingerprint);

  const pdfBytes = generateClinicalDocumentPdfBytes({
    documentCode: doc.documentCode,
    documentType: doc.documentType as ClinicalDocumentType,
    title: doc.title,
    professionalName,
    professionalTitle: configRow?.professionalTitle ?? "Psicólogo(a)",
    professionalRegistry: registry,
    professionalCpf: configRow?.professionalCpf ?? null,
    cityState,
    patientName: doc.patient.name,
    patientCpf: doc.patient.cpf ?? null,
    sessionDate: doc.sessionDate,
    issuedAt: doc.issuedAt,
    payload,
    verificationUrl,
    authenticityFingerprint: shortFingerprint,
  });

  return {
    pdfBytes,
    pdfSha256: computeSha256Hex(pdfBytes),
    contentFingerprint,
    shortFingerprint,
    verificationUrl,
  };
}

/**
 * Renders the CFP nº 06/2019 PDF 1.4 buffer for a stored encrypted `ClinicalDocument`.
 */
export function renderStoredClinicalDocumentPdf(
  doc: StoredClinicalDocumentForPdf,
  configRow: StoredClinicConfigForPdf | null,
  fallbackProfessionalName: string,
): Buffer {
  return renderStoredClinicalDocumentPdfWithIntegrity(doc, configRow, fallbackProfessionalName).pdfBytes;
}
