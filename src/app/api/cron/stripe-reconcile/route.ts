import { NextResponse } from "next/server";
import { reconcileStripeSubscriptions } from "@/modules/billing/application/stripe-reconcile.application";
import { verifyCronSecret } from "@/modules/integrations/infrastructure/whatsapp-cloud";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
