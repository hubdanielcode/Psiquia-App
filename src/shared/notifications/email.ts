import fs from "node:fs";
import path from "node:path";
import * as React from "react";
import { render } from "@react-email/render";
import { createGmailFetch, getGmailCredentials } from "@/shared/notifications/gmail-transport";
import { AdminAlertTemplate } from "@/shared/emails/admin-alert-template";
import { ClinicalDocumentTemplate } from "@/shared/emails/clinical-document-template";
import { EmailVerificationTemplate } from "@/shared/emails/email-verification-template";
import { PasswordResetTemplate } from "@/shared/emails/password-reset-template";
import { PixExpirationTemplate } from "@/shared/emails/pix-expiration-template";

let cachedLogoBase64: string | null | undefined;

function getEmailLogoAttachments(): Array<{
  filename: string;
  content: string;
  cid: string;
  content_id: string;
  contentType: string;
}> {
  if (cachedLogoBase64 === undefined) {
    try {
      const logoPath = path.join(process.cwd(), "public", "images", "icons", "psiquia-email-logo.png");
      cachedLogoBase64 = fs.existsSync(logoPath) ? fs.readFileSync(logoPath).toString("base64") : null;
    } catch {
      cachedLogoBase64 = null;
    }
  }
  if (!cachedLogoBase64) return [];
  return [
    {
      filename: "psiquia-email-logo.png",
      content: cachedLogoBase64,
      cid: "psiquia-logo",
      content_id: "psiquia-logo",
      contentType: "image/png",
    },
  ];
}

export interface PasswordResetEmailPayload {
  to: string;
  recipientName?: string | null;
  resetUrl: string;
}

/** Closed set of codes returned when a transactional e-mail cannot be sent. */
export const EMAIL_ERROR_CODES = [
  "EMAIL_NOT_CONFIGURED",
  "PROVIDER_REJECTED",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "UNKNOWN",
] as const;

export type EmailErrorCode = (typeof EMAIL_ERROR_CODES)[number];

export interface SendEmailResult {
  sent: boolean;
  provider: "resend" | "dev-console" | "unconfigured";
  messageId?: string;
  errorCode?: EmailErrorCode;
}

/** Gmail takes precedence over Resend when both are configured. */
function resolveEmailApiKey(): string | undefined {
  return getGmailCredentials() ? "gmail-smtp" : process.env.RESEND_API_KEY?.trim();
}

function resolveEmailFetch(): typeof fetch {
  const gmail = getGmailCredentials();
  return gmail ? createGmailFetch(gmail) : fetch;
}

function classifyEmailError(status: number | null, error?: unknown): EmailErrorCode {
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "PROVIDER_TIMEOUT";
  }
  if (status === 429 || (typeof status === "number" && status >= 400 && status < 500)) {
    return "PROVIDER_REJECTED";
  }
  if (typeof status === "number" && status >= 500) {
    return "PROVIDER_UNAVAILABLE";
  }
  if (status === null && error) return "PROVIDER_UNAVAILABLE";
  return "UNKNOWN";
}

/**
 * Reports whether transactional e-mail (Resend) is configured.
 *
 * @returns `true` when a Resend API key is present.
 */
export function isTransactionalEmailConfigured(): boolean {
  return Boolean(resolveEmailApiKey());
}

/**
 * Builds the PT-BR HTML and plain-text password reset email content.
 *
 * @param input - Recipient email, optional display name, and password reset URL.
 * @returns Object containing `subject`, escaped `html`, and plain `text` bodies.
 */
