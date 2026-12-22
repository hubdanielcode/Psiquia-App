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

export const PROCESSED_STRIPE_EVENT_RETENTION_DAYS = 31;
export const PROCESSED_STRIPE_EVENT_PRUNE_BATCH = 100;

export const STRIPE_LOCK_REQUEST_OPTIONS = {
  timeout: 4000,
  maxRetries: 0,
} as const;

export const SUBSCRIPTION_TX_OPTIONS = {
  maxWait: 5000,
  timeout: 10000,
} as const;

/**
 * Deletes at most `PROCESSED_STRIPE_EVENT_PRUNE_BATCH` (100) rows from `processed_stripe_events`
 * older than `PROCESSED_STRIPE_EVENT_RETENTION_DAYS` (31 days).
 */
export async function pruneOldProcessedStripeEvents(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - PROCESSED_STRIPE_EVENT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const staleRows = await prisma.processedStripeEvent.findMany({
    where: { processedAt: { lt: cutoff } },
    select: { eventId: true },
    orderBy: { processedAt: "asc" },
    take: PROCESSED_STRIPE_EVENT_PRUNE_BATCH,
  });

  if (staleRows.length === 0) {
    return 0;
  }

  const deleted = await prisma.processedStripeEvent.deleteMany({
    where: { eventId: { in: staleRows.map((row) => row.eventId) } },
  });
  return deleted.count;
}

export interface SubscriptionSyncRef {
  subscriptionId: string;
  customerId?: string | null;
  fallbackDeletedSub?: Stripe.Subscription;
}

export interface SubscriptionSyncContext {
  eventId?: string | null;
  eventType?: string | null;
  source?: string;
}

function isSubscriptionSyncRef(
  value: Stripe.Subscription | SubscriptionSyncRef,
): value is SubscriptionSyncRef {
  return "subscriptionId" in value && typeof value.subscriptionId === "string";
}

function isActiveStatus(status: string | null | undefined): boolean {
  const normalized = normalizeStripeStatus(status);
  return normalized === "ACTIVE" || normalized === "TRIALING";
}

function pickLatestActiveSubscription(
  candidates: Stripe.Subscription[],
  currentSubscriptionId: string | null,
): Stripe.Subscription | null {
  const active = candidates.filter((sub) => isActiveStatus(sub.status));
  if (active.length === 0) return null;

  let best = active[0];
  for (let i = 1; i < active.length; i += 1) {
    const candidate = active[i];
    const bestCreated = typeof best.created === "number" ? best.created : 0;
    const candidateCreated = typeof candidate.created === "number" ? candidate.created : 0;

    if (candidateCreated > bestCreated) {
      best = candidate;
    } else if (candidateCreated === bestCreated) {
      if (currentSubscriptionId && candidate.id === currentSubscriptionId) {
        best = candidate;
      } else if ((!currentSubscriptionId || best.id !== currentSubscriptionId) && candidate.id > best.id) {
        best = candidate;
      }
    }
  }

  return best;
}

/**
 * Mirrors a Stripe subscription into the local subscription row for the matching user.
 * When passed a `SubscriptionSyncRef`, reads the fresh subscription (and, when needed,
 * the customer's non-canceled subscriptions) from Stripe *inside* the per-user
 * `pg_advisory_xact_lock`, after verifying `processed_stripe_events`.
 *
 * @param stripeSubOrRef - A `Stripe.Subscription` object or a `{ subscriptionId }` ref to read inside the lock.
 * @param fallbackUserId - The local user to use when the customer is not linked yet.
 * @param context - Optional event or caller metadata (`eventId`, `eventType`, `source`).
 * @throws {Error} When the Stripe read or local database write fails.
 */
