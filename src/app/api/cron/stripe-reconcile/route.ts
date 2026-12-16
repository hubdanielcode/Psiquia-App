import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStripe, syncSubscriptionFromStripe } from "@/lib/stripe";
import { verifyCronSecret } from "@/lib/whatsapp-cloud";
import { logSafeError } from "@/lib/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
}

/**
 * Reconciles local `Subscription` rows against Stripe.
 *
 * Stripe webhooks are the source of truth, but a webhook can be lost: a deploy restarts the
 * function mid-delivery, the endpoint is briefly down, or the signing secret was rotated.
 * When that happens the customer keeps paying and the app keeps them on FREE (or, worse,
 * keeps granting Pro after a refund/cancellation). This sweep is the safety net: for rows
 * whose local period has ended (or ends within 6 h) and that carry a Stripe subscription id,
 * it re-reads Stripe and re-runs the same sync the webhook uses.
 *
 * Rows without `stripeSubscriptionId` (a customer that never completed checkout) are skipped:
 * there is nothing on Stripe to compare, and their `plan` is already FREE by default.
 *
 * @param options.now - Injectable clock for tests.
 * @param options.batchSize - Maximum rows to check in one run.
 * @returns Counters describing what was checked and repaired.
 */
export async function reconcileStripeSubscriptions(options?: {
  now?: Date;
  batchSize?: number;
}): Promise<StripeReconcileSummary> {
  const now = options?.now ?? new Date();
  const batchSize = options?.batchSize ?? RECONCILE_BATCH_SIZE;
  const summary: StripeReconcileSummary = {
    checked: 0,
    repaired: 0,
    failed: 0,
    skippedNoSubscription: 0,
    skippedNoConfig: false,
  };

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

  const stripe = getStripe();

  for (const row of rows) {
    if (!row.stripeSubscriptionId) {
      summary.skippedNoSubscription += 1;
      continue;
    }
    summary.checked += 1;

    try {
      const stripeSub = await stripe.subscriptions.retrieve(row.stripeSubscriptionId);

      const before = `${row.plan}:${row.status}:${row.currentPeriodEnd?.toISOString() ?? "null"}`;
      await syncSubscriptionFromStripe(stripeSub, row.userId);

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

async function handleCron(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.error("[cron/stripe-reconcile] CRON_SECRET is not configured");
    return NextResponse.json({ error: "Serviço indisponível." }, { status: 500 });
  }

  const authHeader = request.headers.get("authorization");
  if (!verifyCronSecret(authHeader, cronSecret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const summary = await reconcileStripeSubscriptions();
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    logSafeError("cron/stripe-reconcile", error);
    return NextResponse.json({ error: "Não foi possível reconciliar as assinaturas agora." }, { status: 500 });
  }
}

/**
 * Reconciles local subscriptions with Stripe (`GET`), for schedulers that only issue GET.
 *
 * @param request - Incoming cron HTTP request authenticated via `Authorization: Bearer <CRON_SECRET>`.
 * @returns JSON response with reconciliation counters, or an `{ error }` status.
 */
export async function GET(request: Request) {
  return handleCron(request);
}

/**
 * Reconciles local subscriptions with Stripe (`POST`), for schedulers that issue POST.
 *
 * @param request - Incoming cron HTTP request authenticated via `Authorization: Bearer <CRON_SECRET>`.
 * @returns JSON response with reconciliation counters, or an `{ error }` status.
 */
export async function POST(request: Request) {
  return handleCron(request);
}
