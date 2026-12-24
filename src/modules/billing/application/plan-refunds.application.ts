import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/shared/database/prisma";
import { getStripe, getStripePriceId } from "@/modules/billing/infrastructure/stripe";
import {
  BILLING_PLANS,
  getPixUpgradePriceCents,
  isProSubscription,
  resolveActivePlan,
  type BillingInterval,
  type PaidPlanTier,
} from "@/modules/billing/domain/billing";
import { revokePixPlanPaymentByPaymentIntent } from "@/modules/billing/application/pix-billing.application";

export const REFUND_WINDOW_DAYS = 7;
const REFUND_WINDOW_MS = REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export type RefundScope = "UPGRADE_ONLY" | "FULL";
export type RefundItem = "PRO" | "ULTRA" | "UPGRADE";

export interface ParsedCrp {
  crpRegion: string;
  crpNumber: string;
  crpNormalized: string;
}

export interface RefundEligibilityDTO {
  canRequestUpgradeRefund: boolean;
  canRequestFullRefund: boolean;
  upgradeAmountCents: number | null;
  fullAmountCents: number | null;
  hasPendingUpgradeRefund: boolean;
  hasPendingFullRefund: boolean;
}

/**
 * Extracts normalized CRP region and number (e.g. `"CRP 06/123456"` -> `{ crpRegion: "06", crpNumber: "123456", crpNormalized: "06/123456" }`).
 */
export function parseCrpRegionAndNumber(
  crpCode?: string | null,
  professionalRegistry?: string | null,
): ParsedCrp | null {
  const candidates = [crpCode, professionalRegistry];
  for (const raw of candidates) {
    if (!raw) continue;
    const match = /(\d{2})\s*[/\-]\s*(\d{4,8})/.exec(raw.trim());
    if (match) {
      const crpRegion = match[1];
      const crpNumber = match[2];
      return {
        crpRegion,
        crpNumber,
        crpNormalized: `${crpRegion}/${crpNumber}`,
      };
    }
  }
  return null;
}

function extractInvoicePaymentIntentId(invoice: Stripe.Invoice): string | null {
  const withPayments = invoice as Stripe.Invoice & {
    payments?: {
      data?: Array<{
        payment?: {
          payment_intent?: string | Stripe.PaymentIntent | null;
        } | null;
      }>;
    } | null;
    payment_intent?: string | Stripe.PaymentIntent | null;
  };

  const firstPaymentPi = withPayments.payments?.data?.[0]?.payment?.payment_intent;
  if (typeof firstPaymentPi === "string" && firstPaymentPi.trim()) return firstPaymentPi.trim();
  if (firstPaymentPi && typeof firstPaymentPi === "object" && typeof firstPaymentPi.id === "string" && firstPaymentPi.id.trim()) {
    return firstPaymentPi.id.trim();
  }

  const legacyPi = withPayments.payment_intent;
  if (typeof legacyPi === "string" && legacyPi.trim()) return legacyPi.trim();
  if (legacyPi && typeof legacyPi === "object" && typeof legacyPi.id === "string" && legacyPi.id.trim()) {
    return legacyPi.id.trim();
  }

  return null;
}

async function issueIdempotentStripeRefund(
  stripe: Stripe,
  paymentIntentId: string,
  idempotencyKey: string,
): Promise<string | null> {
  try {
    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        reason: "requested_by_customer",
      },
      { idempotencyKey },
    );
    return refund.id;
  } catch (err) {
    const stripeCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (stripeCode === "charge_already_refunded") {
      return null;
    }
    throw err;
  }
}

/**
 * Computes fixed-amount 7-day refund eligibility for the signed-in professional.
 * Never allows arbitrary user-entered amounts.
 */
