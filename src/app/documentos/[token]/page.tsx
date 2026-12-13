import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
import { CLINICAL_DOCUMENT_TYPE_META, type ClinicalDocumentType } from "@/lib/clinical-documents";
import { hashDocumentShareToken } from "@/lib/clinical-documents-security";
import { PublicDocumentViewer } from "@/components/patients/public-document-viewer";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documento Psicológico | Psiquia",
  robots: { index: false, follow: false },
};

export default async function PublicClinicalDocumentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!token || token.trim().length < 20 || token.trim().length > 128) {
    return (
      <PublicDocumentViewer
        token={token ?? ""}
        requiresCpfCheck={false}
        initialError="Link de documento inválido."
      />
    );
  }

  const tokenHash = hashDocumentShareToken(token);
  const doc = await prisma.clinicalDocument.findUnique({
    where: { shareTokenHash: tokenHash },
    include: {
      user: { select: { name: true, email: true } },
      patient: { select: { name: true, cpf: true } },
    },
  });

  if (!doc || doc.status === "REVOKED") {
    return (
      <PublicDocumentViewer
        token={token}
        requiresCpfCheck={false}
        initialError="Este documento não está mais disponível ou foi revogado pelo profissional."
      />
    );
  }

  if (doc.shareExpiresAt && doc.shareExpiresAt.getTime() < Date.now()) {
    return (
      <PublicDocumentViewer
        token={token}
        requiresCpfCheck={false}
        initialError="Este link expirou. Solicite um novo envio ao seu psicólogo."
      />
    );
  }

  const requiresCpfCheck = Boolean(doc.patient.cpf && doc.patient.cpf.replace(/\D/g, "").length === 11);

  if (requiresCpfCheck) {
    return <PublicDocumentViewer token={token} requiresCpfCheck={true} />;
  }

  const configRow = await prisma.clinicScheduleConfig.findUnique({
    where: { userId: doc.userId },
  });
  const registry = configRow?.crpCode
    ? formatCrpRegistryLabel(configRow.crpCode)
    : configRow?.professionalRegistry ?? null;
  const docType = doc.documentType as ClinicalDocumentType;

  return (
    <PublicDocumentViewer
      token={token}
      requiresCpfCheck={false}
      initialMetadata={{
        documentCode: doc.documentCode,
        documentType: docType,
        documentTypeLabel: CLINICAL_DOCUMENT_TYPE_META[docType].label,
        cfpReference: CLINICAL_DOCUMENT_TYPE_META[docType].cfpReference,
        title: doc.title,
        patientName: doc.patient.name,
        professionalName: configRow?.clinicName || doc.user.name || doc.user.email || "Psicólogo(a)",
        professionalTitle: configRow?.professionalTitle ?? "Psicólogo(a)",
        professionalRegistry: registry,
        sessionDate: doc.sessionDate.toISOString(),
        issuedAt: doc.issuedAt.toISOString(),
      }}
    />
  );
}
