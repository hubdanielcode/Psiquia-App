import type { Metadata } from "next";
import { prisma } from "@/shared/database/prisma";
import { formatCrpRegistryLabel } from "@/modules/directory/domain/crp-validation";
import { CLINICAL_DOCUMENT_TYPE_META, type ClinicalDocumentType } from "@/modules/clinical/domain/clinical-documents";
import { hashDocumentShareToken } from "@/modules/clinical/infrastructure/document-security";
import { resolvePatientCpfWithUserFallback } from "@/modules/clinical/infrastructure/clinical-documents-pdf.server";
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
    select: {
      status: true,
      revokedAt: true,
      shareExpiresAt: true,
      patient: { select: { cpf: true, email: true } },
    },
  });

  if (!doc || doc.status === "REVOKED" || doc.revokedAt) {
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

  const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(doc.patient);
  const requiresCpfCheck = Boolean(resolvedPatientCpf && resolvedPatientCpf.replace(/\D/g, "").length === 11);

  if (!requiresCpfCheck) {
    return (
      <PublicDocumentViewer
        token={token}
        requiresCpfCheck={false}
        initialError="Este documento exige CPF cadastrado no perfil do paciente para acesso via link público. Solicite ao psicólogo ou acesse pelo Portal do Paciente."
      />
    );
  }

  return <PublicDocumentViewer token={token} requiresCpfCheck={true} />;
}
