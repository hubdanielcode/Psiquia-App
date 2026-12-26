import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/shared/database/prisma";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import {
  addCalendarBillingPeriodUTC3,
  getPixPlanPriceCents,
  getPixUpgradePriceCents,
  isProSubscription,
  resolveActivePlan,
  type BillingInterval,
  type PaidPlanTier,
} from "@/modules/billing/domain/billing";

export const PIX_PLAN_QR_EXPIRES_SECONDS = 3600; // 1 hora para pagar o QR Code do plano

function extractPaymentIntentId(
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
): string | null {
  if (typeof paymentIntent === "string") {
    const trimmed = paymentIntent.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (paymentIntent && typeof paymentIntent === "object" && typeof paymentIntent.id === "string") {
    const trimmed = paymentIntent.id.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function parsePaidTier(value: string | undefined): PaidPlanTier | null {
  const upper = value?.trim().toUpperCase();
  if (upper === "PRO" || upper === "ULTRA") return upper;
  return null;
}

function parseInterval(value: string | undefined): BillingInterval | null {
  const lower = value?.trim().toLowerCase();
  if (lower === "monthly" || lower === "yearly") return lower;
  return null;
}

export type PixPlanFulfillmentResult =
  | { status: "ignored" }
  | { status: "already_processed" }
  | { status: "activated"; tier: PaidPlanTier; interval: BillingInterval; currentPeriodEnd: Date }
  | { status: "upgraded"; tier: "ULTRA"; interval: BillingInterval; currentPeriodEnd: Date }
  | { status: "refunded_duplicate"; reason: string };

/**
 * Processes a confirmed one-off Pix plan Checkout Session (`pix_plan_purchase` or `pix_plan_upgrade`).
 * Enforces idempotency via `pix_plan_payments` inside the per-user advisory lock, and automatically
 * refunds duplicate or conflicting Pix payments (e.g. active card subscription or second QR Code paid).
 */
export async function fulfillPixPlanCheckoutSession(
  session: Stripe.Checkout.Session,
  context?: {
    eventId?: string | null;
    eventType?: string | null;
    now?: Date;
  },
): Promise<PixPlanFulfillmentResult> {
  const kind = session.metadata?.kind;
  if (kind !== "pix_plan_purchase" && kind !== "pix_plan_upgrade") {
    return { status: "ignored" };
  }

  const isConfirmedAsync = context?.eventType === "checkout.session.async_payment_succeeded";
  if (session.payment_status !== "paid" && !isConfirmedAsync) {
    return { status: "ignored" };
  }

  const userId = session.metadata?.userId?.trim() || session.client_reference_id?.trim() || null;
  const tier = parsePaidTier(session.metadata?.tier);
  const interval = parseInterval(session.metadata?.interval);
  if (!userId || !tier || !interval) {
    return { status: "ignored" };
  }

  const now = context?.now ?? new Date();
  const customerId =
    typeof session.customer === "string"
      ? session.customer
      : session.customer?.id ?? `pix_customer_${userId}`;
  let paymentIntentId = extractPaymentIntentId(session.payment_intent);
  const amountCents =
    typeof session.amount_total === "number" && session.amount_total > 0
      ? session.amount_total
      : kind === "pix_plan_upgrade"
        ? getPixUpgradePriceCents(interval)
        : getPixPlanPriceCents(tier, interval);

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;

    const existingPayment = await tx.pixPlanPayment.findFirst({
      where: {
        OR: [
          { stripeCheckoutSessionId: session.id },
          ...(paymentIntentId ? [{ stripePaymentIntentId: paymentIntentId }] : []),
        ],
      },
      select: { id: true, status: true },
    });

    if (existingPayment) {
      return { status: "already_processed" as const };
    }

    const existingSub = await tx.subscription.findUnique({
      where: { userId },
    });

    const hasActiveCardSub =
      existingSub !== null &&
      existingSub.billingSource !== "PIX_PREPAID" &&
      Boolean(existingSub.stripeSubscriptionId) &&
      isProSubscription(existingSub, now);

    if (hasActiveCardSub) {
      return {
        status: "refund_duplicate" as const,
        reason: "active_card_subscription",
      };
    }

    const activePixTier: "FREE" | "PRO" | "ULTRA" =
      existingSub?.billingSource === "PIX_PREPAID" ? resolveActivePlan(existingSub, now) : "FREE";

    if (kind === "pix_plan_purchase") {
      if (activePixTier !== "FREE") {
        return {
          status: "refund_duplicate" as const,
          reason: "active_pix_period_exists",
        };
      }

      const grantedFrom = now;
      const grantedUntil = addCalendarBillingPeriodUTC3(now, interval);

      await tx.pixPlanPayment.create({
        data: {
          userId,
          stripeCheckoutSessionId: session.id,
          stripePaymentIntentId: paymentIntentId,
          kind: "NEW_PERIOD",
          tier,
          interval,
          amountCents,
          previousTier: null,
          grantedFrom,
          grantedUntil,
          status: "PAID",
        },
      });

      await tx.subscription.upsert({
        where: { userId },
        create: {
          userId,
          stripeCustomerId: existingSub?.stripeCustomerId ?? customerId,
          stripeSubscriptionId: null,
          stripePriceId: null,
          billingSource: "PIX_PREPAID",
          plan: tier,
          interval,
          status: "ACTIVE",
          currentPeriodEnd: grantedUntil,
          cancelAtPeriodEnd: false,
          expirationNoticeSentFor: null,
        },
        update: {
          stripeCustomerId: existingSub?.stripeCustomerId ?? customerId,
          stripeSubscriptionId: null,
          stripePriceId: null,
          billingSource: "PIX_PREPAID",
          plan: tier,
          interval,
          status: "ACTIVE",
          currentPeriodEnd: grantedUntil,
          cancelAtPeriodEnd: false,
          expirationNoticeSentFor: null,
        },
      });

      return {
        status: "activated" as const,
        tier,
        interval,
        currentPeriodEnd: grantedUntil,
      };
    }

    // kind === "pix_plan_upgrade" (Pro -> Ultra keeping the same currentPeriodEnd)
    if (
      !existingSub ||
      existingSub.billingSource !== "PIX_PREPAID" ||
      activePixTier !== "PRO" ||
      !existingSub.currentPeriodEnd
    ) {
      return {
        status: "refund_duplicate" as const,
        reason: activePixTier === "ULTRA" ? "already_ultra" : "pro_not_active",
      };
    }

    const preservedPeriodEnd = existingSub.currentPeriodEnd;
    const effectiveInterval: BillingInterval = existingSub.interval === "yearly" ? "yearly" : "monthly";

    await tx.pixPlanPayment.create({
      data: {
        userId,
        stripeCheckoutSessionId: session.id,
        stripePaymentIntentId: paymentIntentId,
        kind: "UPGRADE",
        tier: "ULTRA",
        interval: effectiveInterval,
        amountCents,
        previousTier: "PRO",
        grantedFrom: now,
        grantedUntil: preservedPeriodEnd,
        status: "PAID",
      },
    });

    await tx.subscription.update({
      where: { userId },
      data: {
        plan: "ULTRA",
        status: "ACTIVE",
        billingSource: "PIX_PREPAID",
      },
    });

    return {
      status: "upgraded" as const,
      tier: "ULTRA" as const,
      interval: effectiveInterval,
      currentPeriodEnd: preservedPeriodEnd,
    };
  });

  if (txResult.status !== "refund_duplicate") {
    return txResult;
  }

  // Automatic refund of duplicate/conflicting Pix payment (card + Pix or second Pix QR Code)
  const stripe = getStripe();
  if (!paymentIntentId) {
    const retrieved = await stripe.checkout.sessions.retrieve(session.id);
    paymentIntentId = extractPaymentIntentId(retrieved.payment_intent);
  }

  if (!paymentIntentId) {
    throw new Error("Duplicate Pix plan checkout cannot be auto-refunded without a payment intent.");
  }

  try {
    await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        reason: "duplicate",
      },
      { idempotencyKey: `psiquia-pix-plan-dup-refund-${session.id}` },
    );
  } catch (err) {
    const stripeCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (stripeCode !== "charge_already_refunded") {
      throw err;
    }
  }

  // Record the refunded duplicate payment for idempotency & audit
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${userId}`}))`;
    const already = await tx.pixPlanPayment.findFirst({
      where: {
        OR: [
          { stripeCheckoutSessionId: session.id },
          { stripePaymentIntentId: paymentIntentId },
        ],
      },
      select: { id: true },
    });
    if (!already) {
      await tx.pixPlanPayment.create({
        data: {
          userId,
          stripeCheckoutSessionId: session.id,
          stripePaymentIntentId: paymentIntentId,
          kind: kind === "pix_plan_upgrade" ? "UPGRADE" : "NEW_PERIOD",
          tier,
          interval,
          amountCents,
          previousTier: kind === "pix_plan_upgrade" ? "PRO" : null,
          grantedFrom: now,
          grantedUntil: now,
          status: "REFUNDED",
          revokedAt: now,
        },
      });
    }
  });

  return { status: "refunded_duplicate", reason: txResult.reason };
}

