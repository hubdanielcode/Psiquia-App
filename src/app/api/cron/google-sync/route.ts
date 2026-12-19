import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isUltraSubscription } from "@/lib/billing";
import { isAdminEmail } from "@/lib/admin-auth";
import { isAdminAccount } from "@/lib/professional-access";
import { verifyCronSecret } from "@/lib/whatsapp-cloud";
import { syncGoogleCalendarTwoWay } from "@/lib/google-calendar-sync";
import { logSafeError } from "@/lib/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGoogleSyncCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.error("cron/google-sync: missing CRON_SECRET");
    return NextResponse.json({ error: "Não foi possível iniciar a sincronização agora." }, { status: 500 });
  }

  if (!verifyCronSecret(request.headers.get("authorization"), cronSecret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  let syncedAccounts = 0;
  let failedAccounts = 0;

  try {
    const activeIntegrations = await prisma.googleCalendarIntegration.findMany({
      where: { syncEnabled: true },
      orderBy: { lastSyncedAt: "asc" },
      take: 20,
      select: {
        userId: true,
        user: {
          select: {
            role: true,
            email: true,
            subscription: {
              select: { plan: true, status: true, currentPeriodEnd: true },
            },
          },
        },
      },
    });

    for (const integration of activeIntegrations) {
      const isAdmin = isAdminAccount({
        role: integration.user.role,
        isAdmin: isAdminEmail(integration.user.email),
      });
      if (!isAdmin && !isUltraSubscription(integration.user.subscription)) continue;
      try {
        await syncGoogleCalendarTwoWay(integration.userId);
        syncedAccounts += 1;
      } catch (error) {
        failedAccounts += 1;
        logSafeError("cron/google-sync item", error);
      }
    }
  } catch (error) {
    logSafeError("cron/google-sync", error);
    return NextResponse.json({ error: "Não foi possível iniciar a sincronização agora." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    syncedAccounts,
    failedAccounts,
  });
}

/**
 * Runs the scheduled two-way Google Calendar sync across active Pro integrations (`GET`).
 *
 * @param request - Incoming cron HTTP request authenticated via `Authorization: Bearer <CRON_SECRET>`.
 * @returns JSON response with `syncedAccounts` and `failedAccounts` counters, or an `{ error }` status.
 */
export async function GET(request: Request) {
  return handleGoogleSyncCron(request);
}

/**
 * Runs the scheduled two-way Google Calendar sync across active Pro integrations (`POST`).
 *
 * @param request - Incoming cron HTTP request authenticated via `Authorization: Bearer <CRON_SECRET>`.
 * @returns JSON response with `syncedAccounts` and `failedAccounts` counters, or an `{ error }` status.
 */
export async function POST(request: Request) {
  return handleGoogleSyncCron(request);
}
