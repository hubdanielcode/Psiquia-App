import * as React from "react";
import { Text } from "@react-email/components";
import { PsiquiaEmailLayout } from "@/shared/emails/email-layout";

export interface PixExpirationTemplateProps {
  firstName: string;
  planLabel: string;
  expirationDateFormatted: string;
  billingUrl: string;
}

export function PixExpirationTemplate({
  firstName,
  planLabel,
  expirationDateFormatted,
  billingUrl,
}: PixExpirationTemplateProps) {
  return (
    <PsiquiaEmailLayout
      previewText={`Seu plano ${planLabel} via Pix vence em ${expirationDateFormatted}.`}
      heading="Aviso de vencimento do seu plano"
      ctaLabel="Renovar plano via Pix"
      ctaUrl={billingUrl}
    >
      <Text style={paragraphStyle}>Olá, {firstName}!</Text>
      <Text style={paragraphStyle}>
        Seu plano <strong>{planLabel}</strong> contratado via Pix avulso vence em{" "}
        <strong>{expirationDateFormatted}</strong>.
      </Text>
      <Text style={paragraphStyle}>
        Como o Pix não possui renovação automática, você pode gerar um novo QR Code antes do
        vencimento para manter seus recursos ativos sem interrupção.
      </Text>
      <Text style={mutedStyle}>
        Se você não renovar até a data de vencimento, sua conta retorna automaticamente ao Plano
        Gratuito, sem perda dos seus agendamentos já salvos.
      </Text>
    </PsiquiaEmailLayout>
  );
}

const paragraphStyle: React.CSSProperties = {
  color: "#0F1D3A",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 12px 0",
};

const mutedStyle: React.CSSProperties = {
  color: "#51607A",
  fontSize: "13px",
  lineHeight: "20px",
  margin: "12px 0 0 0",
};