export async function syncSubscriptionFromStripe(
  stripeSubOrRef: Stripe.Subscription | SubscriptionSyncRef,
  fallbackUserId?: string,
  context?: SubscriptionSyncContext,
): Promise<void> {
  const eventId = context?.eventId?.trim() || null;
  const eventType = context?.eventType?.trim() || null;
  const source = context?.source?.trim() || (eventId ? "webhook" : "direct_sync");

  const ref = isSubscriptionSyncRef(stripeSubOrRef) ? stripeSubOrRef : null;
  const preloadedSub: Stripe.Subscription | null = ref ? null : (stripeSubOrRef as Stripe.Subscription);

  const initialCustomerId = ref
    ? (ref.customerId?.trim() || null)
    : extractCustomerId((stripeSubOrRef as Stripe.Subscription).customer);

  let userId =
    preloadedSub?.metadata?.userId?.trim() ||
    ref?.fallbackDeletedSub?.metadata?.userId?.trim() ||
    fallbackUserId?.trim() ||
    null;

  if (!userId && initialCustomerId) {
    const existingByCustomer = await prisma.subscription.findUnique({
      where: { stripeCustomerId: initialCustomerId },
      select: { userId: true },
    });
    userId = existingByCustomer?.userId ?? null;
  }

  // Rare fallback: caller has neither userId nor a locally linked customer yet (e.g. first invoice event).
  // Used ONLY to resolve `userId` (lock key); discarded so the authoritative read always occurs inside the lock.
  if (!userId && ref) {
    const stripe = getStripe();
    const fetched = await stripe.subscriptions.retrieve(ref.subscriptionId, undefined, STRIPE_LOCK_REQUEST_OPTIONS);
    const fetchedCustomerId = extractCustomerId(fetched.customer);
    userId = fetched.metadata?.userId?.trim() || null;
    if (!userId) {
      const existingByCustomer = await prisma.subscription.findUnique({
        where: { stripeCustomerId: fetchedCustomerId },
        select: { userId: true },
      });
      userId = existingByCustomer?.userId ?? null;
    }
  }

  if (!userId) {
    console.warn("[stripe] Skipping subscription sync: unable to resolve a local user for the Stripe customer.");
    return;
  }

  const resolvedUserId = userId;

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription:${resolvedUserId}`}))`;

      if (eventId) {
        const alreadyProcessed = await tx.processedStripeEvent.findUnique({
          where: { eventId },
          select: { eventId: true },
        });
        if (alreadyProcessed) {
          return;
        }
      }

      let candidateSub = preloadedSub;
      if (!candidateSub && ref) {
        const stripe = getStripe();
        try {
          candidateSub = await stripe.subscriptions.retrieve(ref.subscriptionId, undefined, STRIPE_LOCK_REQUEST_OPTIONS);
        } catch (err) {
          const stripeCode =
            typeof err === "object" && err !== null && "code" in err
              ? (err as { code?: unknown }).code
              : undefined;
          if (stripeCode === "resource_missing") {
            if (eventType === "customer.subscription.deleted" && ref.fallbackDeletedSub) {
              candidateSub = {
                ...ref.fallbackDeletedSub,
                status: "canceled",
              };
            } else {
              console.warn("[stripe] Ignoring subscription event for missing Stripe subscription", {
                source,
                eventType,
                reason: "subscription_resource_missing",
              });
              return;
            }
          } else {
            throw err;
          }
        }
      }

      if (!candidateSub) {
        return;
      }

      const existing = await tx.subscription.findUnique({
        where: { userId: resolvedUserId },
        select: {
          stripeSubscriptionId: true,
          status: true,
        },
      });

      const candidateCustomerId = extractCustomerId(candidateSub.customer);
      const candidateStatus = normalizeStripeStatus(candidateSub.status);
      const candidateIsActive = candidateStatus === "ACTIVE" || candidateStatus === "TRIALING";
      const isDifferentSubscription =
        Boolean(existing?.stripeSubscriptionId) && existing?.stripeSubscriptionId !== candidateSub.id;

      let effectiveSub = candidateSub;

      // When another subscription exists or the read subscription is inactive/canceled,
      // list the customer's non-canceled subscriptions on Stripe (default excludes canceled, limit 100)
      // and pick the latest active/trialing subscription by `created`.
      if ((isDifferentSubscription || !candidateIsActive) && ref) {
        const stripe = getStripe();
        const listed = await stripe.subscriptions.list(
          { customer: candidateCustomerId, limit: 100 },
          STRIPE_LOCK_REQUEST_OPTIONS,
        );

        const pool: Stripe.Subscription[] = [...(listed.data ?? [])];
        if (candidateIsActive && !pool.some((s) => s.id === candidateSub.id)) {
          pool.push(candidateSub);
        }
        const filteredPool = candidateStatus === "CANCELED"
          ? pool.filter((s) => s.id !== candidateSub.id)
          : pool;

        const winner = pickLatestActiveSubscription(filteredPool, existing?.stripeSubscriptionId ?? null);
        if (winner) {
          effectiveSub = winner;
        }
      }

      const stripeCustomerId = extractCustomerId(effectiveSub.customer);
      const priceId = effectiveSub.items?.data?.[0]?.price?.id ?? null;
      const status = normalizeStripeStatus(effectiveSub.status);
      const periodEndUnix = extractPeriodEndUnix(effectiveSub);
      const currentPeriodEnd = periodEndUnix ? new Date(periodEndUnix * 1000) : null;
      const { paidTier, interval } = inferPlanAndIntervalFromStripeSubscription(effectiveSub, priceId);
      const isPaidActive = isProSubscription({ plan: paidTier, status, currentPeriodEnd });
      const plan: PlanTier = isPaidActive ? paidTier : "FREE";

      if (
        existing?.stripeSubscriptionId === effectiveSub.id &&
        existing.status === "CANCELED" &&
        status !== "CANCELED"
      ) {
        console.warn("[stripe] Ignoring subscription update after terminal cancellation", {
          source,
          eventType,
          reason: "already_canceled",
        });
        return;
      }

      if (existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== effectiveSub.id) {
        const existingIsActive = existing.status === "ACTIVE" || existing.status === "TRIALING";
        const effectiveIsActive = status === "ACTIVE" || status === "TRIALING";

        if (existingIsActive && !effectiveIsActive) {
          console.warn("[stripe] Ignoring inactive subscription update while another subscription is active", {
            source,
            eventType,
            reason: "inactive_subscription_cannot_replace_active",
          });
          return;
        }

        if (!existingIsActive && !effectiveIsActive) {
          console.warn("[stripe] Ignoring inactive update for non-current subscription", {
            source,
            eventType,
            reason: "inactive_subscription_ignored",
          });
          return;
        }
      }

      await tx.subscription.upsert({
        where: { userId: resolvedUserId },
        create: {
          userId: resolvedUserId,
          stripeCustomerId,
          stripeSubscriptionId: effectiveSub.id,
          stripePriceId: priceId,
          billingSource: "STRIPE_SUBSCRIPTION",
          plan,
          interval,
          status,
          currentPeriodEnd,
          cancelAtPeriodEnd: Boolean(effectiveSub.cancel_at_period_end),
          expirationNoticeSentFor: null,
        },
        update: {
          stripeCustomerId,
          stripeSubscriptionId: effectiveSub.id,
          stripePriceId: priceId,
          billingSource: "STRIPE_SUBSCRIPTION",
          plan,
          interval,
          status,
          currentPeriodEnd,
          cancelAtPeriodEnd: Boolean(effectiveSub.cancel_at_period_end),
          expirationNoticeSentFor: null,
        },
      });

      if (eventId) {
        await tx.processedStripeEvent.create({
          data: {
            eventId,
            eventType: eventType ?? "unknown",
          },
        });
      }
    },
    SUBSCRIPTION_TX_OPTIONS,
  );
}