export function buildPasswordResetEmailContent(input: PasswordResetEmailPayload): { subject: string; html: string; text: string } {
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Profissional";
  const subject = "Redefinição de senha — Psiquia";

  const text = [
    `Olá, ${firstName}!`,
    "",
    "Recebemos uma solicitação para redefinir a senha da sua conta no Psiquia.",
    `Acesse o link abaixo (válido por 1 hora):`,
    input.resetUrl,
    "",
    "Se você não solicitou esta alteração, pode ignorar este e-mail com segurança.",
    "— Equipe Psiquia",
  ].join("\n");

  const safeUrl = input.resetUrl.replace(/"/g, "&quot;");
  const safeName = firstName.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#F5F8FD; color:#0F1D3A; padding:32px 16px;">
    <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #DFE6F2; border-radius:16px; padding:28px;">
      <p style="font-size:13px; font-weight:700; color:#005EFF; margin:0 0 12px;">Psiquia</p>
      <h1 style="font-size:20px; margin:0 0 12px; color:#0F1D3A;">Redefinição de senha</h1>
      <p style="font-size:14px; line-height:1.6; color:#51607A; margin:0 0 20px;">
        Olá, ${safeName}! Recebemos uma solicitação para redefinir a senha da sua conta. Clique no botão abaixo para criar uma nova senha (link válido por 1 hora):
      </p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block; background:#005EFF; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:12px 22px; border-radius:10px;">
          Redefinir minha senha
        </a>
      </p>
      <p style="font-size:12px; line-height:1.5; color:#51607A; margin:0;">
        Se você não solicitou esta alteração, basta ignorar este e-mail.
      </p>
    </div>
  </body>
</html>`;

  return { subject, html, text };
}

/**
 * Dispatches a transactional password reset email via Resend REST API when `RESEND_API_KEY` is configured.
 * Falls back to console logging in development without crashing.
 *
 * @param input - Recipient details and reset link payload.
 * @param options - Optional dependency overrides (`apiKey`, `from`, `nodeEnv`, `fetchImpl`) for tests.
 * @returns {@link SendEmailResult} indicating whether delivery succeeded, the provider, and any error code.
 */
export async function sendPasswordResetEmail(
  input: PasswordResetEmailPayload,
  options?: {
    apiKey?: string;
    from?: string;
    nodeEnv?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<SendEmailResult> {
  const apiKey = options?.apiKey ?? resolveEmailApiKey();
  const from = options?.from ?? process.env.EMAIL_FROM?.trim() ?? "Psiquia <onboarding@resend.dev>";
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const fetchFn = options?.fetchImpl ?? resolveEmailFetch();

  const content = buildPasswordResetEmailContent(input);
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Profissional";
  const html = await render(React.createElement(PasswordResetTemplate, { firstName, resetUrl: input.resetUrl }));

  if (!apiKey) {
    if (nodeEnv !== "production") {
      console.info(`[Psiquia Dev] Link de recuperação de senha (${input.to}): ${input.resetUrl}`);
      return { sent: false, provider: "dev-console" };
    }
    console.warn("[email] RESEND_API_KEY não configurada em produção — e-mail de recuperação não enviado.");
    return {
      sent: false,
      provider: "unconfigured",
      errorCode: "EMAIL_NOT_CONFIGURED",
    };
  }

  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: content.subject,
        html,
        text: content.text,
        attachments: getEmailLogoAttachments(),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => null)) as {
      id?: string;
    } | null;

    if (!res.ok) {
      return {
        sent: false,
        provider: "resend",
        errorCode: classifyEmailError(res.status),
      };
    }

    return {
      sent: true,
      provider: "resend",
      messageId: json?.id,
    };
  } catch (error) {
    return {
      sent: false,
      provider: "resend",
      errorCode: classifyEmailError(null, error),
    };
  }
}

export interface ClinicalDocumentEmailPayload {
  to: string;
  patientName: string;
  professionalName: string;
  professionalRegistry?: string | null;
  documentTypeLabel: string;
  documentCode: string;
  shareUrl: string;
  requiresCpfCheck: boolean;
}

/**
 * Builds privacy-safe PT-BR HTML and plain-text email content to deliver a psychological document link.
 * Never embeds clinical body text inside the email body (LGPD / CFP sigilo).
 */
export function buildClinicalDocumentEmailContent(input: ClinicalDocumentEmailPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = input.patientName.trim().split(/\s+/)[0] || "Paciente";
  const subject = `${input.documentTypeLabel} disponível (${input.documentCode}) — Psiquia`;
  const registryLine = input.professionalRegistry ? ` (${input.professionalRegistry})` : "";
  const cpfHint = input.requiresCpfCheck
    ? "Por segurança, ao abrir o link será solicitado que você informe os 4 últimos dígitos do seu CPF para liberar o download do PDF."
    : "Clique no link abaixo para visualizar e baixar o PDF do seu documento.";

  const text = [
    `Olá, ${firstName}!`,
    "",
    `${input.professionalName}${registryLine} disponibilizou um documento para você: ${input.documentTypeLabel} (${input.documentCode}).`,
    cpfHint,
    "",
    `Acessar documento: ${input.shareUrl}`,
    "",
    "Este link é pessoal e válido por 30 dias.",
    "— Enviado via Psiquia",
  ].join("\n");

  const escapeHtml = (val: string) =>
    val.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const safeUrl = input.shareUrl.replace(/"/g, "&quot;");
  const safeFirstName = escapeHtml(firstName);
  const safeProf = escapeHtml(`${input.professionalName}${registryLine}`);
  const safeType = escapeHtml(input.documentTypeLabel);
  const safeCode = escapeHtml(input.documentCode);
  const safeHint = escapeHtml(cpfHint);

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#F5F8FD; color:#0F1D3A; padding:32px 16px;">
    <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #DFE6F2; border-radius:16px; padding:28px;">
      <p style="font-size:13px; font-weight:700; color:#005EFF; margin:0 0 12px;">Psiquia</p>
      <h1 style="font-size:20px; margin:0 0 10px; color:#0F1D3A;">${safeType}</h1>
      <p style="font-size:12px; color:#51607A; margin:0 0 18px;">Código de referência: <strong>${safeCode}</strong></p>
      <p style="font-size:14px; line-height:1.6; color:#51607A; margin:0 0 16px;">
        Olá, ${safeFirstName}! <strong>${safeProf}</strong> disponibilizou um documento para você. ${safeHint}
      </p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block; background:#005EFF; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:12px 22px; border-radius:10px;">
          Acessar e baixar PDF
        </a>
      </p>
      <p style="font-size:12px; line-height:1.5; color:#51607A; margin:0;">
        Este link é pessoal, protegido e válido por 30 dias.
      </p>
    </div>
  </body>
</html>`;

  return { subject, html, text };
}

/**
 * Dispatches a psychological document link email via Resend REST API when `RESEND_API_KEY` is configured.
 */
export async function sendClinicalDocumentEmail(
  input: ClinicalDocumentEmailPayload,
  options?: {
    apiKey?: string;
    from?: string;
    nodeEnv?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<SendEmailResult> {
  const apiKey = options?.apiKey ?? resolveEmailApiKey();
  const from = options?.from ?? process.env.EMAIL_FROM?.trim() ?? "Psiquia <onboarding@resend.dev>";
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const fetchFn = options?.fetchImpl ?? resolveEmailFetch();

  const content = buildClinicalDocumentEmailContent(input);
  const patientFirstName = input.patientName.trim().split(/\s+/)[0] || "Paciente";
  const html = await render(
    React.createElement(ClinicalDocumentTemplate, {
      patientFirstName,
      professionalName: input.professionalName,
      professionalRegistry: input.professionalRegistry,
      documentTypeLabel: input.documentTypeLabel,
      documentCode: input.documentCode,
      shareUrl: input.shareUrl,
      requiresCpfUnlock: input.requiresCpfCheck,
    }),
  );

  if (!apiKey) {
    if (nodeEnv !== "production") {
      console.info(`[Psiquia Dev] Link de documento psicológico (${input.to}): ${input.shareUrl}`);
      return { sent: true, provider: "dev-console" };
    }
    return {
      sent: false,
      provider: "unconfigured",
      errorCode: "EMAIL_NOT_CONFIGURED",
    };
  }

  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: content.subject,
        html,
        text: content.text,
        attachments: getEmailLogoAttachments(),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    if (!res.ok) {
      return {
        sent: false,
        provider: "resend",
        errorCode: classifyEmailError(res.status),
      };
    }

    return {
      sent: true,
      provider: "resend",
      messageId: json?.id,
    };
  } catch (error) {
    return {
      sent: false,
      provider: "resend",
      errorCode: classifyEmailError(null, error),
    };
  }
}

export interface EmailVerificationPayload {
  to: string;
  recipientName?: string | null;
  verifyUrl: string;
}

/**
 * Builds the PT-BR HTML and plain-text email verification content for new email/password sign-ups.
 */
export function buildEmailVerificationContent(input: EmailVerificationPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Olá";
  const subject = "Confirme seu e-mail — Psiquia";

  const text = [
    `Olá, ${firstName}!`,
    "",
    "Falta só um passo para ativar sua conta no Psiquia.",
    "Confirme seu endereço de e-mail clicando no link abaixo (válido por 24 horas):",
    input.verifyUrl,
    "",
    "Se você não criou esta conta, pode ignorar este e-mail com segurança.",
    "— Equipe Psiquia",
  ].join("\n");

  const safeUrl = input.verifyUrl.replace(/"/g, "&quot;");
  const safeName = firstName.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#F5F8FD; color:#0F1D3A; padding:32px 16px;">
    <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #DFE6F2; border-radius:16px; padding:28px;">
      <p style="font-size:13px; font-weight:700; color:#005EFF; margin:0 0 12px;">Psiquia</p>
      <h1 style="font-size:20px; margin:0 0 12px; color:#0F1D3A;">Confirme seu e-mail</h1>
      <p style="font-size:14px; line-height:1.6; color:#51607A; margin:0 0 20px;">
        Olá, ${safeName}! Para proteger sua conta e liberar seu acesso ao Psiquia, confirme seu endereço de e-mail clicando no botão abaixo (válido por 24 horas):
      </p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block; background:#005EFF; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:12px 22px; border-radius:10px;">
          Confirmar meu e-mail
        </a>
      </p>
      <p style="font-size:12px; line-height:1.5; color:#51607A; margin:0;">
        Se você não criou esta conta, basta ignorar este e-mail.
      </p>
    </div>
  </body>
</html>`;

  return { subject, html, text };
}

/**
 * Dispatches an email verification message via Resend REST API when `RESEND_API_KEY` is configured.
 */
export async function sendEmailVerificationEmail(
  input: EmailVerificationPayload,
  options?: {
    apiKey?: string;
    from?: string;
    nodeEnv?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<SendEmailResult> {
  const apiKey = options?.apiKey ?? resolveEmailApiKey();
  const from = options?.from ?? process.env.EMAIL_FROM?.trim() ?? "Psiquia <onboarding@resend.dev>";
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const fetchFn = options?.fetchImpl ?? resolveEmailFetch();

  const content = buildEmailVerificationContent(input);
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Profissional";
  const html = await render(React.createElement(EmailVerificationTemplate, { firstName, verifyUrl: input.verifyUrl }));

  if (!apiKey) {
    if (nodeEnv !== "production") {
      console.info(`[Psiquia Dev] Link de confirmação de e-mail (${input.to}): ${input.verifyUrl}`);
      return { sent: false, provider: "dev-console" };
    }
    return {
      sent: false,
      provider: "unconfigured",
      errorCode: "EMAIL_NOT_CONFIGURED",
    };
  }

  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: content.subject,
        html,
        text: content.text,
        attachments: getEmailLogoAttachments(),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    if (!res.ok) {
      return {
        sent: false,
        provider: "resend",
        errorCode: classifyEmailError(res.status),
      };
    }

    return {
      sent: true,
      provider: "resend",
      messageId: json?.id,
    };
  } catch (error) {
    return {
      sent: false,
      provider: "resend",
      errorCode: classifyEmailError(null, error),
    };
  }
}

export interface PixExpirationEmailPayload {
  to: string;
  recipientName?: string | null;
  planLabel: string;
  expirationDateFormatted: string;
  billingUrl: string;
}

/**
 * Builds the PT-BR HTML and plain-text email warning a professional 5 days before
 * their prepaid Pix plan expires (no automatic renewal).
 */
export function buildPixExpirationEmailContent(input: PixExpirationEmailPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Profissional";
  const subject = `Seu ${input.planLabel} vence em ${input.expirationDateFormatted} — Psiquia`;

  const text = [
    `Olá, ${firstName}!`,
    "",
    `Seu plano ${input.planLabel} pago via Pix vence em ${input.expirationDateFormatted} (horário de Brasília).`,
    "Como pagamentos via Pix não possuem renovação automática, será preciso pagar novamente após o vencimento para continuar com os recursos pagos.",
    "Após o vencimento, sua conta retorna automaticamente ao Plano Gratuito sem perda dos seus dados.",
    "",
    `Acesse sua página de planos: ${input.billingUrl}`,
    "",
    "— Equipe Psiquia",
  ].join("\n");

  const safeName = firstName.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safePlan = input.planLabel.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeDate = input.expirationDateFormatted.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeUrl = input.billingUrl.replace(/"/g, "&quot;");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#F5F8FD; color:#0F1D3A; padding:32px 16px;">
    <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #DFE6F2; border-radius:16px; padding:28px;">
      <p style="font-size:13px; font-weight:700; color:#005EFF; margin:0 0 12px;">Psiquia</p>
      <h1 style="font-size:20px; margin:0 0 12px; color:#0F1D3A;">Seu ${safePlan} vence em ${safeDate}</h1>
      <p style="font-size:14px; line-height:1.6; color:#51607A; margin:0 0 16px;">
        Olá, ${safeName}! Seu período pago via Pix do <strong>${safePlan}</strong> vence em <strong>${safeDate}</strong> (horário de Brasília).
      </p>
      <p style="font-size:14px; line-height:1.6; color:#51607A; margin:0 0 20px;">
        Pagamentos via Pix <strong>não têm renovação automática</strong>: será preciso fazer um novo pagamento após o vencimento para continuar com os recursos do plano. Seus dados continuam salvos com segurança caso a conta retorne ao Plano Gratuito.
      </p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block; background:#005EFF; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:12px 22px; border-radius:10px;">
          Ver meu plano no Psiquia
        </a>
      </p>
      <p style="font-size:12px; line-height:1.5; color:#51607A; margin:0;">
        Dúvidas? Responda ou escreva para nossa equipe de suporte.
      </p>
    </div>
  </body>
</html>`;

  return { subject, html, text };
}

/**
 * Dispatches the 5-day pre-expiration notice for prepaid Pix plans via Resend REST API.
 */
export async function sendPixExpirationEmail(
  input: PixExpirationEmailPayload,
  options?: {
    apiKey?: string;
    from?: string;
    nodeEnv?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<SendEmailResult> {
  const apiKey = options?.apiKey ?? resolveEmailApiKey();
  const from = options?.from ?? process.env.EMAIL_FROM?.trim() ?? "Psiquia <onboarding@resend.dev>";
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const fetchFn = options?.fetchImpl ?? resolveEmailFetch();

  const content = buildPixExpirationEmailContent(input);
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Profissional";
  const html = await render(
    React.createElement(PixExpirationTemplate, {
      firstName,
      planLabel: input.planLabel,
      expirationDateFormatted: input.expirationDateFormatted,
      billingUrl: input.billingUrl,
    }),
  );

  if (!apiKey) {
    if (nodeEnv !== "production") {
      return {
        sent: true,
        provider: "dev-console",
        messageId: "dev-console-pix-expiration",
      };
    }
    return {
      sent: false,
      provider: "unconfigured",
      errorCode: "EMAIL_NOT_CONFIGURED",
    };
  }

  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: content.subject,
        html,
        text: content.text,
        attachments: getEmailLogoAttachments(),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => null)) as { id?: string } | null;

    if (!res.ok) {
      return {
        sent: false,
        provider: "resend",
        errorCode: classifyEmailError(res.status),
      };
    }

    return {
      sent: true,
      provider: "resend",
      messageId: json?.id,
    };
  } catch (error) {
    return {
      sent: false,
      provider: "resend",
      errorCode: classifyEmailError(null, error),
    };
  }
}

/**
 * Dispatches an operational alert email to platform administrators.
 */
export async function sendAdminAlertEmail(
  input: {
    to: string[];
    subject: string;
    text: string;
  },
  options?: {
    apiKey?: string;
    from?: string;
    nodeEnv?: string;
    fetchImpl?: typeof fetch;
  },
): Promise<SendEmailResult> {
  const recipients = input.to.map((e) => e.trim()).filter(Boolean);
  if (recipients.length === 0) {
    return { sent: false, provider: "unconfigured", errorCode: "EMAIL_NOT_CONFIGURED" };
  }

  const apiKey = options?.apiKey ?? resolveEmailApiKey();
  const from = options?.from ?? process.env.EMAIL_FROM?.trim() ?? "Psiquia <onboarding@resend.dev>";
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const fetchFn = options?.fetchImpl ?? resolveEmailFetch();

  if (!apiKey) {
    if (nodeEnv !== "production") {
      return { sent: true, provider: "dev-console", messageId: "dev-console-admin-alert" };
    }
    return { sent: false, provider: "unconfigured", errorCode: "EMAIL_NOT_CONFIGURED" };
  }

  const html = await render(
    React.createElement(AdminAlertTemplate, {
      subject: input.subject,
      lines: input.text.split("\n").filter((l) => l.trim().length > 0),
    }),
  );

  try {
    const res = await fetchFn("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject: input.subject,
        html,
        text: input.text,
        attachments: getEmailLogoAttachments(),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => null)) as { id?: string } | null;
    if (!res.ok) {
      return { sent: false, provider: "resend", errorCode: classifyEmailError(res.status) };
    }
    return { sent: true, provider: "resend", messageId: json?.id };
  } catch (error) {
    return { sent: false, provider: "resend", errorCode: classifyEmailError(null, error) };
  }
}
