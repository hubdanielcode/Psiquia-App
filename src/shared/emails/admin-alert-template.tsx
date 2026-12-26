import * as React from "react";
import { Section, Text } from "@react-email/components";
import { PsiquiaEmailLayout } from "@/shared/emails/email-layout";

export interface AdminAlertTemplateProps {
  subject: string;
  lines: string[];
  actionUrl?: string;
}

export function AdminAlertTemplate({
  subject,
  lines,
  actionUrl,
}: AdminAlertTemplateProps) {
  return (
    <PsiquiaEmailLayout
      previewText={subject}
      heading={subject}
      ctaLabel={actionUrl ? "Abrir painel administrativo" : undefined}
      ctaUrl={actionUrl}
    >
      <Text style={paragraphStyle}>
        Um evento operacional exige atenção da administração do <strong>Psiquia</strong>:
      </Text>
      <Section style={alertBoxStyle}>
        {lines.map((line, index) => (
          <Text key={index} style={alertLineStyle}>
            {line}
          </Text>
        ))}
      </Section>
    </PsiquiaEmailLayout>
  );
}

const paragraphStyle: React.CSSProperties = {
  color: "#0F1D3A",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 12px 0",
};

const alertBoxStyle: React.CSSProperties = {
  backgroundColor: "#FEF2F2",
  border: "1px solid #FECACA",
  borderRadius: "10px",
  padding: "12px 16px",
  margin: "12px 0",
};

const alertLineStyle: React.CSSProperties = {
  color: "#991B1B",
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 6px 0",
};
