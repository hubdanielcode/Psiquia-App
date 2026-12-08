import Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import {
  isProSubscription,
  normalizeStripeStatus,
  resolveIntervalFromPriceId,
  type BillingInterval,
} from "@/lib/billing";

let stripeSingleton: Stripe | null = null;

export function getStripe(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured.");
  }

  if (!stripeSingleton) {
    stripeSingleton = new Stripe(secretKey, {
      appInfo: {
        name: "Marcai SaaS",
        version: "1.0.0",
      },
    });
  }

  return stripeSingleton;
}

export function getStripePriceId(interval: BillingInterval): string | null {
  const raw =
    interval === "yearly"
      ? process.env.STRIPE_PRICE_ID_PRO_YEARLY
      : process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function isStripeConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() &&
      (getStripePriceId("monthly") || getStripePriceId("yearly"))
  );
}

function normalizeVercelHost(rawHost: string | undefined): string | null {
  const trimmed = rawHost?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getAppBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    normalizeVercelHost(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeVercelHost(process.env.VERCEL_URL) ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

function extractCustomerId(
  customer: string | Stripe.Customer | Stripe.DeletedCustomer
): string {
  return typeof customer === "string" ? customer : customer.id;
}

function extractPeriodEndUnix(stripeSub: Stripe.Subscription): number | null {
  const firstItem = stripeSub.items?.data?.[0] as
    | (Stripe.SubscriptionItem & { current_period_end?: number })
    | undefined;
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

function inferIntervalFromStripeSubscription(
  stripeSub: Stripe.Subscription,
  priceId: string | null
): BillingInterval | null {
  const fromEnv = resolveIntervalFromPriceId(priceId, {
    monthlyPriceId: getStripePriceId("monthly"),
    yearlyPriceId: getStripePriceId("yearly"),
  });
  if (fromEnv) return fromEnv;

  const recurringInterval = stripeSub.items?.data?.[0]?.price?.recurring?.interval;
  if (recurringInterval === "year") return "yearly";
  if (recurringInterval === "month") return "monthly";
  return null;
}

export async function syncSubscriptionFromStripe(
  stripeSub: Stripe.Subscription,
  fallbackUserId?: string
): Promise<void> {
  const stripeCustomerId = extractCustomerId(stripeSub.customer);
  const priceId = stripeSub.items?.data?.[0]?.price?.id ?? null;
  const status = normalizeStripeStatus(stripeSub.status);
  const periodEndUnix = extractPeriodEndUnix(stripeSub);
  const currentPeriodEnd = periodEndUnix ? new Date(periodEndUnix * 1000) : null;
  const isPro = isProSubscription({ status, currentPeriodEnd });
  const plan = isPro ? "PRO" : "FREE";
  const interval = inferIntervalFromStripeSubscription(stripeSub, priceId);

  let userId = stripeSub.metadata?.userId?.trim() || fallbackUserId?.trim() || null;

  if (!userId) {
    const existingByCustomer = await prisma.subscription.findUnique({
      where: { stripeCustomerId },
      select: { userId: true },
    });
    userId = existingByCustomer?.userId ?? null;
  }

  if (!userId) {
    console.warn(
      `[stripe] Skipping subscription sync for ${stripeSub.id}: unable to resolve userId for customer ${stripeCustomerId}`
    );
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
