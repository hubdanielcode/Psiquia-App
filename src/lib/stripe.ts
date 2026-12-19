import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import {
  isProSubscription,
  normalizeStripeStatus,
  resolvePlanAndIntervalFromPriceId,
  type BillingInterval,
  type PaidPlanTier,
  type PlanTier,
} from "@/lib/billing";

let stripeSingleton: Stripe | null = null;

/**
 * Returns the singleton Stripe client built from the configured secret key.
 *
 * @returns The Stripe client.
 * @throws {Error} When `STRIPE_SECRET_KEY` is not configured.
 */
export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }

  if (!stripeSingleton) {
    stripeSingleton = new Stripe(secretKey, {
      appInfo: {
        name: "Psiquia SaaS",
        version: "1.0.0",
      },
    });
  }

  return stripeSingleton;
}

/**
 * Reads the configured Stripe price ID for a paid plan tier and billing interval.
 *
 * @param interval - The billing interval to resolve (`"monthly"` or `"yearly"`).
 * @param tier - The paid plan tier (`"PRO"` or `"ULTRA"`, defaults to `"PRO"`).
 * @returns The trimmed price ID, or `null` when it is unset.
 */
export function getStripePriceId(interval: BillingInterval, tier: PaidPlanTier = "PRO"): string | null {
  const raw =
    tier === "ULTRA"
      ? interval === "yearly"
        ? process.env.STRIPE_PRICE_ID_ULTRA_YEARLY
        : process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY
      : interval === "yearly"
        ? process.env.STRIPE_PRICE_ID_PRO_YEARLY
        : process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/**
 * Returns the environment variable name corresponding to a paid plan tier and interval.
 */
export function getStripePriceEnvName(interval: BillingInterval, tier: PaidPlanTier = "PRO"): string {
  if (tier === "ULTRA") {
    return interval === "yearly" ? "STRIPE_PRICE_ID_ULTRA_YEARLY" : "STRIPE_PRICE_ID_ULTRA_MONTHLY";
  }
  return interval === "yearly" ? "STRIPE_PRICE_ID_PRO_YEARLY" : "STRIPE_PRICE_ID_PRO_MONTHLY";
}

/**
 * Reports whether the Stripe secret key and at least one price ID (Pro or Ultra) are present.
 *
 * @returns `true` when checkout can be offered.
 */
export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      (getStripePriceId("monthly", "PRO") ||
        getStripePriceId("yearly", "PRO") ||
        getStripePriceId("monthly", "ULTRA") ||
        getStripePriceId("yearly", "ULTRA")),
  );
}

function normalizeVercelHost(rawHost: string | undefined): string | null {
  const trimmed = rawHost?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Builds the application origin used by Stripe return URLs.
 *
 * @returns The configured origin without a trailing slash.
 */
export function getAppBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    normalizeVercelHost(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeVercelHost(process.env.VERCEL_URL) ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

function extractCustomerId(customer: string | Stripe.Customer | Stripe.DeletedCustomer): string {
  return typeof customer === "string" ? customer : customer.id;
}

function extractPeriodEndUnix(stripeSub: Stripe.Subscription): number | null {
  const firstItem = stripeSub.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  if (typeof firstItem?.current_period_end === "number") {
    return firstItem.current_period_end;
  }

  const legacySub = stripeSub as Stripe.Subscription & {
    current_period_end?: number;
  };
  if (typeof legacySub.current_period_end === "number") {
    return legacySub.current_period_end;
  }

  return null;
}

function inferPlanAndIntervalFromStripeSubscription(
  stripeSub: Stripe.Subscription,
  priceId: string | null,
): { paidTier: PaidPlanTier; interval: BillingInterval | null } {
  const fromEnv = resolvePlanAndIntervalFromPriceId(priceId, {
    monthlyPriceId: getStripePriceId("monthly", "PRO"),
    yearlyPriceId: getStripePriceId("yearly", "PRO"),
    ultraMonthlyPriceId: getStripePriceId("monthly", "ULTRA"),
    ultraYearlyPriceId: getStripePriceId("yearly", "ULTRA"),
  });
  if (fromEnv) {
    return { paidTier: fromEnv.plan, interval: fromEnv.interval };
  }

  const metaTier = stripeSub.metadata?.tier?.trim().toUpperCase();
  const paidTier: PaidPlanTier = metaTier === "ULTRA" ? "ULTRA" : "PRO";

  const recurringInterval = stripeSub.items?.data?.[0]?.price?.recurring?.interval;
  if (recurringInterval === "year") return { paidTier, interval: "yearly" };
  if (recurringInterval === "month") return { paidTier, interval: "monthly" };
  return { paidTier, interval: null };
}

/**
 * Mirrors a Stripe subscription into the local subscription row for the matching user.
 *
 * @param stripeSub - The subscription object delivered by Stripe.
 * @param fallbackUserId - The local user to use when the customer is not linked yet.
 * @throws {Error} When the local database write fails.
 */
export async function syncSubscriptionFromStripe(stripeSub: Stripe.Subscription, fallbackUserId?: string): Promise<void> {
  const stripeCustomerId = extractCustomerId(stripeSub.customer);
  const priceId = stripeSub.items?.data?.[0]?.price?.id ?? null;
  const status = normalizeStripeStatus(stripeSub.status);
  const periodEndUnix = extractPeriodEndUnix(stripeSub);
  const currentPeriodEnd = periodEndUnix ? new Date(periodEndUnix * 1000) : null;
  const { paidTier, interval } = inferPlanAndIntervalFromStripeSubscription(stripeSub, priceId);
  const isPaidActive = isProSubscription({ plan: paidTier, status, currentPeriodEnd });
  const plan: PlanTier = isPaidActive ? paidTier : "FREE";

  let userId = stripeSub.metadata?.userId?.trim() || fallbackUserId?.trim() || null;

  if (!userId) {
    const existingByCustomer = await prisma.subscription.findUnique({
      where: { stripeCustomerId },
      select: { userId: true },
    });
    userId = existingByCustomer?.userId ?? null;
  }

  if (!userId) {
    console.warn("[stripe] Skipping subscription sync: unable to resolve a local user for the Stripe customer.");
    return;
  }

  await prisma.subscription.upsert({
    where: { userId },
    create: {
      userId,
      stripeCustomerId,
      stripeSubscriptionId: stripeSub.id,
      stripePriceId: priceId,
      plan,
      interval,
      status,
      currentPeriodEnd,
      cancelAtPeriodEnd: Boolean(stripeSub.cancel_at_period_end),
    },
    update: {
      stripeCustomerId,
      stripeSubscriptionId: stripeSub.id,
      stripePriceId: priceId,
      plan,
      interval,
      status,
      currentPeriodEnd,
      cancelAtPeriodEnd: Boolean(stripeSub.cancel_at_period_end),
    },
  });
}