export type PixPlanRevocationResult =
  | { status: "not_found" }
  | { status: "already_revoked" }
  | { status: "reverted_to_pro"; currentPeriodEnd: Date }
  | { status: "revoked_to_free"; cascadedUpgradeRefundId?: string | null };

function parseCrpNormalized(
  crpCode?: string | null,
  professionalRegistry?: string | null,
): { crpRegion: string; crpNumber: string; crpNormalized: string } | null {
  for (const raw of [crpCode, professionalRegistry]) {
    if (!raw) continue;
    const match = /(\d{2})\s*[/\-]\s*(\d{4,8})/.exec(raw.trim());
    if (match) {
      return { crpRegion: match[1], crpNumber: match[2], crpNormalized: `${match[1]}/${match[2]}` };
    }
  }
  return null;
}

/**
 * Handles `charge.refunded` or `charge.dispute.created` (MED) for Pix plan payments.
 * - If an `UPGRADE` (Pro -> Ultra) is refunded/disputed, reverts the user back to `PRO`
 *   while preserving their remaining paid Pro `currentPeriodEnd`.
 * - If a `NEW_PERIOD` payment (e.g. Pro) is refunded or disputed, revokes paid access back to `FREE`
 *   and automatically refunds any active paid `UPGRADE` from the same period (never refunding the disputed Pro itself).
 * - Persists an audit record in `plan_refund_records` keyed by CRP so repeated refunds are flagged even across accounts.
 */
