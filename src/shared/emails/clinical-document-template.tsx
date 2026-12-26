import * as React from "react";
import { Section, Text } from "@react-email/components";
import { PsiquiaEmailLayout } from "@/shared/emails/email-layout";

export interface ClinicalDocumentTemplateProps {
  patientFirstName: string;
  professionalName: string;
  professionalRegistry?: string | null;
  documentTypeLabel: string;
  documentCode: string;
  shareUrl: string;
  requiresCpfUnlock: boolean;
}

export function ClinicalDocumentTemplate({
  patientFirstName,
  professionalName,
  professionalRegistry,
  documentTypeLabel,
  documentCode,
  shareUrl,
  requiresCpfUnlock,
}: ClinicalDocumentTemplateProps) {
  return (
    <PsiquiaEmailLayout
      previewText={`${documentTypeLabel} disponível — emitido por ${professionalName}.`}
      heading={`${documentTypeLabel} disponível`}
      ctaLabel="Abrir documento com segurança"
      ctaUrl={shareUrl}
    >
      <Text style={paragraphStyle}>Olá, {patientFirstName}!</Text>
      <Text style={paragraphStyle}>
        <strong>{professionalName}</strong>
        {professionalRegistry ? ` (${professionalRegistry})` : ""} emitiu um documento para você
        pelo <strong>Psiquia</strong>:
      </Text>
      <Section style={infoBoxStyle}>
        <Text style={infoLineStyle}>
          <strong>Documento:</strong> {documentTypeLabel}
        </Text>
        <Text style={infoLineStyle}>
          <strong>Código de validação:</strong> {documentCode}
        </Text>
      </Section>
      {requiresCpfUnlock && (
        <Text style={mutedStyle}>
          Para sua privacidade, o acesso ao conteúdo solicita os <strong>4 últimos dígitos do seu CPF</strong>.
        </Text>
      )}
    </PsiquiaEmailLayout>
  );
}

const paragraphStyle: React.CSSProperties = {
  color: "#0F1D3A",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 12px 0",
};

const infoBoxStyle: React.CSSProperties = {
  backgroundColor: "#F5F8FD",
  border: "1px solid #DFE6F2",
  borderRadius: "10px",
  padding: "12px 16px",
  margin: "12px 0",
};

const infoLineStyle: React.CSSProperties = {
  color: "#0F1D3A",
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 4px 0",
};

const mutedStyle: React.CSSProperties = {
  color: "#51607A",
  fontSize: "13px",
  lineHeight: "20px",
  margin: "8px 0 0 0",
};
