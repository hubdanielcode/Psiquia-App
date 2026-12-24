import crypto from "node:crypto";
import { z } from "zod";
import { formatDateDDMMYY, formatHourUTC3 } from "@/shared/datetime/date-utils";
import { normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";
import { CONFIRMATION_STATUSES, type ConfirmationStatus, normalizeConfirmationStatus, formatConfirmationStatusLabel } from "@/modules/appointments/domain/confirmation-status";
import { isValidWhatsAppCallLink, normalizeWhatsAppCallLink } from "@/modules/integrations/domain/whatsapp-video";
import { classifyMetaSendError, type WhatsAppErrorCode } from "@/modules/integrations/domain/whatsapp-errors";

export {
  CONFIRMATION_STATUSES,
  type ConfirmationStatus,
  normalizeConfirmationStatus,
  formatConfirmationStatusLabel,
  isValidWhatsAppCallLink,
  normalizeWhatsAppCallLink,
};

export const ALLOWED_WHATSAPP_LEAD_HOURS = [12, 24, 48] as const;
export type WhatsAppLeadHours = (typeof ALLOWED_WHATSAPP_LEAD_HOURS)[number];

export const whatsappSettingsSchema = z
  .object({
    whatsappRemindersEnabled: z.boolean(),
    whatsappLeadHours: z.coerce
      .number()
      .int()
      .refine((val): val is WhatsAppLeadHours => ALLOWED_WHATSAPP_LEAD_HOURS.includes(val as WhatsAppLeadHours), {
        message: "Escolha uma antecedência válida: 12h, 24h ou 48h.",
      }),
    whatsappTemplateName: z
      .string()
      .trim()
      .max(100, "O nome do template deve ter no máximo 100 caracteres.")
      .regex(/^[a-z0-9_]*$/, "Use apenas letras minúsculas, números e underline (ex: lembrete_consulta_24h).")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    whatsappNeutralCopy: z.boolean().optional().default(false),
    whatsappVideoCallsEnabled: z.boolean().optional().default(false),
    defaultWhatsappCallLink: z.string().trim().max(240, "O link de chamada do WhatsApp é muito longo.").optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.defaultWhatsappCallLink && data.defaultWhatsappCallLink.length > 0 && !isValidWhatsAppCallLink(data.defaultWhatsappCallLink)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["defaultWhatsappCallLink"],
        message: "Informe um link válido do WhatsApp (ex: https://call.whatsapp.com/video/...).",
      });
    }
  })
  .transform((data) => ({
    ...data,
    defaultWhatsappCallLink: normalizeWhatsAppCallLink(data.defaultWhatsappCallLink),
  }));

export type WhatsAppSettingsInput = z.infer<typeof whatsappSettingsSchema>;

export const confirmationStatusSchema = z.enum(CONFIRMATION_STATUSES);

/**
 * Reports whether the WhatsApp Cloud API send credentials are present.
 *
 * @returns `true` when reminders can be sent through Meta.
 */
export function isWhatsAppCloudConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim());
}

/**
 * Reports whether the WhatsApp webhook verification pair is present.
 *
 * @returns `true` when the Meta webhook can verify its handshake and signatures.
 */
export function isWhatsAppWebhookConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() && process.env.WHATSAPP_APP_SECRET?.trim());
}

/**
 * Constant-time verification of Meta's `X-Hub-Signature-256` webhook header.
 *
 * @param rawBody - Exact raw UTF-8 request body received from Meta.
 * @param signatureHeader - Value of the `X-Hub-Signature-256` header (`sha256=<hex>`).
 * @param appSecret - Meta App Secret used to compute the expected HMAC-SHA256 digest.
 * @returns `true` if the signature matches in constant time.
 */
export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | null | undefined,
): boolean {
  if (!signatureHeader || !appSecret?.trim()) return false;
  const trimmedSig = signatureHeader.trim();
  if (!trimmedSig.startsWith("sha256=")) return false;

  const providedHex = trimmedSig.slice("sha256=".length);
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) return false;

  const expectedHex = crypto.createHmac("sha256", appSecret.trim()).update(rawBody, "utf8").digest("hex");

  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Constant-time verification of `Authorization: Bearer <CRON_SECRET>` headers.
 *
 * @param authHeader - Incoming `Authorization` header value.
 * @param expectedSecret - Configured `CRON_SECRET` value.
 * @returns `true` if the bearer token matches `expectedSecret` in constant time.
 */
