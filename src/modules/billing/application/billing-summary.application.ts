import "server-only";
import { prisma } from "@/shared/database";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { isAdminAccount } from "@/modules/authentication/domain/professional-access";
import {
  FREE_APPOINTMENT_LIMIT,
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  canCreateAppointment,
  getMarketplaceCommissionPercent,
  normalizeStripeStatus,
  resolveActivePlan,
  type BillingInterval,
  type BillingSource,
  type BillingSummaryDTO,
  type PlanTier,
  type SubscriptionStatus,
} from "@/modules/billing/domain/billing";
import { isStripeConfigured } from "@/modules/billing/infrastructure/stripe";
import { getRefundEligibilityForUserId } from "@/modules/billing/application/plan-refunds.application";
import { computeFounderOfferStatus } from "@/modules/billing/application/founder-offer.application";

export function parseStoredInterval(
  value: string | null | undefined,
): BillingInterval | null {
  if (value === "monthly" || value === "yearly") return value;
  return null;
}

export function parseStoredStatus(
  value: string | null | undefined,
): SubscriptionStatus {
  const upper = value?.trim().toUpperCase();
  switch (upper) {
    case "ACTIVE":
    case "TRIALING":
    case "PAST_DUE":
    case "CANCELED":
    case "UNPAID":
    case "INCOMPLETE":
    case "INACTIVE":
      return upper;
    default:
      return normalizeStripeStatus(value);
  }
}

export function isRealStripeCustomerId(
  id?: string | null,
): id is string {
  return Boolean(id && id.startsWith("cus_"));
}

/**
 * Builds the billing summary for a verified `userId`, used by Server Components
 * and the checkout sync flow.
 */
export async function getBillingSummaryForUserId(
  userId: string,
): Promise<BillingSummaryDTO> {
  const [subscription, appointmentCount, user, refundEligibility, founderOffer] =
    await Promise.all([
      prisma.subscription.findUnique({ where: { userId } }),
      prisma.appointment.count({ where: { userId } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { role: true, email: true },
      }),
      getRefundEligibilityForUserId(userId).catch(() => undefined),
      computeFounderOfferStatus(prisma, userId).catch(() => undefined),
    ]);

  const isAdmin = isAdminAccount({
    role: user?.role,
    isAdmin: isAdminEmail(user?.email),
  });
  const billingSource: BillingSource =
    subscription?.billingSource === "PIX_PREPAID"
      ? "PIX_PREPAID"
      : "STRIPE_SUBSCRIPTION";
  const status: SubscriptionStatus = isAdmin
    ? "ACTIVE"
    : parseStoredStatus(subscription?.status);
  const plan: PlanTier = isAdmin ? "ULTRA" : resolveActivePlan(subscription);
  const isPro = plan !== "FREE";
  const isUltra = plan === "ULTRA";
  const hasStripeCustomer = isRealStripeCustomerId(
    subscription?.stripeCustomerId,
  );
  const hasRecurringSubscription =
    hasStripeCustomer &&
    billingSource === "STRIPE_SUBSCRIPTION" &&
    Boolean(subscription?.stripeSubscriptionId);

  return {
    plan,
    status,
    interval: parseStoredInterval(subscription?.interval),
    billingSource,
    isPro,
    isUltra,
    cancelAtPeriodEnd: Boolean(subscription?.cancelAtPeriodEnd),
    currentPeriodEnd: subscription?.currentPeriodEnd
      ? subscription.currentPeriodEnd.toISOString()
      : null,
    appointmentCount,
    appointmentLimit: isPro ? null : FREE_APPOINTMENT_LIMIT,
    canCreateAppointment: canCreateAppointment(isPro, appointmentCount),
    canUseAssistant: isUltra,
    canUseAutomations: isUltra,
    marketplaceCommissionPercent: isUltra
      ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
      : getMarketplaceCommissionPercent(subscription),
    hasStripeCustomer,
    hasRecurringSubscription,
    stripeConfigured: isStripeConfigured(),
    refundEligibility: isAdmin ? undefined : refundEligibility,
    founderOfferRemaining: founderOffer?.slotsRemaining,
    founderEligible: founderOffer?.userEligible,
  };
}
