import type { Metadata } from "next";
import { DocumentVerificationClient } from "@/components/documents/document-verification-client";

export const metadata: Metadata = {
  title: "Validar Documento Psicológico | Psiquia",
  description:
    "Verifique a autenticidade e integridade SHA-256 de declarações, atestados e laudos psicológicos emitidos pela plataforma Psiquia.",
};

export default function ValidateDocumentIndexPage() {
  return <DocumentVerificationClient />;
}