export function verifyCronSecret(authHeader: string | null | undefined, expectedSecret: string | null | undefined): boolean {
  if (!authHeader || !expectedSecret?.trim()) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;

  const provided = Buffer.from(match[1].trim(), "utf8");
  const expected = Buffer.from(expectedSecret.trim(), "utf8");
  if (provided.length !== expected.length) return false;

  return crypto.timingSafeEqual(provided, expected);
}

/**
 * Determines whether an appointment should receive an automated reminder right now
 * (unsent, at least 15 minutes in the future, and within `leadHours` + 15 min jitter).
 *
 * @param appointmentDate - Scheduled appointment instant.
 * @param now - Current reference instant.
 * @param leadHours - Configured reminder lead window in hours (defaults to `24`).
 * @param alreadySentAt - Timestamp of a prior reminder, if any.
 * @returns `true` if the appointment is due for an automated reminder.
 */
export function isAppointmentDueForReminder(
  appointmentDate: Date,
  now: Date,
  leadHours = 24,
  alreadySentAt: Date | null | undefined = null,
): boolean {
  if (alreadySentAt) return false;
  const diffMs = appointmentDate.getTime() - now.getTime();
  const minLookaheadMs = 15 * 60_000;
  const maxLookaheadMs = Math.max(1, leadHours) * 60 * 60_000 + 15 * 60_000;
  return diffMs >= minLookaheadMs && diffMs <= maxLookaheadMs;
}

/**
 * Parses a patient's inbound WhatsApp reply into a confirmation status transition.
 *
 * @param rawText - Raw inbound message text from the patient.
 * @returns `"CONFIRMED"`, `"CANCELLED"`, `"RESCHEDULE_REQUESTED"`, or `null` if unrecognized.
 */
export function parsePatientConfirmationReply(
  rawText: string | null | undefined,
): Extract<ConfirmationStatus, "CONFIRMED" | "CANCELLED" | "RESCHEDULE_REQUESTED"> | null {
  if (!rawText) return null;

  const normalized = rawText
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return null;

  // Check reschedule before cancel/confirm so "quero reagendar" matches clearly
  if (
    normalized === "3" ||
    normalized.includes("reagendar") ||
    normalized.includes("reagendar") ||
    normalized.includes("mudar horario") ||
    normalized.includes("trocar horario") ||
    normalized.includes("outro horario")
  ) {
    return "RESCHEDULE_REQUESTED";
  }

  if (
    normalized === "2" ||
    normalized === "nao" ||
    normalized.startsWith("nao ") ||
    normalized.includes("cancelar") ||
    normalized.includes("cancelo") ||
    normalized.includes("desagendar") ||
    normalized.includes("nao vou") ||
    normalized.includes("nao poderei")
  ) {
    return "CANCELLED";
  }

  if (
    normalized === "1" ||
    normalized === "sim" ||
    normalized.startsWith("sim ") ||
    normalized === "ok" ||
    normalized === "beleza" ||
    normalized === "combinado" ||
    normalized.includes("confirmo") ||
    normalized.includes("confirmado") ||
    normalized.includes("confirmada") ||
    normalized.includes("estarei la") ||
    normalized.includes("vou sim") ||
    normalized.includes("pode confirmar")
  ) {
    return "CONFIRMED";
  }

  return null;
}

/**
 * Formats the automated PT-BR reminder text (UTC-3) with quick numeric reply options.
 *
 * @param params - Patient name, appointment date, optional clinic name, neutral-copy toggle, and video call link.
 * @returns Formatted PT-BR reminder message body.
 */
export function buildAutomatedReminderText(params: {
  patientName: string;
  date: Date;
  clinicName?: string | null;
  neutralCopy?: boolean;
  whatsappCallLink?: string | null;
}): string {
  const firstName = params.patientName.trim().split(/\s+/)[0] || params.patientName;
  const dateStr = formatDateDDMMYY(params.date);
  const hourStr = formatHourUTC3(params.date);
  const callLink = normalizeWhatsAppCallLink(params.whatsappCallLink);

  if (params.neutralCopy) {
    return [
      `Olá, ${firstName}! Lembrete do seu compromisso agendado:`,
      `📅 Data: ${dateStr} às ${hourStr}.`,
      ...(callLink ? [`📹 Link da chamada: ${callLink}`] : []),
      "",
      "Responda com:",
      "1 - Confirmar",
      "2 - Cancelar",
      "3 - Solicitar outro horário",
    ].join("\n");
  }

  const clinicPrefix = params.clinicName?.trim() ? ` (${params.clinicName.trim()})` : "";

  return [
    `Olá, ${firstName}! Lembrete automático do seu atendimento${clinicPrefix}:`,
    `📅 Data: ${dateStr} às ${hourStr}.`,
    ...(callLink ? [`📹 Chamada de vídeo (WhatsApp): ${callLink}`] : []),
    "",
    "Responda com:",
    "1 - Confirmar presença",
    "2 - Cancelar",
    "3 - Solicitar reagendação",
  ].join("\n");
}

