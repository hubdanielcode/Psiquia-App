import type { Metadata } from "next";
import { lookupPublicDocumentVerificationAction } from "@/actions/document-verification";
import { DocumentVerificationClient } from "@/components/documents/document-verification-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Autenticidade de Documento | Psiquia",
  description:
    "Confirme a autenticidade e a integridade SHA-256 de um documento psicológico emitido via Psiquia.",
};

interface ValidateDocumentCodePageProps {
  params: Promise<{ code: string }>;
}

export default async function ValidateDocumentCodePage({ params }: ValidateDocumentCodePageProps) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code || "").trim().toUpperCase();
  const res = decodedCode ? await lookupPublicDocumentVerificationAction(decodedCode) : null;

  return (
    <DocumentVerificationClient
      initialCode={decodedCode}
      initialResult={
        res
          ? res.success && res.data
            ? { found: true, data: res.data, message: res.message }
            : { found: false, message: res.message }
          : null
      }
    />
  );
}
