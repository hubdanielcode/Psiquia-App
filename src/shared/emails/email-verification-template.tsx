import * as React from "react";
import { Text } from "@react-email/components";
import { PsiquiaEmailLayout } from "@/shared/emails/email-layout";

export interface EmailVerificationTemplateProps {
  firstName: string;
  verifyUrl: string;
}

export function EmailVerificationTemplate({
  firstName,
  verifyUrl,
}: EmailVerificationTemplateProps) {
  return (
    <PsiquiaEmailLayout
      previewText="Confirme seu e-mail para ativar sua conta no Psiquia."
      heading="Confirme seu e-mail"
      ctaLabel="Confirmar meu e-mail"
      ctaUrl={verifyUrl}
    >
      <Text style={paragraphStyle}>Olá, {firstName}!</Text>
      <Text style={paragraphStyle}>
        Recebemos seu cadastro no <strong>Psiquia</strong>. Para ativar sua conta com segurança,
        confirme seu endereço de e-mail clicando no botão abaixo (válido por 24 horas):
      </Text>
      <Text style={mutedStyle}>
        Se você não criou uma conta no Psiquia, pode ignorar este e-mail com segurança.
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
