import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/whatsapp-cloud";
import { dispatchDueWhatsAppReminders } from "@/lib/whatsapp-dispatcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET não configurado no servidor." },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!verifyCronSecret(authHeader, cronSecret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const summary = await dispatchDueWhatsAppReminders();
  return NextResponse.json({ ok: true, summary });
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
