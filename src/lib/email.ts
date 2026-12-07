export interface PasswordResetEmailPayload {
  to: string;
  recipientName?: string | null;
  resetUrl: string;
}

export interface SendEmailResult {
  sent: boolean;
  provider: "resend" | "dev-console" | "unconfigured";
  messageId?: string;
  errorMessage?: string;
}

export function isTransactionalEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/**
 * Builds the PT-BR HTML & plain-text password reset email content.
 */
export function buildPasswordResetEmailContent(
  input: PasswordResetEmailPayload
): { subject: string; html: string; text: string } {
  const firstName = input.recipientName?.trim().split(/\s+/)[0] || "Profissional";
  const subject = "Redefinição de senha — Marcaí";

  const text = [
    `Olá, ${firstName}!`,
    "",
    "Recebemos uma solicitação para redefinir a senha da sua conta no Marcaí.",
    `Acesse o link abaixo (válido por 1 hora):`,
    input.resetUrl,
    "",
    "Se você não solicitou esta alteração, pode ignorar este e-mail com segurança.",
    "— Equipe Marcaí",
  ].join("\n");

  const safeUrl = input.resetUrl.replace(/"/g, "&quot;");
  const safeName = firstName
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
  <body style="font-family: 'Plus Jakarta Sans', Arial, sans-serif; background:#F6F5FA; color:#1E1B29; padding:32px 16px;">
    <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #E4E2EE; border-radius:16px; padding:28px;">
      <p style="font-size:13px; font-weight:700; color:#7A00AA; margin:0 0 12px;">Marcaí</p>
      <h1 style="font-size:20px; margin:0 0 12px; color:#1E1B29;">Redefinição de senha</h1>
      <p style="font-size:14px; line-height:1.6; color:#5B566E; margin:0 0 20px;">
        Olá, ${safeName}! Recebemos uma solicitação para redefinir a senha da sua conta. Clique no botão abaixo para criar uma nova senha (link válido por 1 hora):
      </p>
      <p style="margin:0 0 24px;">
        <a href="${safeUrl}" style="display:inline-block; background:#7A00AA; color:#FFFFFF; text-decoration:none; font-weight:600; font-size:14px; padding:12px 22px; border-radius:10px;">
          Redefinir minha senha
        </a>
      </p>
      <p style="font-size:12px; line-height:1.5; color:#5B566E; margin:0;">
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
 */
export async function sendPasswordResetEmail(
  input: PasswordResetEmailPayload,
  options?: {
    apiKey?: string;
    from?: string;
    nodeEnv?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<SendEmailResult> {
  const apiKey = options?.apiKey ?? process.env.RESEND_API_KEY?.trim();
  const from =
    options?.from ??
    process.env.EMAIL_FROM?.trim() ??
    "Marcaí <onboarding@resend.dev>";
  const nodeEnv = options?.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const fetchFn = options?.fetchImpl ?? fetch;

  const content = buildPasswordResetEmailContent(input);

  if (!apiKey) {
    if (nodeEnv !== "production") {
      console.info(`[Marcaí Dev] Link de recuperação de senha (${input.to}): ${input.resetUrl}`);
      return { sent: false, provider: "dev-console" };
    }
    console.warn(
      "[email] RESEND_API_KEY não configurada em produção — e-mail de recuperação não enviado."
    );
    return {
      sent: false,
      provider: "unconfigured",
      errorMessage: "Provedor de e-mail transacional não configurado.",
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
        html: content.html,
        text: content.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const json = (await res.json().catch(() => null)) as {
      id?: string;
      message?: string;
    } | null;

    if (!res.ok) {
      return {
        sent: false,
        provider: "resend",
        errorMessage: json?.message ?? `Erro Resend (HTTP ${res.status}).`,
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
      errorMessage:
        error instanceof Error ? error.message : "Falha ao enviar e-mail.",
    };
  }
}
