import nodemailer from "nodemailer";

export interface GmailCredentials {
  user: string;
  appPassword: string;
}

export type SendGmail = (message: {
  from: { name: string; address: string };
  to: string[];
  subject: string;
  html: string;
  text: string;
}) => Promise<{ messageId?: string }>;

/**
 * Reads the Gmail SMTP credentials. Google shows app passwords in groups, so spaces are removed.
 *
 * @returns The credentials, or `null` when either variable is missing.
 */
export function getGmailCredentials(
  env: Record<string, string | undefined> = process.env,
): GmailCredentials | null {
  const user = env.GMAIL_USER?.trim();
  const appPassword = env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  return user && appPassword ? { user, appPassword } : null;
}

/**
 * Builds a `fetch`-compatible sender that delivers the Resend-shaped payload through Gmail SMTP,
 * so every e-mail builder keeps a single delivery path.
 */
export function createGmailFetch(credentials: GmailCredentials, send?: SendGmail): typeof fetch {
  const deliver: SendGmail =
    send ??
    ((message) =>
      nodemailer
        .createTransport({
          service: "gmail",
          auth: { user: credentials.user, pass: credentials.appPassword },
          connectionTimeout: 10_000,
          socketTimeout: 10_000,
        })
        .sendMail(message));

  return async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as {
      to: string[];
      subject: string;
      html: string;
      text: string;
    };
    try {
      const info = await deliver({
        from: { name: "Psiquia", address: credentials.user },
        to: body.to,
        subject: body.subject,
        html: body.html,
        text: body.text,
      });
      return Response.json({ id: info.messageId });
    } catch (error) {
      const code = error instanceof Error && "code" in error ? String(error.code) : "UNKNOWN";
      console.error(`[email] Gmail recusou o envio: ${code}`);
      return Response.json({ error: code }, { status: code === "EAUTH" ? 401 : 502 });
    }
  };
}