export async function getRefundEligibilityForUserId(
  userId: string,
  now: Date = new Date(),
): Promise<RefundEligibilityDTO> {
  const empty: RefundEligibilityDTO = {
    canRequestUpgradeRefund: false,
    canRequestFullRefund: false,
    upgradeAmountCents: null,
    fullAmountCents: null,
    hasPendingUpgradeRefund: false,
    hasPendingFullRefund: false,
  };

  const [sub, pendingRequests] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.planRefundRecord.findMany({
      where: { userId, status: "PENDING" },
      select: { scope: true },
    }),
  ]);

  const hasPendingUpgradeRefund = pendingRequests.some((r) => r.scope === "UPGRADE_ONLY");
  const hasPendingFullRefund = pendingRequests.some((r) => r.scope === "FULL");

  if (!sub || !isProSubscription(sub, now)) {
    return { ...empty, hasPendingUpgradeRefund, hasPendingFullRefund };
  }

  const cutoff = new Date(now.getTime() - REFUND_WINDOW_MS);

  if (sub.billingSource === "PIX_PREPAID") {
    const paidPayments = await prisma.pixPlanPayment.findMany({
      where: { userId, status: "PAID" },
      orderBy: { created_at: "desc" },
      take: 5,
    });

    const periodPayment = paidPayments.find((p) => p.kind === "NEW_PERIOD");
    const upgradePayment = paidPayments.find((p) => p.kind === "UPGRADE");

    const upgradeWithin7Days = Boolean(
      upgradePayment && upgradePayment.grantedFrom.getTime() >= cutoff.getTime(),
    );
    const fullWithin7Days = Boolean(
      periodPayment && periodPayment.grantedFrom.getTime() >= cutoff.getTime(),
    );

    const upgradeAmountCents = upgradeWithin7Days && upgradePayment ? upgradePayment.amountCents : null;
    const fullAmountCents = fullWithin7Days && periodPayment
      ? periodPayment.amountCents + (upgradePayment ? upgradePayment.amountCents : 0)
      : null;

    return {
      canRequestUpgradeRefund: upgradeWithin7Days && !hasPendingUpgradeRefund,
      canRequestFullRefund: fullWithin7Days && !hasPendingFullRefund,
      upgradeAmountCents,
      fullAmountCents,
      hasPendingUpgradeRefund,
      hasPendingFullRefund,
    };
  }

  // Recurring Stripe Card subscription
  if (!sub.stripeSubscriptionId) {
    return { ...empty, hasPendingUpgradeRefund, hasPendingFullRefund };
  }

  const interval: BillingInterval = sub.interval === "yearly" ? "yearly" : "monthly";
  const activeTier: PaidPlanTier = resolveActivePlan(sub, now) === "ULTRA" ? "ULTRA" : "PRO";
  const createdWithin7Days = sub.created_at.getTime() >= cutoff.getTime();

  const hasPaidUpgradeWithin7Days = Boolean(
    activeTier === "ULTRA" &&
      sub.cardUpgradePaymentIntentId &&
      sub.cardUpgradeForSubscriptionId === sub.stripeSubscriptionId &&
      sub.cardUpgradePaidAt &&
      sub.cardUpgradePaidAt.getTime() >= cutoff.getTime() &&
      typeof sub.cardUpgradeAmountCents === "number" &&
      sub.cardUpgradeAmountCents > 0,
  );

  const canRequestUpgradeRefund = hasPaidUpgradeWithin7Days && !hasPendingUpgradeRefund;
  const canRequestFullRefund = createdWithin7Days && !hasPendingFullRefund;

  return {
    canRequestUpgradeRefund,
    canRequestFullRefund,
    upgradeAmountCents: canRequestUpgradeRefund ? sub.cardUpgradeAmountCents! : null,
    fullAmountCents: canRequestFullRefund ? BILLING_PLANS[activeTier][interval].amountCents : null,
    hasPendingUpgradeRefund,
    hasPendingFullRefund,
  };
}

export type CreateRefundRequestResult =
  | { ok: true; recordId: string; isRepeatedRefund: boolean }
  | { ok: false; message: string };

/**
 * Creates a `PENDING` 7-day refund request for the professional.
 * Never auto-denies repeated refunds — only flags `isRepeatedRefund = true` for Admin review.
 */