export interface MetaWhatsAppPayload {
  messaging_product: "whatsapp";
  recipient_type: "individual";
  to: string;
  type: "template" | "text";
  template?: {
    name: string;
    language: { code: string };
    components: Array<{
      type: "body";
      parameters: Array<{ type: "text"; text: string }>;
    }>;
  };
  text?: {
    preview_url: boolean;
    body: string;
  };
}

/**
 * Builds the Meta WhatsApp Cloud API v22 message payload.
 * Uses a Meta-approved template when `templateName` is provided, otherwise sends plain text.
 *
 * @param params - Recipient E.164 phone, patient name, date, and optional clinic/template/privacy/video settings.
 * @returns Object containing the Meta API `payload` and human-readable `bodyPreview`.
 */
export function buildMetaWhatsAppPayload(params: {
  phoneE164: string;
  patientName: string;
  date: Date;
  clinicName?: string | null;
  templateName?: string | null;
  neutralCopy?: boolean;
  whatsappCallLink?: string | null;
}): { payload: MetaWhatsAppPayload; bodyPreview: string } {
  const bodyPreview = buildAutomatedReminderText({
    patientName: params.patientName,
    date: params.date,
    clinicName: params.clinicName,
    neutralCopy: params.neutralCopy,
    whatsappCallLink: params.whatsappCallLink,
  });

  if (params.templateName?.trim()) {
    const firstName = params.patientName.trim().split(/\s+/)[0] || params.patientName;
    return {
      bodyPreview,
      payload: {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: params.phoneE164,
        type: "template",
        template: {
          name: params.templateName.trim(),
          language: { code: "pt_BR" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: firstName },
                { type: "text", text: formatDateDDMMYY(params.date) },
                { type: "text", text: formatHourUTC3(params.date) },
              ],
            },
          ],
        },
      },
    };
  }

  return {
    bodyPreview,
    payload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: params.phoneE164,
      type: "text",
      text: {
        preview_url: false,
        body: bodyPreview,
      },
    },
  };
}

export interface ParsedMetaInboundMessage {
  fromPhoneE164: string;
  providerMessageId: string | null;
  contextMessageId: string | null;
  text: string;
}

export interface ParsedMetaStatusUpdate {
  providerMessageId: string;
  status: "SENT" | "DELIVERED" | "READ" | "FAILED";
  errorCode: WhatsAppErrorCode | null;
}

/**
 * Extracts normalized inbound patient messages and outbound delivery status updates
 * from a Meta WhatsApp Cloud API webhook JSON payload.
 *
 * @param payload - Parsed JSON payload from Meta's webhook POST request.
 * @returns Object with `inboundMessages` and `statusUpdates` arrays.
 */
