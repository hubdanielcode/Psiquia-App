import "server-only";
import { prisma } from "@/shared/database/prisma";
import { getAppBaseUrl, syncSubscriptionFromStripe } from "@/modules/billing/infrastructure/stripe";
import { PIX_EXPIRATION_EMAIL_DAYS, formatPlanLabel, type BillingInterval, type PlanTier } from "@/modules/billing/domain/billing";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { sendPixExpirationEmail } from "@/shared/notifications/email";
import { logSafeError } from "@/shared/observability/log-safe-error";

/** How many local subscriptions are re-checked against Stripe per run. */
const RECONCILE_BATCH_SIZE = 50;

/**
 * A local row is only re-checked when its own period already ended (or is about to).
 * Everything else is kept in sync by the webhook, which is the primary path.
 */
const RECONCILE_LOOKAHEAD_MS = 6 * 60 * 60_000;

export interface StripeReconcileSummary {
  checked: number;
  repaired: number;
  failed: number;
  skippedNoSubscription: number;
  skippedNoConfig: boolean;
  pixExpired: number;
  pixNoticesSent: number;
  pixNoticesFailed: number;
}

/**
 * Reconciles local `Subscription` rows against Stripe and runs daily maintenance for
 * prepaid Pix plans (expiring elapsed periods and sending a single 5-day pre-expiration email).
 *
 * @param options.now - Injectable clock for tests.
 * @param options.batchSize - Maximum rows to check in one run.
 * @param options.emailFetchImpl - Optional `fetch` override for email dispatch in tests.
 * @param options.emailApiKey - Optional Resend API key override for tests.
 * @returns Counters describing what was checked, repaired, expired, and notified.
 */
export async function reconcileStripeSubscriptions(options?: {
  now?: Date;
  batchSize?: number;
  emailFetchImpl?: typeof fetch;
  emailApiKey?: string;
}): Promise<StripeReconcileSummary> {
  const now = options?.now ?? new Date();
  const batchSize = options?.batchSize ?? RECONCILE_BATCH_SIZE;
  const summary: StripeReconcileSummary = {
    checked: 0,
    repaired: 0,
    failed: 0,
    skippedNoSubscription: 0,
    skippedNoConfig: false,
    pixExpired: 0,
    pixNoticesSent: 0,
    pixNoticesFailed: 0,
  };

  // 1. Prepaid Pix daily sweep (runs even when Stripe recurring reconciliation is skipped)
  try {
    const expiredResult = await prisma.subscription.updateMany({
      where: {
        billingSource: "PIX_PREPAID",
        status: "ACTIVE",
        currentPeriodEnd: { lte: now },
      },
      data: {
        plan: "FREE",
        status: "INACTIVE",
      },
    });
    summary.pixExpired = expiredResult.count;

    const noticeWindowEnd = new Date(now.getTime() + PIX_EXPIRATION_EMAIL_DAYS * 24 * 60 * 60 * 1000);
    const expiringPixRows = await prisma.subscription.findMany({
      where: {
        billingSource: "PIX_PREPAID",
        status: "ACTIVE",
        currentPeriodEnd: {
          gt: now,
          lte: noticeWindowEnd,
        },
      },
      select: {
        id: true,
        userId: true,
        plan: true,
        interval: true,
        currentPeriodEnd: true,
        expirationNoticeSentFor: true,
        user: {
          select: {
            email: true,
            name: true,
          },
        },
      },
      take: batchSize,
    });

    const billingUrl = `${getAppBaseUrl()}/planos`;

    for (const pixRow of expiringPixRows) {
      if (!pixRow.currentPeriodEnd) continue;
      if (
        pixRow.expirationNoticeSentFor &&
        pixRow.expirationNoticeSentFor.getTime() === pixRow.currentPeriodEnd.getTime()
      ) {
        continue;
      }

      const tier: PlanTier = pixRow.plan === "ULTRA" ? "ULTRA" : "PRO";
      const interval: BillingInterval | null =
        pixRow.interval === "yearly" ? "yearly" : pixRow.interval === "monthly" ? "monthly" : null;
      const planLabel = formatPlanLabel(tier, interval);
      const expirationDateFormatted = formatDateDDMMYY(pixRow.currentPeriodEnd);

      const emailResult = await sendPixExpirationEmail(
        {
          to: pixRow.user.email,
          recipientName: pixRow.user.name,
          planLabel,
          expirationDateFormatted,
          billingUrl,
        },
        {
          apiKey: options?.emailApiKey,
          fetchImpl: options?.emailFetchImpl,
        },
      );

      if (emailResult.sent) {
        await prisma.subscription.update({
          where: { id: pixRow.id },
          data: { expirationNoticeSentFor: pixRow.currentPeriodEnd },
        });
        summary.pixNoticesSent += 1;
      } else {
        summary.pixNoticesFailed += 1;
      }
    }
  } catch (error) {
    logSafeError("cron/stripe-reconcile.pixSweep", error);
  }

  // 2. Recurring Stripe subscription reconciliation
  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    // Stripe is optional; without a key there is nothing to reconcile.
    summary.skippedNoConfig = true;
    return summary;
  }

  const cutoff = new Date(now.getTime() + RECONCILE_LOOKAHEAD_MS);
  const rows = await prisma.subscription.findMany({
    where: {
      stripeSubscriptionId: { not: null },
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { lte: cutoff } }],
    },
    select: {
      userId: true,
      stripeSubscriptionId: true,
      plan: true,
      status: true,
      currentPeriodEnd: true,
    },
    orderBy: { updated_at: "asc" },
    take: batchSize,
  });

  for (const row of rows) {
    if (!row.stripeSubscriptionId) {
      summary.skippedNoSubscription += 1;
      continue;
    }
    summary.checked += 1;

    try {
      const before = `${row.plan}:${row.status}:${row.currentPeriodEnd?.toISOString() ?? "null"}`;
      await syncSubscriptionFromStripe(
        { subscriptionId: row.stripeSubscriptionId },
        row.userId,
        {
          source: "cron_reconcile",
        },
      );

      const after = await prisma.subscription.findUnique({
        where: { userId: row.userId },
        select: { plan: true, status: true, currentPeriodEnd: true },
      });
      const afterKey = `${after?.plan}:${after?.status}:${after?.currentPeriodEnd?.toISOString() ?? "null"}`;
      if (afterKey !== before) {
        summary.repaired += 1;
      }
    } catch (error) {
      // A deleted subscription (resource_missing) is repaired by the sync path above; anything
      // else is counted and retried on the next run without aborting the batch.
      summary.failed += 1;
      logSafeError("cron/stripe-reconcile", error);
    }
  }

  return summary;
}