export async function createPlanRefundRequestForUser(
  userId: string,
  scope: RefundScope,
  now: Date = new Date(),
): Promise<CreateRefundRequestResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      subscription: true,
      scheduleConfig: {
        select: {
          crpCode: true,
          professionalRegistry: true,
        },
      },
    },
  });

  if (!user || !user.subscription || !isProSubscription(user.subscription, now)) {
    return { ok: false, message: "Nenhum plano pago ativo encontrado para solicitar reembolso." };
  }

  const sub = user.subscription;
  const parsedCrp = parseCrpRegionAndNumber(
    user.scheduleConfig?.crpCode,
    user.scheduleConfig?.professionalRegistry,
  );
  const cutoff = new Date(now.getTime() - REFUND_WINDOW_MS);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`refund-req:${userId}`}))`;

    const existingPending = await tx.planRefundRecord.findFirst({
      where: { userId, scope, status: "PENDING" },
      select: { id: true },
    });
    if (existingPending) {
      return { ok: false as const, message: "Já existe um pedido de reembolso pendente de análise para esta opção." };
    }

    let item: RefundItem;
    let amountCents: number;
    let paymentMethod: "PIX" | "CARD";
    let interval: BillingInterval = sub.interval === "yearly" ? "yearly" : "monthly";
    let stripePaymentIntentId: string | null = null;
    let stripeUpgradePaymentIntentId: string | null = null;
    let stripeSubscriptionId: string | null = null;

    if (sub.billingSource === "PIX_PREPAID") {
      paymentMethod = "PIX";
      const paidPayments = await tx.pixPlanPayment.findMany({
        where: { userId, status: "PAID" },
        orderBy: { created_at: "desc" },
        take: 5,
      });
      const periodPayment = paidPayments.find((p) => p.kind === "NEW_PERIOD");
      const upgradePayment = paidPayments.find((p) => p.kind === "UPGRADE");

      if (scope === "UPGRADE_ONLY") {
        if (!upgradePayment || upgradePayment.grantedFrom.getTime() < cutoff.getTime()) {
          return {
            ok: false as const,
            message: "O prazo de 7 dias para reembolso do upgrade já expirou ou não há upgrade elegível.",
          };
        }
        item = "UPGRADE";
        amountCents = upgradePayment.amountCents;
        interval = upgradePayment.interval === "yearly" ? "yearly" : "monthly";
        stripeUpgradePaymentIntentId = upgradePayment.stripePaymentIntentId;
      } else {
        if (!periodPayment || periodPayment.grantedFrom.getTime() < cutoff.getTime()) {
          return {
            ok: false as const,
            message: "O prazo de 7 dias para reembolso total a partir da compra do plano já expirou.",
          };
        }
        item = periodPayment.tier === "ULTRA" ? "ULTRA" : "PRO";
        amountCents = periodPayment.amountCents + (upgradePayment ? upgradePayment.amountCents : 0);
        interval = periodPayment.interval === "yearly" ? "yearly" : "monthly";
        stripePaymentIntentId = periodPayment.stripePaymentIntentId;
        stripeUpgradePaymentIntentId = upgradePayment?.stripePaymentIntentId ?? null;
      }
    } else {
      paymentMethod = "CARD";
      if (!sub.stripeSubscriptionId) {
        return { ok: false as const, message: "Assinatura Stripe não localizada para esta conta." };
      }
      stripeSubscriptionId = sub.stripeSubscriptionId;
      const activeTier: PaidPlanTier = resolveActivePlan(sub, now) === "ULTRA" ? "ULTRA" : "PRO";

      if (scope === "UPGRADE_ONLY") {
        const hasEligibleCardUpgrade = Boolean(
          activeTier === "ULTRA" &&
            sub.cardUpgradePaymentIntentId &&
            sub.cardUpgradeForSubscriptionId === sub.stripeSubscriptionId &&
            sub.cardUpgradePaidAt &&
            sub.cardUpgradePaidAt.getTime() >= cutoff.getTime() &&
            typeof sub.cardUpgradeAmountCents === "number" &&
            sub.cardUpgradeAmountCents > 0,
        );
        if (!hasEligibleCardUpgrade) {
          return {
            ok: false as const,
            message: "Não há upgrade pago recente dentro do prazo de 7 dias elegível para reembolso.",
          };
        }
        item = "UPGRADE";
        amountCents = sub.cardUpgradeAmountCents!;
        stripeUpgradePaymentIntentId = sub.cardUpgradePaymentIntentId!;
      } else {
        if (sub.created_at.getTime() < cutoff.getTime()) {
          return {
            ok: false as const,
            message: "O prazo de 7 dias para reembolso total da assinatura já expirou.",
          };
        }
        item = activeTier;
        amountCents = BILLING_PLANS[activeTier][interval].amountCents;
        if (
          sub.cardUpgradePaymentIntentId &&
          sub.cardUpgradeForSubscriptionId === sub.stripeSubscriptionId
        ) {
          stripeUpgradePaymentIntentId = sub.cardUpgradePaymentIntentId;
        }
      }
    }

    // Check previous refunds/disputes by normalized CRP (region + number) and item — even across deleted/other accounts
    let isRepeatedRefund = false;
    if (parsedCrp) {
      const prior = await tx.planRefundRecord.findFirst({
        where: {
          crpNormalized: parsedCrp.crpNormalized,
          item,
          status: { in: ["APPROVED", "COMPLETED", "DISPUTED"] },
        },
        select: { id: true },
      });
      isRepeatedRefund = Boolean(prior);
    }

    const created = await tx.planRefundRecord.create({
      data: {
        userId: user.id,
        userEmailSnapshot: user.email,
        userNameSnapshot: user.name,
        crpRegion: parsedCrp?.crpRegion ?? null,
        crpNumber: parsedCrp?.crpNumber ?? null,
        crpNormalized: parsedCrp?.crpNormalized ?? null,
        item,
        scope,
        paymentMethod,
        interval,
        amountCents,
        status: "PENDING",
        isRepeatedRefund,
        stripePaymentIntentId,
        stripeUpgradePaymentIntentId,
        stripeSubscriptionId,
        requestedAt: now,
      },
      select: { id: true },
    });

    return { ok: true as const, recordId: created.id, isRepeatedRefund };
  });
}

export type ApproveRefundResult =
  | { ok: true; stripeRefundIds: string[]; message: string }
  | { ok: false; alreadyResolved?: boolean; message: string };

/**
 * Admin approval of a `PENDING` refund request.
 * Uses advisory lock + idempotency keys so the Stripe refund is NEVER executed twice.
 * Supports both Pix (`UPGRADE_ONLY` / `FULL`) and Card (`UPGRADE_ONLY` back to Pro without proration / `FULL` cancel + refund invoices).
 */
export async function approvePlanRefundRequest(
  refundRecordId: string,
  adminUserId: string,
  now: Date = new Date(),
): Promise<ApproveRefundResult> {
  // Atomically claim the PENDING record inside an advisory lock to prevent double refunds
  const claim = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`refund-approve:${refundRecordId}`}))`;
    const record = await tx.planRefundRecord.findUnique({ where: { id: refundRecordId } });
    if (!record) {
      return { status: "not_found" as const };
    }
    if (record.status !== "PENDING") {
      return { status: "already_resolved" as const, currentStatus: record.status };
    }
    await tx.planRefundRecord.update({
      where: { id: refundRecordId },
      data: { status: "APPROVED", resolvedByUserId: adminUserId },
    });
    return { status: "claimed" as const, record };
  });

  if (claim.status === "not_found") {
    return { ok: false, message: "Pedido de reembolso não encontrado." };
  }
  if (claim.status === "already_resolved") {
    return {
      ok: false,
      alreadyResolved: true,
      message: "Este pedido de reembolso já foi processado anteriormente.",
    };
  }

  const record = claim.record;
  const stripe = getStripe();
  const refundIds: string[] = [];

  try {
    if (record.paymentMethod === "PIX") {
      if (record.scope === "UPGRADE_ONLY") {
        if (!record.stripeUpgradePaymentIntentId) {
          throw new Error("PaymentIntent do upgrade Pix ausente para estorno.");
        }
        const refundId = await issueIdempotentStripeRefund(
          stripe,
          record.stripeUpgradePaymentIntentId,
          `psiquia-admin-refund-upgrade-${record.id}`,
        );
        if (refundId) refundIds.push(refundId);
        await revokePixPlanPaymentByPaymentIntent(record.stripeUpgradePaymentIntentId, "REFUNDED", now, {
          skipCascadeAndHistory: true,
        });
      } else {
        // FULL Pix refund: refund period payment + upgrade payment (if any) and revert to FREE
        if (!record.stripePaymentIntentId) {
          throw new Error("PaymentIntent do plano Pix ausente para estorno.");
        }
        const mainRefundId = await issueIdempotentStripeRefund(
          stripe,
          record.stripePaymentIntentId,
          `psiquia-admin-refund-full-${record.id}`,
        );
        if (mainRefundId) refundIds.push(mainRefundId);

        if (record.stripeUpgradePaymentIntentId) {
          const upgRefundId = await issueIdempotentStripeRefund(
            stripe,
            record.stripeUpgradePaymentIntentId,
            `psiquia-admin-refund-full-upgrade-${record.id}`,
          );
          if (upgRefundId) refundIds.push(upgRefundId);
          await revokePixPlanPaymentByPaymentIntent(record.stripeUpgradePaymentIntentId, "REFUNDED", now, {
            skipCascadeAndHistory: true,
          });
        }

        await revokePixPlanPaymentByPaymentIntent(record.stripePaymentIntentId, "REFUNDED", now, {
          skipCascadeAndHistory: true,
        });
      }
    } else {
      // CARD subscription refund via Stripe API
      if (!record.stripeSubscriptionId) {
        throw new Error("Assinatura Stripe ausente para estorno no cartão.");
      }

      const interval: BillingInterval = record.interval === "yearly" ? "yearly" : "monthly";
      const cutoffUnix = Math.floor((now.getTime() - REFUND_WINDOW_MS) / 1000);

      if (record.scope === "UPGRADE_ONLY") {
        const proPriceId = getStripePriceId(interval, "PRO");
        if (!proPriceId) {
          throw new Error("Preço do plano Pro não configurado no Stripe para retornar a assinatura.");
        }

        const stripeSub = await stripe.subscriptions.retrieve(record.stripeSubscriptionId);
        const firstItemId = stripeSub.items?.data?.[0]?.id;
        if (!firstItemId) {
          throw new Error("Item da assinatura Stripe não encontrado.");
        }

        // Revert subscription back to PRO price WITHOUT creating a new charge in the current period
        await stripe.subscriptions.update(record.stripeSubscriptionId, {
          items: [{ id: firstItemId, price: proPriceId }],
          proration_behavior: "none",
          metadata: {
            ...(stripeSub.metadata ?? {}),
            tier: "PRO",
          },
        });

        // Refund ONLY the paid upgrade payment — NEVER refund the main monthly/yearly subscription invoice
        if (record.stripeUpgradePaymentIntentId) {
          const refundId = await issueIdempotentStripeRefund(
            stripe,
            record.stripeUpgradePaymentIntentId,
            `psiquia-admin-card-refund-upgrade-${record.id}`,
          );
          if (refundId) refundIds.push(refundId);
        } else {
          // Legacy fallback: strictly only invoices with billing_reason === "subscription_update"
          const invoices = await stripe.invoices.list({
            subscription: record.stripeSubscriptionId,
            status: "paid",
            limit: 10,
            expand: ["data.payments"],
          });

          const upgradeInvoice = (invoices.data ?? []).find(
            (inv) =>
              inv.billing_reason === "subscription_update" &&
              inv.amount_paid > 0 &&
              inv.created >= cutoffUnix,
          );
          if (upgradeInvoice) {
            const pi = extractInvoicePaymentIntentId(upgradeInvoice);
            if (pi) {
              const refundId = await issueIdempotentStripeRefund(
                stripe,
                pi,
                `psiquia-admin-card-refund-upgrade-${record.id}`,
              );
              if (refundId) refundIds.push(refundId);
            }
          }
        }

        if (record.userId) {
          await prisma.subscription.updateMany({
            where: { userId: record.userId },
            data: {
              plan: "PRO",
              stripePriceId: proPriceId,
              status: "ACTIVE",
              cardUpgradePaymentIntentId: null,
              cardUpgradeAmountCents: null,
              cardUpgradePaidAt: null,
              cardUpgradeForSubscriptionId: null,
            },
          });
        }
      } else {
        // FULL card refund: cancel subscription immediately + refund paid invoices from the current 7-day period
        await stripe.subscriptions.cancel(record.stripeSubscriptionId);

        const invoices = await stripe.invoices.list({
          subscription: record.stripeSubscriptionId,
          status: "paid",
          limit: 10,
          expand: ["data.payments"],
        });

        const periodInvoices = (invoices.data ?? []).filter(
          (inv) => inv.amount_paid > 0 && inv.created >= cutoffUnix,
        );

        const refundedPis = new Set<string>();
        for (const inv of periodInvoices) {
          const pi = extractInvoicePaymentIntentId(inv);
          if (!pi || refundedPis.has(pi)) continue;
          refundedPis.add(pi);
          const refundId = await issueIdempotentStripeRefund(
            stripe,
            pi,
            `psiquia-admin-card-refund-full-${record.id}-${inv.id}`,
          );
          if (refundId) refundIds.push(refundId);
        }

        if (record.stripeUpgradePaymentIntentId && !refundedPis.has(record.stripeUpgradePaymentIntentId)) {
          const upgRefundId = await issueIdempotentStripeRefund(
            stripe,
            record.stripeUpgradePaymentIntentId,
            `psiquia-admin-card-refund-full-upgrade-${record.id}`,
          );
          if (upgRefundId) refundIds.push(upgRefundId);
        }

        if (record.userId) {
          await prisma.subscription.updateMany({
            where: { userId: record.userId },
            data: {
              plan: "FREE",
              status: "CANCELED",
              cancelAtPeriodEnd: false,
              cardUpgradePaymentIntentId: null,
              cardUpgradeAmountCents: null,
              cardUpgradePaidAt: null,
              cardUpgradeForSubscriptionId: null,
            },
          });
        }
      }
    }

    await prisma.planRefundRecord.update({
      where: { id: record.id },
      data: {
        status: "COMPLETED",
        resolvedAt: now,
        resolvedByUserId: adminUserId,
        stripeRefundIds: refundIds,
      },
    });

    return {
      ok: true,
      stripeRefundIds: refundIds,
      message:
        record.scope === "UPGRADE_ONLY"
          ? "Reembolso do upgrade aprovado e executado na Stripe. O plano retornou ao Psiquia Pro."
          : "Reembolso total aprovado e executado na Stripe. A conta retornou ao Plano Gratuito.",
    };
  } catch (error) {
    // Roll back claim to PENDING only if no Stripe refund succeeded yet
    if (refundIds.length === 0) {
      await prisma.planRefundRecord
        .update({
          where: { id: record.id },
          data: { status: "PENDING" },
        })
        .catch(() => {});
    }
    throw error;
  }
}

