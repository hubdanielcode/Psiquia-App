import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, syncSubscriptionFromStripe } from "@/lib/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractSubscriptionIdFromInvoice(invoice: Stripe.Invoice): string | null {
  const modernParent = invoice as Stripe.Invoice & {
    parent?: {
      subscription_details?: {
        subscription?: string | Stripe.Subscription | null;
      } | null;
    } | null;
  };
  const modernSub = modernParent.parent?.subscription_details?.subscription;
  if (typeof modernSub === "string") return modernSub;
  if (modernSub && typeof modernSub === "object" && "id" in modernSub) {
    return modernSub.id;
  }

  const legacyInvoice = invoice as Stripe.Invoice & {
    subscription?: string | Stripe.Subscription | null;
  };
  if (typeof legacyInvoice.subscription === "string") {
    return legacyInvoice.subscription;
  }
  if (
    legacyInvoice.subscription &&
    typeof legacyInvoice.subscription === "object" &&
    "id" in legacyInvoice.subscription
  ) {
    return legacyInvoice.subscription.id;
  }

  return null;
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || !process.env.STRIPE_SECRET_KEY?.trim()) {
    console.error("[stripe-webhook] Missing STRIPE_WEBHOOK_SECRET or STRIPE_SECRET_KEY");
    return NextResponse.json(
      { error: "Webhook do Stripe não configurado." },
      { status: 500 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Cabeçalho stripe-signature ausente." },
      { status: 400 }
    );
  }

  const rawBody = await request.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error("[stripe-webhook] Signature verification failed:", err);
    return NextResponse.json(
      { error: "Assinatura do webhook inválida." },
      { status: 400 }
    );
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "subscription" && session.subscription) {
          const subscriptionId =
            typeof session.subscription === "string"
              ? session.subscription
              : session.subscription.id;
          const stripeSub = await stripe.subscriptions.retrieve(subscriptionId);
          const fallbackUserId =
            session.client_reference_id ?? session.metadata?.userId ?? undefined;
          await syncSubscriptionFromStripe(stripeSub, fallbackUserId);
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const stripeSub = event.data.object as Stripe.Subscription;
        await syncSubscriptionFromStripe(stripeSub);
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subscriptionId = extractSubscriptionIdFromInvoice(invoice);
        if (subscriptionId) {
          const stripeSub = await stripe.subscriptions.retrieve(subscriptionId);
          await syncSubscriptionFromStripe(stripeSub);
        }
        break;
      }

      default:
        break;
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error(`[stripe-webhook] Error handling event ${event.type}:`, error);
    return NextResponse.json(
      { error: "Erro ao processar evento do Stripe." },
      { status: 500 }
    );
  }
}
