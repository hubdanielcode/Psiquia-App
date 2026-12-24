import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/shared/database/prisma";
import { getStripe, getStripePriceId } from "@/modules/billing/infrastructure/stripe";
import { isProSubscription, resolveActivePlan, type BillingInterval } from "@/modules/billing/domain/billing";
import { logSafeError } from "@/shared/observability/log-safe-error";

function extractPaymentIntentId(
  pi: string | Stripe.PaymentIntent | null | undefined,
): string | null {
  if (typeof pi === "string" && pi.trim()) return pi.trim();
  if (pi && typeof pi === "object" && typeof pi.id === "string" && pi.id.trim()) {
    return pi.id.trim();
  }
  return null;
}

function isPermanentStripeError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { statusCode?: unknown; type?: unknown; code?: unknown };
  if (typeof err.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 500) {
    return true;
  }
  if (err.type === "StripeInvalidRequestError" || err.code === "resource_missing") {
    return true;
  }
  return false;
}

async function issueCardUpgradeAutoRefund(
  stripe: Stripe,
  paymentIntentId: string,
): Promise<string | null> {
  try {
    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        reason: "requested_by_customer",
      },
      { idempotencyKey: `psiquia-card-upgrade-autorefund-${paymentIntentId}` },
    );
    return refund.id;
  } catch (err) {
    const stripeCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (stripeCode === "charge_already_refunded" || stripeCode === "charge_disputed") {
      return null;
    }
    throw err;
  }
}

export type FulfillCardUpgradeResult =
  | { status: "ignored_unpaid" }
  | { status: "already_processed" }
  | { status: "refunded_duplicate"; paymentIntentId: string }
  | { status: "refunded_permanent_failure"; paymentIntentId: string }
  | { status: "upgraded"; subscriptionId: string; paymentIntentId: string; amountCents: number };

/**
 * Fulfills a paid standalone card upgrade Checkout Session (`kind: "card_plan_upgrade"`):
 * - Verifies payment confirmation (`payment_status === "paid"`).
 * - Uses advisory lock + `processedStripeEvent` idempotency so repeated clicks or retries never double-apply.
 * - If the subscription is already Ultra or no longer eligible, auto-refunds the duplicate payment idempotently.
 * - Swaps the Stripe subscription to Ultra with `proration_behavior: "none"` and `billing_cycle_anchor: "unchanged"`.
 * - If the subscription swap fails permanently (4xx / canceled / missing price), auto-refunds the upgrade payment
 *   and keeps the user on Pro without pending debt.
 */
