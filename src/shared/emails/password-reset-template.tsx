import * as React from "react";
import { Text } from "@react-email/components";
import { PsiquiaEmailLayout } from "@/shared/emails/email-layout";

export interface PasswordResetTemplateProps {
  firstName: string;
  resetUrl: string;
}

export function PasswordResetTemplate({
  firstName,
  resetUrl,
}: PasswordResetTemplateProps) {
  return (
    <PsiquiaEmailLayout
      previewText="Link para redefinir sua senha no Psiquia (válido por 1 hora)."
      heading="Redefinição de senha"
      ctaLabel="Redefinir minha senha"
      ctaUrl={resetUrl}
    >
      <Text style={paragraphStyle}>Olá, {firstName}!</Text>
      <Text style={paragraphStyle}>
        Recebemos uma solicitação para redefinir a senha da sua conta no <strong>Psiquia</strong>.
        Use o botão abaixo para criar uma nova senha (válido por 1 hora):
      </Text>
      <Text style={mutedStyle}>
        Se você não solicitou esta alteração, pode ignorar este e-mail com segurança — sua senha
        atual permanecerá inalterada.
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
