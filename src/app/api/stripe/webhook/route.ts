import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { getStripe, syncSubscriptionFromStripe } from "@/lib/stripe";
import { syncConnectAccountToDb } from "@/lib/stripe-connect.server";
import { pushAppointmentToGoogleCalendar } from "@/lib/google-calendar-sync";
import { logSafeError } from "@/lib/log-safe-error";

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

/**
 * Receives and verifies Stripe billing webhooks (`stripe-signature`), updating local subscription state.
 * Returns `400` on missing/invalid signatures, `500` on transient processing failures so Stripe retries,
 * and `200` for handled or irrelevant events.
 *
 * @param request - Incoming Stripe webhook HTTP request.
 * @returns JSON response acknowledging receipt or returning an `{ error }` status.
 */
export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || !process.env.STRIPE_SECRET_KEY?.trim()) {
    console.error("[stripe-webhook] Missing STRIPE_WEBHOOK_SECRET or STRIPE_SECRET_KEY");
    return NextResponse.json(
      { error: "Serviço de pagamentos indisponível." },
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
    logSafeError("stripeWebhook.verifySignature", err);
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
        } else if (
          session.mode === "payment" &&
          session.metadata?.kind === "marketplace_booking" &&
          session.metadata?.appointmentId
        ) {
          if (session.payment_status !== "paid") {
            break;
          }

          const appointmentId = session.metadata.appointmentId;
          const leadId = session.metadata.leadId;
          const professionalUserId = session.metadata.professionalUserId;
          const paymentIntentId =
            typeof session.payment_intent === "string"
              ? session.payment_intent
              : session.payment_intent?.id ?? null;

          const txResult = await prisma.$transaction(async (tx) => {
            const existingAppt = await tx.appointment.findUnique({
              where: { id: appointmentId },
            });

            if (!existingAppt) {
              return { status: "missing" as const };
            }

            if (
              (existingAppt.stripeCheckoutSessionId && existingAppt.stripeCheckoutSessionId !== session.id) ||
              (professionalUserId && existingAppt.userId !== professionalUserId)
            ) {
              return { status: "mismatch" as const };
            }

            const updated = await tx.appointment.updateMany({
              where: { id: appointmentId, isPaid: false },
              data: {
                isPaid: true,
                confirmationStatus: "CONFIRMED",
                confirmedAt: new Date(),
                paymentHoldExpiresAt: null,
                ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
              },
            });

            if (updated.count !== 1) {
              return { status: "already_paid" as const };
            }

            if (leadId) {
              await tx.acquisitionLead.updateMany({
                where: { id: leadId },
                data: {
                  status: "PAID",
                  ...(paymentIntentId ? { stripePaymentIntentId: paymentIntentId } : {}),
                },
              });
            }

            const confirmed = await tx.appointment.findUnique({ where: { id: appointmentId } });
            return { status: "confirmed" as const, confirmed };
          });

          if (txResult.status === "missing") {
            console.error("[stripeWebhook] Paid marketplace checkout arrived after hold deletion; issuing auto-refund", {
              appointmentId,
              sessionId: session.id,
            });
            if (paymentIntentId) {
              await stripe.refunds
                .create(
                  {
                    payment_intent: paymentIntentId,
                    reason: "requested_by_customer",
                    refund_application_fee: true,
                    reverse_transfer: true,
                  },
                  { idempotencyKey: `psiquia-expired-refund-${session.id}` },
                )
                .catch((err) => logSafeError("stripeWebhook.autoRefundMissingAppt", err));
            }
          } else if (txResult.status === "confirmed" && txResult.confirmed && professionalUserId) {
            await pushAppointmentToGoogleCalendar(professionalUserId, txResult.confirmed).catch((err) => {
              logSafeError("stripeWebhook.marketplaceGoogleSync", err);
            });
          }
        }
        break;
      }

      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.metadata?.kind === "marketplace_booking") {
          const appointmentId = session.metadata.appointmentId;
          const leadId = session.metadata.leadId;
          if (leadId) {
            await prisma.acquisitionLead.updateMany({
              where: { id: leadId, status: "PENDING_PAYMENT" },
              data: { status: "CANCELLED" },
            });
          }
          if (appointmentId) {
            await prisma.appointment.deleteMany({
              where: { id: appointmentId, confirmationStatus: "AWAITING_PAYMENT", isPaid: false },
            });
          }
        }
        break;
      }

      case "account.updated": {
        const account = event.data.object as Stripe.Account;
        await syncConnectAccountToDb(account);
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const paymentIntentId =
          typeof charge.payment_intent === "string"
            ? charge.payment_intent
            : charge.payment_intent?.id ?? null;
        if (paymentIntentId) {
          await prisma.acquisitionLead.updateMany({
            where: { stripePaymentIntentId: paymentIntentId },
            data: { status: "REFUNDED" },
          });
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
    logSafeError(`stripeWebhook.handleEvent.${event.type}`, error);
    return NextResponse.json(
      { error: "Erro ao processar evento do Stripe." },
      { status: 500 }
    );
  }
}
