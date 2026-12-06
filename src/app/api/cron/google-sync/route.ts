import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import { verifyCronSecret } from "@/lib/whatsapp-cloud";
import { syncGoogleCalendarTwoWay } from "@/lib/google-calendar-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGoogleSyncCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET não configurado no servidor." },
      { status: 500 }
    );
  }

  if (!verifyCronSecret(request.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const activeIntegrations = await prisma.googleCalendarIntegration.findMany({
    where: { syncEnabled: true },
    include: {
      user: { include: { subscription: true } },
    },
  });

  let syncedAccounts = 0;
  let failedAccounts = 0;

  for (const integration of activeIntegrations) {
    if (!isProSubscription(integration.user.subscription)) continue;
    try {
      await syncGoogleCalendarTwoWay(integration.userId);
      syncedAccounts += 1;
    } catch (error) {
      failedAccounts += 1;
      console.warn(
        `[cron/google-sync] Failed for user ${integration.userId}:`,
        error instanceof Error ? error.message : error
      );
    }
  }

  return NextResponse.json({
    ok: true,
    syncedAccounts,
    failedAccounts,
  });
}

export async function GET(request: Request) {
  return handleGoogleSyncCron(request);
}

export async function POST(request: Request) {
  return handleGoogleSyncCron(request);
}
