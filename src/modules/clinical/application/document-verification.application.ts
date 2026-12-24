import { prisma } from "@/shared/database/prisma";
import {
  CLINICAL_DOCUMENT_TYPE_META,
  type ClinicalDocumentType,
} from "@/modules/clinical/domain/clinical-documents";
import { verifySha256Match } from "@/modules/clinical/infrastructure/document-security";
import {
  computeStoredClinicalDocumentFingerprint,
  renderStoredClinicalDocumentPdfWithIntegrity,
  resolvePatientCpfWithUserFallback,
  withProfessionalCpfFallback,
} from "@/modules/clinical/infrastructure/clinical-documents-pdf.server";
import { formatCrpRegistryLabel } from "@/modules/directory/domain/crp-validation";
import { formatDateDDMMYY, getUTC3Parts } from "@/shared/datetime/date-utils";
import type { ActionResult } from "@/shared/contracts/action-result";

/**
 * Strictly non-sensitive public authenticity metadata returned by `/validar/[code]`.
 * Never exposes patient name, patient CPF, clinical text, or professional private contact data.
 */
export interface PublicDocumentVerificationDTO {
  status: "VALID" | "REVOKED";
  documentCode: string;
  documentTypeLabel: string;
  cfpArticle: string;
  professionalName: string;
  professionalRegistry: string | null;
  issuedAtFormatted: string;
  revokedAtFormatted: string | null;
  shortFingerprint: string;
}

function formatDateTimeUTC3(date: Date): string {
  const datePart = formatDateDDMMYY(date);
  const parts = getUTC3Parts(date);
  const hh = String(parts.hour).padStart(2, "0");
  const mm = String(parts.minute).padStart(2, "0");
  return `${datePart} às ${hh}:${mm} (Brasília)`;
}

async function fetchStoredDocumentByCode(normalizedCode: string) {
  return prisma.clinicalDocument.findFirst({
    where: { documentCode: normalizedCode },
    include: {
      patient: {
        select: {
          name: true,
          cpf: true,
          email: true,
        },
      },
      user: {
        select: {
          name: true,
          cpf: true,
          scheduleConfig: {
            select: {
              clinicName: true,
              professionalTitle: true,
              crpCode: true,
              professionalRegistry: true,
              professionalCpf: true,
              city: true,
              state: true,
            },
          },
        },
      },
    },
  });
}

export async function lookupPublicDocumentVerificationByCode(
  normalizedCode: string
): Promise<ActionResult<PublicDocumentVerificationDTO>> {
  const doc = await fetchStoredDocumentByCode(normalizedCode);
  if (!doc) {
    return {
      success: false,
      message: "Nenhum documento encontrado com este código de autenticidade.",
    };
  }

  const configRow = withProfessionalCpfFallback(doc.user.scheduleConfig, doc.user.cpf);
  const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(doc.patient);
  const { shortFingerprint } = computeStoredClinicalDocumentFingerprint(
    {
      ...doc,
      patient: {
        name: doc.patient.name,
        cpf: resolvedPatientCpf,
      },
    },
    configRow,
    doc.user.name ?? "Psicólogo(a)"
  );

  const meta =
    CLINICAL_DOCUMENT_TYPE_META[doc.documentType as ClinicalDocumentType] ??
    CLINICAL_DOCUMENT_TYPE_META.DECLARATION;

  const registry = configRow?.crpCode
    ? formatCrpRegistryLabel(configRow.crpCode)
    : configRow?.professionalRegistry ?? null;
  const professionalName = configRow?.clinicName || doc.user.name || "Psicólogo(a)";
  const isRevoked = doc.status === "REVOKED" || Boolean(doc.revokedAt);

  return {
    success: true,
    message: isRevoked
      ? "Documento localizado, porém foi revogado pelo profissional emissor."
      : "Documento autêntico emitido pela plataforma Psiquia.",
    data: {
      status: isRevoked ? "REVOKED" : "VALID",
      documentCode: doc.documentCode,
      documentTypeLabel: meta.label,
      cfpArticle: meta.cfpReference,
      professionalName,
      professionalRegistry: registry,
      issuedAtFormatted: formatDateTimeUTC3(doc.issuedAt),
      revokedAtFormatted: doc.revokedAt ? formatDateTimeUTC3(doc.revokedAt) : null,
      shortFingerprint,
    },
  };
}

export async function verifyClinicalDocumentPdfHashByCode(
  normalizedCode: string,
  normalizedHash: string
): Promise<ActionResult<{ matched: boolean; status: "VALID" | "REVOKED" }>> {
  const doc = await fetchStoredDocumentByCode(normalizedCode);
  if (!doc) {
    return {
      success: false,
      message: "Documento não encontrado para validação de integridade.",
    };
  }

  const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(doc.patient);
  const rendered = renderStoredClinicalDocumentPdfWithIntegrity(
    {
      ...doc,
      patient: {
        name: doc.patient.name,
        cpf: resolvedPatientCpf,
      },
    },
    withProfessionalCpfFallback(doc.user.scheduleConfig, doc.user.cpf),
    doc.user.name ?? "Psicólogo(a)"
  );

  const matched = verifySha256Match(rendered.pdfSha256, normalizedHash);
  const isRevoked = doc.status === "REVOKED" || Boolean(doc.revokedAt);

  return {
    success: true,
    message: matched
      ? isRevoked
        ? "O arquivo PDF é idêntico ao emitido originalmente, porém o documento foi revogado pelo profissional."
        : "Integridade confirmada! O arquivo PDF é 100% idêntico ao documento original emitido pelo profissional."
      : "Atenção: o hash deste arquivo PDF NÃO corresponde ao documento original emitido. O arquivo pode ter sido editado ou pertencer a outro código.",
    data: {
      matched,
      status: isRevoked ? "REVOKED" : "VALID",
    },
  };
}
