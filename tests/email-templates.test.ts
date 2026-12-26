import assert from "node:assert/strict";
import test from "node:test";
import * as React from "react";
import { render } from "@react-email/render";
import { AdminAlertTemplate } from "@/shared/emails/admin-alert-template";
import { ClinicalDocumentTemplate } from "@/shared/emails/clinical-document-template";
import { EmailVerificationTemplate } from "@/shared/emails/email-verification-template";
import { PasswordResetTemplate } from "@/shared/emails/password-reset-template";
import { PixExpirationTemplate } from "@/shared/emails/pix-expiration-template";

test("all React Email templates render oficial CID logo, suporte@agendapsiquia.com.br, and zero @psiquia.app or SVG/base64", async () => {
  const templates = [
    React.createElement(EmailVerificationTemplate, {
      firstName: "Daniel",
      verifyUrl: "https://agendapsiquia.com.br/verificar-email?token=abc",
    }),
    React.createElement(PasswordResetTemplate, {
      firstName: "Daniel",
      resetUrl: "https://agendapsiquia.com.br/recuperar-senha?token=abc",
    }),
    React.createElement(ClinicalDocumentTemplate, {
      patientFirstName: "Daniel",
      professionalName: "Dra. Ana Silva",
      professionalRegistry: "CRP 06/123456",
      documentTypeLabel: "Atestado Psicológico",
      documentCode: "PSI-001",
      shareUrl: "https://agendapsiquia.com.br/documentos/abc",
      requiresCpfUnlock: true,
    }),
    React.createElement(ClinicalDocumentTemplate, {
      patientFirstName: "Daniel",
      professionalName: "Dra. Ana Silva",
      professionalRegistry: "CRP 06/123456",
      documentTypeLabel: "Declaração de Comparecimento",
      documentCode: "PSI-002",
      shareUrl: "https://agendapsiquia.com.br/documentos/def",
      requiresCpfUnlock: false,
    }),
    React.createElement(PixExpirationTemplate, {
      firstName: "Daniel",
      planLabel: "Psiquia Pro (Mensal)",
      expirationDateFormatted: "30/12/26",
      billingUrl: "https://agendapsiquia.com.br/planos",
    }),
    React.createElement(AdminAlertTemplate, {
      subject: "Alerta operacional",
      lines: ["Linha 1", "Linha 2"],
    }),
  ];

  for (const el of templates) {
    const html = await render(el);
    assert.equal(html.includes("@psiquia.app"), false, "Rendered HTML must never contain @psiquia.app");
    assert.ok(html.includes("suporte@agendapsiquia.com.br"), "Rendered HTML must contain suporte@agendapsiquia.com.br");
    assert.ok(html.includes("cid:psiquia-logo"), "Rendered HTML must reference inline CID logo");
    assert.equal(html.includes("<svg"), false, "Rendered HTML must not contain inline SVG");
    assert.equal(html.includes("data:image"), false, "Rendered HTML must not contain base64 image");
  }
});