export function extractMetaWebhookEvents(payload: unknown): {
  inboundMessages: ParsedMetaInboundMessage[];
  statusUpdates: ParsedMetaStatusUpdate[];
} {
  const inboundMessages: ParsedMetaInboundMessage[] = [];
  const statusUpdates: ParsedMetaStatusUpdate[] = [];

  if (!payload || typeof payload !== "object") {
    return { inboundMessages, statusUpdates };
  }

  const root = payload as { entry?: unknown };
  if (!Array.isArray(root.entry)) {
    return { inboundMessages, statusUpdates };
  }

  for (const entry of root.entry) {
    if (!entry || typeof entry !== "object") continue;
    const changes = (entry as { changes?: unknown }).changes;
    if (!Array.isArray(changes)) continue;

    for (const change of changes) {
      if (!change || typeof change !== "object") continue;
      const value = (change as { value?: unknown }).value;
      if (!value || typeof value !== "object") continue;

      const messages = (value as { messages?: unknown }).messages;
      if (Array.isArray(messages)) {
        for (const msg of messages) {
          if (!msg || typeof msg !== "object") continue;
          const m = msg as {
            id?: unknown;
            from?: unknown;
            text?: { body?: unknown };
            button?: { text?: unknown; payload?: unknown };
            interactive?: {
              button_reply?: { title?: unknown; id?: unknown };
              list_reply?: { title?: unknown; id?: unknown };
            };
            context?: { id?: unknown };
          };

          const rawFrom = typeof m.from === "string" ? m.from : "";
          const normalizedPhone = normalizeBrazilWhatsAppPhone(rawFrom) ?? rawFrom.replace(/\D/g, "");
          const textCandidate =
            (typeof m.text?.body === "string" && m.text.body) ||
            (typeof m.button?.text === "string" && m.button.text) ||
            (typeof m.button?.payload === "string" && m.button.payload) ||
            (typeof m.interactive?.button_reply?.title === "string" && m.interactive.button_reply.title) ||
            (typeof m.interactive?.list_reply?.title === "string" && m.interactive.list_reply.title) ||
            "";

          if (normalizedPhone && textCandidate.trim().length > 0) {
            inboundMessages.push({
              fromPhoneE164: normalizedPhone,
              providerMessageId: typeof m.id === "string" ? m.id : null,
              contextMessageId: typeof m.context?.id === "string" ? m.context.id : null,
              text: textCandidate.trim(),
            });
          }
        }
      }

      const statuses = (value as { statuses?: unknown }).statuses;
      if (Array.isArray(statuses)) {
        for (const st of statuses) {
          if (!st || typeof st !== "object") continue;
          const s = st as {
            id?: unknown;
            status?: unknown;
            errors?: Array<{ title?: unknown; message?: unknown }>;
          };

          if (typeof s.id !== "string" || typeof s.status !== "string") continue;
          const upper = s.status.trim().toUpperCase();
          if (upper === "SENT" || upper === "DELIVERED" || upper === "READ" || upper === "FAILED") {
            const firstErr = Array.isArray(s.errors) ? s.errors[0] : undefined;
            const hasError = Boolean(firstErr);
            statusUpdates.push({
              providerMessageId: s.id,
              status: upper,
              errorCode: hasError ? "PROVIDER_REJECTED" : null,
            });
          }
        }
      }
    }
  }

  return { inboundMessages, statusUpdates };
}

export interface SendMetaWhatsAppResult {
  ok: boolean;
  providerMessageId: string | null;
  errorCode: WhatsAppErrorCode | null;
}

/**
 * Dispatches a message through Meta's WhatsApp Cloud API (Graph API v22.0).
 *
 * @param payload - Meta WhatsApp Cloud API message payload.
 * @param configOverride - Optional credential and API version overrides for tests.
 * @returns {@link SendMetaWhatsAppResult} with delivery status, `providerMessageId`, and safe `errorCode`.
 */
export async function sendMetaWhatsAppMessage(
  payload: MetaWhatsAppPayload,
  configOverride?: {
    accessToken?: string;
    phoneNumberId?: string;
    apiVersion?: string;
  },
): Promise<SendMetaWhatsAppResult> {
  const accessToken = configOverride?.accessToken ?? process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = configOverride?.phoneNumberId ?? process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  const apiVersion = configOverride?.apiVersion ?? process.env.WHATSAPP_CLOUD_API_VERSION?.trim() ?? "v22.0";

  if (!accessToken || !phoneNumberId) {
    return {
      ok: false,
      providerMessageId: null,
      errorCode: "WHATSAPP_NOT_CONFIGURED",
    };
  }

  try {
    const res = await fetch(`https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
    });

    const json = (await res.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
    } | null;

    if (!res.ok) {
      return {
        ok: false,
        providerMessageId: null,
        errorCode: classifyMetaSendError(res.status),
      };
    }

    return {
      ok: true,
      providerMessageId: json?.messages?.[0]?.id ?? null,
      errorCode: null,
    };
  } catch (error) {
    return {
      ok: false,
      providerMessageId: null,
      errorCode: classifyMetaSendError(null, error),
    };
  }
}

/**
 * Dispatches a plain-text WhatsApp Cloud API message carrying a secure clinical document link.
 */
export async function sendWhatsAppDocumentMessage(
  params: {
    phoneE164: string;
    body: string;
  },
  configOverride?: {
    accessToken?: string;
    phoneNumberId?: string;
    apiVersion?: string;
  },
): Promise<SendMetaWhatsAppResult> {
  return sendMetaWhatsAppMessage(
    {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: params.phoneE164,
      type: "text",
      text: {
        preview_url: false,
        body: params.body,
      },
    },
    configOverride,
  );
}
