import { NextResponse } from "next/server";
import { prisma } from "@/shared/database/prisma";
import { deleteAppointmentFromGoogleCalendar } from "@/modules/integrations/application/google-calendar-sync.application";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { safeEqualStrings } from "@/shared/security/safe-compare";
import { extractMetaWebhookEvents, parsePatientConfirmationReply, verifyMetaWebhookSignature } from "@/modules/integrations/infrastructure/whatsapp-cloud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Meta WhatsApp Cloud API webhook verification handshake (`GET`).
 * Responds to `hub.challenge` only when `hub.verify_token` matches `WHATSAPP_WEBHOOK_VERIFY_TOKEN`.
 *
 * @param request - Incoming Meta webhook verification request.
 * @returns Plain-text challenge echo (`200`), `{ error }` (`403`), or generic `500` when unconfigured.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");
  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();

  if (!expectedToken) {
    console.error("[whatsapp-webhook] WHATSAPP_WEBHOOK_VERIFY_TOKEN is not configured");
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 500 });
  }

  if (mode === "subscribe" && token && safeEqualStrings(token, expectedToken) && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ error: "Verificação inválida." }, { status: 403 });
}

/**
 * Meta WhatsApp Cloud API webhook event receiver (`POST`).
 * Verifies `X-Hub-Signature-256`, updates outbound delivery statuses, and applies
 * inbound patient replies independently so one failure never aborts the batch.
 *
 * @param request - Incoming signed Meta webhook POST request.
 * @returns JSON response with counters only, or an `{ error }` status (`400`/`401`/`500`).
 */
export async function POST(request: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) {
    console.error("[whatsapp-webhook] WHATSAPP_APP_SECRET is not configured");
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 500 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifyMetaWebhookSignature(rawBody, signature, appSecret)) {
    return NextResponse.json({ error: "Assinatura inválida." }, { status: 401 });
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const { inboundMessages, statusUpdates } = extractMetaWebhookEvents(parsedPayload);

  let updatedStatuses = 0;
  let processedReplies = 0;
  let failedEvents = 0;

  // 1. Update delivery statuses (SENT -> DELIVERED -> READ / FAILED)
  for (const st of statusUpdates) {
    try {
      const res = await prisma.whatsAppReminderLog.updateMany({
        where: { providerMessageId: st.providerMessageId },
        data: {
          status: st.status,
          ...(st.errorCode ? { errorMessage: st.errorCode } : {}),
        },
      });
      updatedStatuses += res.count;
    } catch (error) {
      failedEvents += 1;
      logSafeError("whatsappWebhook.updateStatus", error);
    }
  }

  // 2. Process inbound patient confirmation/cancellation/reschedule replies
  for (const inbound of inboundMessages) {
    try {
      const intent = parsePatientConfirmationReply(inbound.text);

      // Locate matching outbound reminder either by quoted message ID or most recent reminder to that phone
      const matchedOutbound = inbound.contextMessageId
        ? await prisma.whatsAppReminderLog.findFirst({
            where: {
              providerMessageId: inbound.contextMessageId,
              phoneE164: inbound.fromPhoneE164,
              direction: "OUTBOUND",
            },
            select: { userId: true, appointmentId: true },
          })
        : await prisma.whatsAppReminderLog.findFirst({
            where: {
              phoneE164: inbound.fromPhoneE164,
              direction: "OUTBOUND",
              appointment: {
                date: {
                  gte: new Date(Date.now() - 2 * 60 * 60 * 1000),
                },
              },
            },
            select: { userId: true, appointmentId: true },
            orderBy: { created_at: "desc" },
          });

      if (!matchedOutbound) continue;

      // Record inbound patient reply in log (skip duplicate providerMessageId)
      const alreadyLogged = inbound.providerMessageId
        ? await prisma.whatsAppReminderLog.findUnique({
            where: { providerMessageId: inbound.providerMessageId },
            select: { id: true },
          })
        : null;

      if (!alreadyLogged) {
        await prisma.whatsAppReminderLog.create({
          data: {
            userId: matchedOutbound.userId,
            appointmentId: matchedOutbound.appointmentId,
            phoneE164: inbound.fromPhoneE164,
            providerMessageId: inbound.providerMessageId,
            status: "REPLIED",
            direction: "INBOUND",
            bodyPreview: inbound.text.slice(0, 500),
            sentAt: new Date(),
          },
        });
      }

      if (intent) {
        const updatedAppointment = await prisma.appointment.update({
          where: { id: matchedOutbound.appointmentId },
          data: {
            confirmationStatus: intent,
            ...(intent === "CONFIRMED" ? { confirmedAt: new Date() } : {}),
          },
          select: { googleEventId: true },
        });
        if (intent === "CANCELLED" && updatedAppointment.googleEventId) {
          await deleteAppointmentFromGoogleCalendar(matchedOutbound.userId, updatedAppointment.googleEventId);
        }
        processedReplies += 1;
      }
    } catch (error) {
      failedEvents += 1;
      logSafeError("whatsappWebhook.processReply", error);
    }
  }

  return NextResponse.json({
    received: true,
    updatedStatuses,
    processedReplies,
    failedEvents,
  });
}
