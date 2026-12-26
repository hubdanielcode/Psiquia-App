import { NextResponse } from "next/server";
import { prisma } from "@/shared/database/prisma";
import { hasUltraAccess } from "@/modules/billing/domain/billing";
import { parseAdminEmails } from "@/modules/admin/domain/admin-auth";
import { verifyCronSecret } from "@/modules/integrations/infrastructure/whatsapp-cloud";
import { syncGoogleCalendarTwoWay } from "@/modules/integrations/application/google-calendar-sync.application";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
  let skippedAccounts = 0;

  try {
    // Matches resolveEffectivePlan in src/modules/billing/domain/billing.ts: Admin (by role or ADMIN_EMAILS)
    // or ACTIVE/TRIALING ULTRA with null currentPeriodEnd or within the 24h grace window.
    const graceCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const adminEmailsList = [...parseAdminEmails(process.env.ADMIN_EMAILS)];
    const eligibleUserWhere = {
      OR: [
        { role: "ADMIN" },
        ...(adminEmailsList.length > 0
          ? [{ email: { in: adminEmailsList, mode: "insensitive" as const } }]
          : []),
        {
          subscription: {
            plan: "ULTRA",
            status: { in: ["ACTIVE", "TRIALING"] },
            OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gte: graceCutoff } }],
          },
        },
      ],
    };

    const [activeIntegrations, ineligibleCount] = await Promise.all([
      prisma.googleCalendarIntegration.findMany({
        where: {
          syncEnabled: true,
          user: eligibleUserWhere,
        },
        orderBy: { lastSyncedAt: "asc" },
        take: 100,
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
      }),
      prisma.googleCalendarIntegration.count({
        where: {
          syncEnabled: true,
          NOT: {
            user: eligibleUserWhere,
          },
        },
      }),
    ]);

    skippedAccounts = ineligibleCount;

    const eligibleIntegrations = activeIntegrations.filter((integration) => {
      if (!hasUltraAccess(integration.user.subscription, integration.user)) {
        skippedAccounts += 1;
        return false;
      }
      return true;
    });

    const BATCH_SIZE = 5;
    for (let i = 0; i < eligibleIntegrations.length; i += BATCH_SIZE) {
      const batch = eligibleIntegrations.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((integration) => syncGoogleCalendarTwoWay(integration.userId)),
      );
      for (const result of results) {
        if (result.status === "fulfilled") {
          syncedAccounts += 1;
        } else {
          failedAccounts += 1;
          logSafeError("cron/google-sync item", result.reason);
        }
      }
    }

    if (skippedAccounts > 0) {
      console.warn("[cron/google-sync] skipped_ineligible_accounts", {
        skippedCount: skippedAccounts,
        reason: "subscription_not_ultra_or_expired",
      });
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