export async function revokePixPlanPaymentByPaymentIntent(
  paymentIntentId: string,
  revocationStatus: "REFUNDED" | "DISPUTED",
  now: Date = new Date(),
  options?: { skipCascadeAndHistory?: boolean },
): Promise<PixPlanRevocationResult> {
  const trimmedPi = paymentIntentId.trim();
  if (!trimmedPi) return { status: "not_found" };

  const precheck = await prisma.pixPlanPayment.findUnique({
    where: { stripePaymentIntentId: trimmedPi },
    select: { id: true, userId: true },
  });
  if (!precheck) {
    return { status: "not_found" };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${precheck.userId ?? precheck.id}`}))`;

    const payment = await tx.pixPlanPayment.findUnique({
      where: { stripePaymentIntentId: trimmedPi },
    });
    if (!payment) {
      return { status: "not_found" as const };
    }
    if (payment.status !== "PAID") {
      return { status: "already_revoked" as const };
    }

    await tx.pixPlanPayment.update({
      where: { id: payment.id },
      data: {
        status: revocationStatus,
        revokedAt: now,
      },
    });

    const ownerUserId = payment.userId;
    if (!ownerUserId) {
      return { status: "revoked_to_free" as const, upgradeToRefund: null };
    }

    const sub = await tx.subscription.findUnique({
      where: { userId: ownerUserId },
    });

    // Record refund/dispute by CRP when triggered directly via Stripe webhook (outside Admin approval flow)
    if (!options?.skipCascadeAndHistory && tx.planRefundRecord) {
      const existingRecord = await tx.planRefundRecord.findFirst({
        where: {
          OR: [
            { stripePaymentIntentId: trimmedPi },
            { stripeUpgradePaymentIntentId: trimmedPi },
          ],
          status: { in: ["APPROVED", "COMPLETED", "DISPUTED"] },
        },
        select: { id: true },
      });

      if (!existingRecord) {
        const [cfg, userRow] = await Promise.all([
          tx.clinicScheduleConfig?.findUnique({
            where: { userId: ownerUserId },
            select: { crpCode: true, professionalRegistry: true },
          }) ?? Promise.resolve(null),
          tx.user?.findUnique({
            where: { id: ownerUserId },
            select: { email: true, name: true },
          }) ?? Promise.resolve(null),
        ]);
        const crp = parseCrpNormalized(cfg?.crpCode, cfg?.professionalRegistry);
        const item = payment.kind === "UPGRADE" ? "UPGRADE" : payment.tier === "ULTRA" ? "ULTRA" : "PRO";
        const priorByCrp = crp
          ? await tx.planRefundRecord.findFirst({
              where: {
                crpNormalized: crp.crpNormalized,
                item,
                status: { in: ["APPROVED", "COMPLETED", "DISPUTED"] },
              },
              select: { id: true },
            })
          : null;

        await tx.planRefundRecord.create({
          data: {
            userId: payment.userId,
            userEmailSnapshot: userRow?.email ?? null,
            userNameSnapshot: userRow?.name ?? null,
            crpRegion: crp?.crpRegion ?? null,
            crpNumber: crp?.crpNumber ?? null,
            crpNormalized: crp?.crpNormalized ?? null,
            item,
            scope: payment.kind === "UPGRADE" ? "UPGRADE_ONLY" : "FULL",
            paymentMethod: "PIX",
            interval: payment.interval,
            amountCents: payment.amountCents,
            status: revocationStatus === "DISPUTED" ? "DISPUTED" : "COMPLETED",
            isRepeatedRefund: Boolean(priorByCrp),
            stripePaymentIntentId: payment.kind === "UPGRADE" ? null : trimmedPi,
            stripeUpgradePaymentIntentId: payment.kind === "UPGRADE" ? trimmedPi : null,
            requestedAt: now,
            resolvedAt: now,
          },
        });
      }
    }

    if (!sub || sub.billingSource !== "PIX_PREPAID") {
      return { status: "revoked_to_free" as const, upgradeToRefund: null };
    }

    if (payment.kind === "UPGRADE") {
      if (sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() > now.getTime()) {
        await tx.subscription.update({
          where: { userId: ownerUserId },
          data: {
            plan: "PRO",
            status: "ACTIVE",
          },
        });
        return { status: "reverted_to_pro" as const, currentPeriodEnd: sub.currentPeriodEnd };
      }

      await tx.subscription.update({
        where: { userId: ownerUserId },
        data: {
          plan: "FREE",
          status: "INACTIVE",
          currentPeriodEnd: null,
          interval: null,
          expirationNoticeSentFor: null,
        },
      });
      return { status: "revoked_to_free" as const, upgradeToRefund: null };
    }

    // NEW_PERIOD revoked (refunded or disputed): find any active PAID UPGRADE in the same period to auto-refund
    let upgradeToRefund: { id: string; stripePaymentIntentId: string } | null = null;
    if (!options?.skipCascadeAndHistory && tx.pixPlanPayment.findMany) {
      const paidUpgrades = await tx.pixPlanPayment.findMany({
        where: {
          userId: ownerUserId,
          kind: "UPGRADE",
          status: "PAID",
        },
      });
      const matchingUpgrade = paidUpgrades.find(
        (u) =>
          u.stripePaymentIntentId &&
          u.stripePaymentIntentId !== trimmedPi &&
          u.grantedUntil.getTime() === payment.grantedUntil.getTime(),
      );
      if (matchingUpgrade && matchingUpgrade.stripePaymentIntentId) {
        await tx.pixPlanPayment.update({
          where: { id: matchingUpgrade.id },
          data: { status: "REFUNDED", revokedAt: now },
        });
        upgradeToRefund = {
          id: matchingUpgrade.id,
          stripePaymentIntentId: matchingUpgrade.stripePaymentIntentId,
        };
      }
    }

    await tx.subscription.update({
      where: { userId: ownerUserId },
      data: {
        plan: "FREE",
        status: "INACTIVE",
        currentPeriodEnd: null,
        interval: null,
        expirationNoticeSentFor: null,
      },
    });
    return { status: "revoked_to_free" as const, upgradeToRefund };
  });

  if (txResult.status !== "revoked_to_free" || !txResult.upgradeToRefund) {
    return txResult.status === "revoked_to_free"
      ? { status: "revoked_to_free", cascadedUpgradeRefundId: null }
      : txResult;
  }

  // Cascade automatic refund ONLY to the non-disputed paid UPGRADE (never refunding the disputed Pro payment)
  const stripe = getStripe();
  let cascadedUpgradeRefundId: string | null = null;
  try {
    const refund = await stripe.refunds.create(
      {
        payment_intent: txResult.upgradeToRefund.stripePaymentIntentId,
        reason: "requested_by_customer",
      },
      { idempotencyKey: `psiquia-cascade-upgrade-refund-${txResult.upgradeToRefund.id}` },
    );
    cascadedUpgradeRefundId = refund.id;
  } catch (err) {
    const stripeCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (stripeCode !== "charge_already_refunded") {
      throw err;
    }
  }

  return { status: "revoked_to_free", cascadedUpgradeRefundId };
}