function extractSubscriptionIdFromDisputeInvoice(invoice: Stripe.Invoice): string | null {
  const modern = invoice as Stripe.Invoice & {
    parent?: {
      subscription_details?: {
        subscription?: string | Stripe.Subscription | null;
      } | null;
    } | null;
    subscription?: string | Stripe.Subscription | null;
  };
  const modernSub = modern.parent?.subscription_details?.subscription;
  if (typeof modernSub === "string" && modernSub.trim()) return modernSub.trim();
  if (modernSub && typeof modernSub === "object" && "id" in modernSub && modernSub.id.trim()) {
    return modernSub.id.trim();
  }
  if (typeof modern.subscription === "string" && modern.subscription.trim()) {
    return modern.subscription.trim();
  }
  if (modern.subscription && typeof modern.subscription === "object" && "id" in modern.subscription && modern.subscription.id.trim()) {
    return modern.subscription.id.trim();
  }
  return null;
}

export type CardDisputeResult =
  | { status: "not_subscription" }
  | { status: "already_processed" }
  | { status: "subscription_replaced_or_missing" }
  | { status: "reverted_to_pro"; subscriptionId: string }
  | { status: "disputed_and_canceled"; subscriptionId: string; cascadedUpgradeRefundId?: string | null };

/**
 * Handles `charge.dispute.created` for recurring Card subscriptions on Stripe API `2025-03-31.basil`+ (`2026-11-18.endive`).
 * - Resolves Dispute -> PaymentIntent -> InvoicePayment (`stripe.invoicePayments.list`) -> Invoice -> Subscription.
 * - Upgrade-only dispute (`billing_reason === "subscription_update"`): does NOT cancel the subscription;
 *   reverts to PRO price with `proration_behavior: "none"` (no new charge in current period) unless already canceled.
 * - Main Pro/Ultra dispute: cancels ONLY the exact disputed subscription immediately, reverts local plan to `FREE`,
 *   and auto-refunds any non-disputed paid upgrade invoice from the same period (checking both local DB and Stripe disputes).
 * - NEVER refunds any payment that is already disputed.
 */
