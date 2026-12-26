import "server-only";
import { prisma } from "@/shared/database";
import { FOUNDER_MAX_SUBSCRIBERS } from "@/modules/billing/domain/billing";
import { getStripe, getStripeFounderCouponId } from "@/modules/billing/infrastructure/stripe";

export interface FounderOfferStatus {
  slotsTotal: number;
  slotsUsed: number;
  slotsRemaining: number;
  userEligible: boolean;
}

type DbClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0] | typeof prisma;

/**
 * Counts distinct users who have ever activated a paid subscription or Pix plan
 * and checks whether the target user is still eligible for the 1st-month Founder Offer
 * (strictly limited to the first 10 subscribers, monthly plan, 1st payment only).
 */
export async function computeFounderOfferStatus(
  db: DbClient,
  userId?: string,
): Promise<FounderOfferStatus> {
  const [cardSubscribers, pixSubscribers] = await Promise.all([
    db.subscription.findMany({
      where: { stripeSubscriptionId: { not: null } },
      select: { userId: true },
    }),
    db.pixPlanPayment.findMany({
      where: { status: { in: ["PAID", "REFUNDED"] } },
      select: { userId: true },
    }),
  ]);

  const paidUserIds = new Set<string>();
  for (const row of cardSubscribers) {
    paidUserIds.add(row.userId);
  }
  for (const row of pixSubscribers) {
    if (row.userId) {
      paidUserIds.add(row.userId);
    }
  }

  let slotsUsed = paidUserIds.size;

  const couponId = getStripeFounderCouponId();
  if (couponId && process.env.STRIPE_SECRET_KEY?.trim()) {
    try {
      const coupon = await getStripe().coupons.retrieve(couponId);
      if (typeof coupon.times_redeemed === "number") {
        slotsUsed = Math.max(slotsUsed, coupon.times_redeemed);
      }
      if (coupon.valid === false) {
        slotsUsed = Math.max(slotsUsed, FOUNDER_MAX_SUBSCRIBERS);
      }
    } catch {
      // Fall back to DB count if Stripe coupon lookup fails transiently.
    }
  }

  const slotsRemaining = Math.max(0, FOUNDER_MAX_SUBSCRIBERS - slotsUsed);
  const hasPriorPaidPlan = userId ? paidUserIds.has(userId) : false;

  return {
    slotsTotal: FOUNDER_MAX_SUBSCRIBERS,
    slotsUsed,
    slotsRemaining,
    userEligible: slotsRemaining > 0 && !hasPriorPaidPlan,
  };
}

/**
 * Acquires an advisory transaction lock and determines whether `userId` can receive
 * the 1st-month Founder Offer right now.
 */
export async function lockAndCheckFounderEligibility(userId: string): Promise<FounderOfferStatus> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('founder_discount_slots'))`;
    return computeFounderOfferStatus(tx, userId);
  });
}
