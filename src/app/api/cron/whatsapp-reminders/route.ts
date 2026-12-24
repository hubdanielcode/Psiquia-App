import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/modules/integrations/infrastructure/whatsapp-cloud";
import { dispatchDueWhatsAppReminders } from "@/modules/integrations/application/whatsapp-dispatcher.application";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.error("[cron/whatsapp-reminders] CRON_SECRET is not configured");
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 500 });
  }

  const authHeader = request.headers.get("authorization");
  if (!verifyCronSecret(authHeader, cronSecret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const summary = await dispatchDueWhatsAppReminders();
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    logSafeError("cron/whatsapp-reminders", error);
    return NextResponse.json({ error: "Não foi possível processar os lembretes agora." }, { status: 500 });
  }
}

/**
 * Dispatches due automated WhatsApp reminders for active Pro clinics (`GET`).
 *
 * @param request - Incoming cron HTTP request authenticated via `Authorization: Bearer <CRON_SECRET>`.
 * @returns JSON response with reminder dispatch counters, or an `{ error }` status.
 */
export async function GET(request: Request) {
  return handleCron(request);
}

/**
 * Dispatches due automated WhatsApp reminders for active Pro clinics (`POST`).
 *
 * @param request - Incoming cron HTTP request authenticated via `Authorization: Bearer <CRON_SECRET>`.
 * @returns JSON response with reminder dispatch counters, or an `{ error }` status.
 */
export async function POST(request: Request) {
  return handleCron(request);
}