export async function fulfillCardUpgradeCheckoutSession(
  session: Stripe.Checkout.Session,
  eventMeta?: { eventId?: string; eventType?: string },
  now: Date = new Date(),
): Promise<FulfillCardUpgradeResult> {
  if (session.payment_status !== "paid") {
    return { status: "ignored_unpaid" };
  }

  const userId = session.metadata?.userId?.trim() || session.client_reference_id?.trim() || "";
  const subscriptionId = session.metadata?.subscriptionId?.trim() || "";
  const interval: BillingInterval = session.metadata?.interval === "yearly" ? "yearly" : "monthly";
  const amountPaidCents =
    typeof session.amount_total === "number" && session.amount_total > 0 ? session.amount_total : 0;

  if (!userId || !subscriptionId) {
    return { status: "already_processed" };
  }

  const stripe = getStripe();
  let paymentIntentId = extractPaymentIntentId(session.payment_intent);
  if (!paymentIntentId) {
    const freshSession = await stripe.checkout.sessions.retrieve(session.id);
    paymentIntentId = extractPaymentIntentId(freshSession.payment_intent);
  }
  if (!paymentIntentId) {
    throw new Error("Missing payment_intent on paid card_plan_upgrade checkout session.");
  }

  const precheck = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;

    if (eventMeta?.eventId && tx.processedStripeEvent) {
      const existingEvent = await tx.processedStripeEvent.findUnique({
        where: { eventId: eventMeta.eventId },
        select: { eventId: true },
      });
      if (existingEvent) {
        return { action: "already_processed" as const };
      }
    }

    const currentSub = await tx.subscription.findUnique({ where: { userId } });
    if (currentSub?.cardUpgradePaymentIntentId === paymentIntentId) {
      return { action: "already_processed" as const };
    }

    const isEligible =
      Boolean(currentSub) &&
      currentSub!.billingSource !== "PIX_PREPAID" &&
      currentSub!.stripeSubscriptionId === subscriptionId &&
      isProSubscription(currentSub!, now) &&
      resolveActivePlan(currentSub!, now) === "PRO";

    if (!isEligible) {
      if (eventMeta?.eventId && tx.processedStripeEvent) {
        await tx.processedStripeEvent.create({
          data: {
            eventId: eventMeta.eventId,
            eventType: eventMeta.eventType ?? "checkout.session.completed",
          },
        });
      }
      return { action: "needs_autorefund_duplicate" as const };
    }

    const resolvedInterval: BillingInterval =
      currentSub!.interval === "yearly" ? "yearly" : interval;

    return { action: "ready" as const, interval: resolvedInterval };
  });

  if (precheck.action === "already_processed") {
    return { status: "already_processed" };
  }

  if (precheck.action === "needs_autorefund_duplicate") {
    await issueCardUpgradeAutoRefund(stripe, paymentIntentId);
    return { status: "refunded_duplicate", paymentIntentId };
  }

  const ultraPriceId = getStripePriceId(precheck.interval, "ULTRA");
  if (!ultraPriceId) {
    await issueCardUpgradeAutoRefund(stripe, paymentIntentId);
    if (eventMeta?.eventId) {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;
        if (tx.processedStripeEvent) {
          const exists = await tx.processedStripeEvent.findUnique({
            where: { eventId: eventMeta.eventId! },
            select: { eventId: true },
          });
          if (!exists) {
            await tx.processedStripeEvent.create({
              data: {
                eventId: eventMeta.eventId!,
                eventType: eventMeta.eventType ?? "checkout.session.completed",
              },
            });
          }
        }
      });
    }
    return { status: "refunded_permanent_failure", paymentIntentId };
  }

  try {
    const stripeSub = await stripe.subscriptions.retrieve(subscriptionId);
    const firstItemId = stripeSub.items?.data?.[0]?.id;
    const isStripeActive = stripeSub.status === "active" || stripeSub.status === "trialing";

    if (!isStripeActive || !firstItemId) {
      await issueCardUpgradeAutoRefund(stripe, paymentIntentId);
      if (eventMeta?.eventId) {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;
          if (tx.processedStripeEvent) {
            const exists = await tx.processedStripeEvent.findUnique({
              where: { eventId: eventMeta.eventId! },
              select: { eventId: true },
            });
            if (!exists) {
              await tx.processedStripeEvent.create({
                data: {
                  eventId: eventMeta.eventId!,
                  eventType: eventMeta.eventType ?? "checkout.session.completed",
                },
              });
            }
          }
        });
      }
      return { status: "refunded_permanent_failure", paymentIntentId };
    }

    await stripe.subscriptions.update(
      subscriptionId,
      {
        items: [{ id: firstItemId, price: ultraPriceId }],
        proration_behavior: "none",
        billing_cycle_anchor: { type: "unchanged" },
        metadata: {
          ...(stripeSub.metadata ?? {}),
          userId,
          tier: "ULTRA",
          interval: precheck.interval,
        },
      },
      { idempotencyKey: `psiquia-card-upgrade-sub-${paymentIntentId}` },
    );
  } catch (error) {
    if (isPermanentStripeError(error)) {
      logSafeError("fulfillCardUpgradeCheckoutSession:permanent_failure", error);
      await issueCardUpgradeAutoRefund(stripe, paymentIntentId);
      if (eventMeta?.eventId) {
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;
          if (tx.processedStripeEvent) {
            const exists = await tx.processedStripeEvent.findUnique({
              where: { eventId: eventMeta.eventId! },
              select: { eventId: true },
            });
            if (!exists) {
              await tx.processedStripeEvent.create({
                data: {
                  eventId: eventMeta.eventId!,
                  eventType: eventMeta.eventType ?? "checkout.session.completed",
                },
              });
            }
          }
        });
      }
      return { status: "refunded_permanent_failure", paymentIntentId };
    }
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;
    await tx.subscription.update({
      where: { userId },
      data: {
        plan: "ULTRA",
        stripePriceId: ultraPriceId,
        status: "ACTIVE",
        cardUpgradePaymentIntentId: paymentIntentId,
        cardUpgradeAmountCents: amountPaidCents > 0 ? amountPaidCents : null,
        cardUpgradePaidAt: now,
        cardUpgradeForSubscriptionId: subscriptionId,
      },
    });
    if (eventMeta?.eventId && tx.processedStripeEvent) {
      const exists = await tx.processedStripeEvent.findUnique({
        where: { eventId: eventMeta.eventId },
        select: { eventId: true },
      });
      if (!exists) {
        await tx.processedStripeEvent.create({
          data: {
            eventId: eventMeta.eventId,
            eventType: eventMeta.eventType ?? "checkout.session.completed",
          },
        });
      }
    }
  });

  return {
    status: "upgraded",
    subscriptionId,
    paymentIntentId,
    amountCents: amountPaidCents,
  };
}
