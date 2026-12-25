import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { processStripeWebhookEvent } from "@/modules/billing/application/stripe-webhook.application";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Receives and verifies Stripe billing webhooks (`stripe-signature`), delegating event handling to `src/modules/billing`.
 * Returns `400` on missing/invalid signatures, `500` on transient processing failures so Stripe retries,
 * and `200` for handled or irrelevant events.
 */
export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const connectWebhookSecret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET?.trim();
  const candidateSecrets = Array.from(
    new Set([webhookSecret, connectWebhookSecret].filter((secret): secret is string => Boolean(secret))),
  );

  if (candidateSecrets.length === 0 || !process.env.STRIPE_SECRET_KEY?.trim()) {
    console.error("[stripe-webhook] Missing STRIPE_WEBHOOK_SECRET or STRIPE_SECRET_KEY");
    return NextResponse.json(
      { error: "Serviço de pagamentos indisponível." },
      { status: 500 },
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Cabeçalho stripe-signature ausente." },
      { status: 400 },
    );
  }

  const rawBody = await request.text();
  const stripe = getStripe();

  let event: Stripe.Event | null = null;
  let lastVerifyError: unknown = null;
  for (const secret of candidateSecrets) {
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, secret);
      break;
    } catch (err) {
      lastVerifyError = err;
    }
  }

  if (!event) {
    logSafeError("stripeWebhook.verifySignature", lastVerifyError);
    return NextResponse.json(
      { error: "Assinatura do webhook inválida." },
      { status: 400 },
    );
  }

  try {
    await processStripeWebhookEvent(stripe, event);
    return NextResponse.json({ received: true });
  } catch (error) {
    logSafeError(`stripeWebhook.handleEvent.${event.type}`, error);
    return NextResponse.json(
      { error: "Erro ao processar evento do Stripe." },
      { status: 500 },
    );
  }
}