export async function handleCardSubscriptionDisputeCreated(
  dispute: Stripe.Dispute,
  eventId: string,
  now: Date = new Date(),
): Promise<CardDisputeResult> {
  const stripe = getStripe();

  let paymentIntentId: string | null =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent.trim() || null
      : dispute.payment_intent && typeof dispute.payment_intent === "object" && "id" in dispute.payment_intent
        ? dispute.payment_intent.id.trim() || null
        : null;

  if (!paymentIntentId) {
    const chargeId =
      typeof dispute.charge === "string"
        ? dispute.charge.trim()
        : dispute.charge && typeof dispute.charge === "object" && "id" in dispute.charge
          ? dispute.charge.id.trim()
          : "";
    if (chargeId) {
      const charge = await stripe.charges.retrieve(chargeId);
      paymentIntentId =
        typeof charge.payment_intent === "string"
          ? charge.payment_intent.trim() || null
          : charge.payment_intent && typeof charge.payment_intent === "object" && "id" in charge.payment_intent
            ? charge.payment_intent.id.trim() || null
            : null;
    }
  }

  if (!paymentIntentId) {
    return { status: "not_subscription" };
  }

  // 1. Official Stripe API >= 2025-03-31.basil path: list paid InvoicePayments for this PaymentIntent
  let disputedSubscriptionId: string | null = null;
  let isUpgradeInvoice = false;
  let disputedInvoice: Stripe.Invoice | null = null;

  const invoicePayments = await stripe.invoicePayments.list({
    payment: {
      type: "payment_intent",
      payment_intent: paymentIntentId,
    },
    status: "paid",
    limit: 5,
    expand: ["data.invoice"],
  });

  const firstMatch = invoicePayments.data?.[0];
  if (firstMatch?.invoice) {
    const rawInvoice =
      typeof firstMatch.invoice === "string"
        ? await stripe.invoices.retrieve(firstMatch.invoice)
        : firstMatch.invoice;

    if (!("deleted" in rawInvoice && rawInvoice.deleted)) {
      disputedInvoice = rawInvoice as Stripe.Invoice;
      disputedSubscriptionId = extractSubscriptionIdFromDisputeInvoice(disputedInvoice);
      isUpgradeInvoice = disputedInvoice.billing_reason === "subscription_update";
    }
  } else if (stripe.paymentIntents?.retrieve) {
    // 2. Standalone card_plan_upgrade PaymentIntent (no subscription invoice — carries metadata.kind === "card_plan_upgrade")
    try {
      const piObj = await stripe.paymentIntents.retrieve(paymentIntentId);
      if (piObj?.metadata?.kind === "card_plan_upgrade" && piObj.metadata.subscriptionId?.trim()) {
        disputedSubscriptionId = piObj.metadata.subscriptionId.trim();
        isUpgradeInvoice = true;
      }
    } catch {
      // Non-subscription PaymentIntent or unavailable in mock -> ignore
    }
  }

  if (!disputedSubscriptionId) {
    return { status: "not_subscription" };
  }

  const matchedLocalSub = await prisma.subscription.findFirst({
    where: { stripeSubscriptionId: disputedSubscriptionId },
    select: { userId: true },
  });

  if (!matchedLocalSub) {
    // Either no local subscription or user already replaced it with a newer subscription — never touch a newer one.
    return { status: "subscription_replaced_or_missing" };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${matchedLocalSub.userId}`}))`;

    if (eventId && tx.processedStripeEvent) {
      const alreadyEvent = await tx.processedStripeEvent.findUnique({
        where: { eventId },
        select: { eventId: true },
      });
      if (alreadyEvent) {
        return { status: "already_processed" as const };
      }
    }

    const alreadyDisputed = await tx.planRefundRecord.findFirst({
      where: {
        stripePaymentIntentId: paymentIntentId,
        status: "DISPUTED",
      },
      select: { id: true },
    });
    if (alreadyDisputed) {
      return { status: "already_processed" as const };
    }

    const currentSub = await tx.subscription.findUnique({
      where: { userId: matchedLocalSub.userId },
    });
    if (!currentSub || currentSub.stripeSubscriptionId !== disputedSubscriptionId) {
      return { status: "subscription_replaced_or_missing" as const };
    }

    const interval: BillingInterval = currentSub.interval === "yearly" ? "yearly" : "monthly";
    const [cfg, userRow] = await Promise.all([
      tx.clinicScheduleConfig?.findUnique({
        where: { userId: matchedLocalSub.userId },
        select: { crpCode: true, professionalRegistry: true },
      }) ?? Promise.resolve(null),
      tx.user?.findUnique({
        where: { id: matchedLocalSub.userId },
        select: { email: true, name: true },
      }) ?? Promise.resolve(null),
    ]);
    const crp = parseCrpRegionAndNumber(cfg?.crpCode, cfg?.professionalRegistry);

    if (isUpgradeInvoice) {
      const priorByCrp = crp
        ? await tx.planRefundRecord.findFirst({
            where: {
              crpNormalized: crp.crpNormalized,
              item: "UPGRADE",
              status: { in: ["APPROVED", "COMPLETED", "DISPUTED"] },
            },
            select: { id: true },
          })
        : null;

      await tx.planRefundRecord.create({
        data: {
          userId: matchedLocalSub.userId,
          userEmailSnapshot: userRow?.email ?? null,
          userNameSnapshot: userRow?.name ?? null,
          crpRegion: crp?.crpRegion ?? null,
          crpNumber: crp?.crpNumber ?? null,
          crpNormalized: crp?.crpNormalized ?? null,
          item: "UPGRADE",
          scope: "UPGRADE_ONLY",
          paymentMethod: "CARD",
          interval,
          amountCents: typeof dispute.amount === "number" && dispute.amount > 0 ? dispute.amount : 0,
          status: "DISPUTED",
          isRepeatedRefund: Boolean(priorByCrp),
          stripePaymentIntentId: paymentIntentId,
          stripeUpgradePaymentIntentId: paymentIntentId,
          stripeSubscriptionId: disputedSubscriptionId,
          requestedAt: now,
          resolvedAt: now,
        },
      });

      if (eventId && tx.processedStripeEvent) {
        await tx.processedStripeEvent.create({
          data: {
            eventId,
            eventType: "charge.dispute.created",
          },
        });
      }

      // If Pro dispute arrived first and already canceled the subscription, keep it FREE/CANCELED
      if (currentSub.status === "CANCELED" || currentSub.plan === "FREE") {
        return { status: "already_canceled_stay_free" as const };
      }

      const proPriceId = getStripePriceId(interval, "PRO");
      await tx.subscription.update({
        where: { userId: matchedLocalSub.userId },
        data: {
          plan: "PRO",
          status: "ACTIVE",
          ...(proPriceId ? { stripePriceId: proPriceId } : {}),
          cardUpgradePaymentIntentId: null,
          cardUpgradeAmountCents: null,
          cardUpgradePaidAt: null,
          cardUpgradeForSubscriptionId: null,
        },
      });

      return {
        status: "reverted_to_pro" as const,
        subscriptionId: disputedSubscriptionId,
        interval,
      };
    }

    // Main subscription invoice disputed (Pro or Ultra)
    const item: RefundItem = currentSub.plan?.toUpperCase() === "ULTRA" ? "ULTRA" : "PRO";
    const standaloneUpgradePi =
      currentSub.cardUpgradePaymentIntentId &&
      currentSub.cardUpgradeForSubscriptionId === disputedSubscriptionId
        ? currentSub.cardUpgradePaymentIntentId
        : null;

    await tx.subscription.update({
      where: { userId: matchedLocalSub.userId },
      data: {
        plan: "FREE",
        status: "CANCELED",
        cancelAtPeriodEnd: false,
        cardUpgradePaymentIntentId: null,
        cardUpgradeAmountCents: null,
        cardUpgradePaidAt: null,
        cardUpgradeForSubscriptionId: null,
      },
    });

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
        userId: matchedLocalSub.userId,
        userEmailSnapshot: userRow?.email ?? null,
        userNameSnapshot: userRow?.name ?? null,
        crpRegion: crp?.crpRegion ?? null,
        crpNumber: crp?.crpNumber ?? null,
        crpNormalized: crp?.crpNormalized ?? null,
        item,
        scope: "FULL",
        paymentMethod: "CARD",
        interval,
        amountCents: typeof dispute.amount === "number" && dispute.amount > 0 ? dispute.amount : 0,
        status: "DISPUTED",
        isRepeatedRefund: Boolean(priorByCrp),
        stripePaymentIntentId: paymentIntentId,
        stripeSubscriptionId: disputedSubscriptionId,
        requestedAt: now,
        resolvedAt: now,
      },
    });

    if (eventId && tx.processedStripeEvent) {
      await tx.processedStripeEvent.create({
        data: {
          eventId,
          eventType: "charge.dispute.created",
        },
      });
    }

    return {
      status: "disputed_and_canceled" as const,
      subscriptionId: disputedSubscriptionId,
      wasUltra: currentSub.plan?.toUpperCase() === "ULTRA",
      standaloneUpgradePi,
    };
  });

  if (txResult.status === "already_processed" || txResult.status === "subscription_replaced_or_missing") {
    return txResult;
  }
  if (txResult.status === "already_canceled_stay_free") {
    return { status: "disputed_and_canceled", subscriptionId: disputedSubscriptionId, cascadedUpgradeRefundId: null };
  }

  // Case 1: Upgrade-only dispute -> revert Stripe subscription to PRO without new charge (never cancel)
  if (txResult.status === "reverted_to_pro") {
    const proPriceId = getStripePriceId(txResult.interval, "PRO");
    if (proPriceId) {
      const stripeSub = await stripe.subscriptions.retrieve(disputedSubscriptionId);
      const firstItemId = stripeSub.items?.data?.[0]?.id;
      if (firstItemId) {
        await stripe.subscriptions.update(disputedSubscriptionId, {
          items: [{ id: firstItemId, price: proPriceId }],
          proration_behavior: "none",
          metadata: {
            ...(stripeSub.metadata ?? {}),
            tier: "PRO",
          },
        });
      }
    }
    return { status: "reverted_to_pro", subscriptionId: disputedSubscriptionId };
  }

  // Case 2: Main subscription invoice disputed -> cancel subscription immediately (never refund disputed charge)
  try {
    await stripe.subscriptions.cancel(disputedSubscriptionId);
  } catch (err) {
    const stripeCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (stripeCode !== "resource_missing") {
      throw err;
    }
  }

  // If the subscription had a paid upgrade (standalone Checkout PI or legacy subscription_update invoice)
  // that is NOT disputed, auto-refund ONLY the upgrade
  let cascadedUpgradeRefundId: string | null = null;
  if (txResult.wasUltra) {
    let upgradePi: string | null = txResult.standaloneUpgradePi ?? null;

    if (!upgradePi) {
      const invoices = await stripe.invoices.list({
        subscription: disputedSubscriptionId,
        status: "paid",
        limit: 10,
        expand: ["data.payments"],
      });

      const disputedInvoiceCreated = typeof disputedInvoice?.created === "number" ? disputedInvoice.created : 0;
      const upgradeInvoice = (invoices.data ?? []).find(
        (inv) =>
          inv.id !== disputedInvoice?.id &&
          inv.billing_reason === "subscription_update" &&
          inv.amount_paid > 0 &&
          inv.created >= disputedInvoiceCreated,
      );
      if (upgradeInvoice) {
        upgradePi = extractInvoicePaymentIntentId(upgradeInvoice);
      }
    }

    if (upgradePi && upgradePi !== paymentIntentId) {
      // 1. Check local DB (in case upgrade dispute arrived first)
      const alreadyDisputedLocally = await prisma.planRefundRecord.findFirst({
        where: {
          stripePaymentIntentId: upgradePi,
          status: { in: ["DISPUTED", "COMPLETED", "APPROVED"] },
        },
        select: { id: true },
      });

      if (!alreadyDisputedLocally) {
        // 2. Check Stripe disputes for this upgrade PaymentIntent
        const existingStripeDisputes = await stripe.disputes.list({
          payment_intent: upgradePi,
          limit: 1,
        });
        const hasStripeDispute = (existingStripeDisputes.data?.length ?? 0) > 0;

        if (!hasStripeDispute) {
          try {
            const refund = await stripe.refunds.create(
              {
                payment_intent: upgradePi,
                reason: "requested_by_customer",
              },
              {
                idempotencyKey: `psiquia-card-dispute-cascade-upgrade-${disputedSubscriptionId}-${upgradePi}`,
              },
            );
            cascadedUpgradeRefundId = refund.id;
          } catch (err) {
            const stripeCode =
              typeof err === "object" && err !== null && "code" in err
                ? (err as { code?: unknown }).code
                : undefined;
            if (stripeCode !== "charge_already_refunded" && stripeCode !== "charge_disputed") {
              throw err;
            }
          }
        }
      }
    }
  }

  return {
    status: "disputed_and_canceled",
    subscriptionId: disputedSubscriptionId,
    cascadedUpgradeRefundId,
  };
}
