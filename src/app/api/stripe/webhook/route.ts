import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { prisma } from "@/lib/prisma";
import { getStripe, pruneOldProcessedStripeEvents, syncSubscriptionFromStripe } from "@/lib/stripe";
import { fulfillPixPlanCheckoutSession, revokePixPlanPaymentByPaymentIntent } from "@/lib/pix-billing.server";
import { fulfillCardUpgradeCheckoutSession } from "@/lib/card-upgrade.server";
import { handleCardSubscriptionDisputeCreated } from "@/lib/plan-refunds.server";
import { syncConnectAccountToDb } from "@/lib/stripe-connect.server";
import { isActiveAppointmentSlotOccupant } from "@/lib/stripe-connect-utils";
import { findOverlappingAppointment } from "@/lib/clinic-utils";
import { releaseExpiredPaymentHoldsInTx } from "@/lib/payment-holds";
import { pushAppointmentToGoogleCalendar } from "@/lib/google-calendar-sync";
import { logSafeError } from "@/lib/log-safe-error";

const CONFLICT_WINDOW_MS = 24 * 60 * 60 * 1000;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractPaymentIntentId(
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
): string | null {
  if (typeof paymentIntent === "string") {
    const trimmed = paymentIntent.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (paymentIntent && typeof paymentIntent === "object" && typeof paymentIntent.id === "string") {
    const trimmed = paymentIntent.id.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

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
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        const isConfirmedPayment =
          session.payment_status === "paid" || event.type === "checkout.session.async_payment_succeeded";

        if (session.mode === "subscription" && session.subscription) {
          const subscriptionId =
            typeof session.subscription === "string"
              ? session.subscription
              : session.subscription.id;
          const customerId =
            typeof session.customer === "string"
              ? session.customer
              : session.customer?.id ?? null;
          const fallbackUserId =
            session.client_reference_id ?? session.metadata?.userId ?? undefined;
          await syncSubscriptionFromStripe(
            { subscriptionId, customerId },
            fallbackUserId,
            {
              eventId: event.id,
              eventType: event.type,
              source: "webhook",
            },
          );
          await pruneOldProcessedStripeEvents().catch((err) => {
            logSafeError("stripeWebhook.pruneProcessedEvents", err);
          });
        } else if (
          session.mode === "payment" &&
          (session.metadata?.kind === "pix_plan_purchase" ||
            session.metadata?.kind === "pix_plan_upgrade")
        ) {
          if (!isConfirmedPayment) {
            break;
          }
          await fulfillPixPlanCheckoutSession(session, {
            eventId: event.id,
            eventType: event.type,
          });
        } else if (
          session.mode === "payment" &&
          session.metadata?.kind === "card_plan_upgrade"
        ) {
          if (!isConfirmedPayment) {
            break;
          }
          await fulfillCardUpgradeCheckoutSession(session, {
            eventId: event.id,
            eventType: event.type,
          });
        } else if (
          session.mode === "payment" &&
          session.metadata?.kind === "marketplace_booking" &&
          session.metadata?.appointmentId
        ) {
          if (!isConfirmedPayment) {
            break;
          }

          const appointmentId = session.metadata.appointmentId;
          const leadId = session.metadata.leadId;
          const professionalUserId = session.metadata.professionalUserId;
          let paymentIntentId = extractPaymentIntentId(session.payment_intent);

          const txResult = await prisma.$transaction(async (tx) => {
            let lockUserId = professionalUserId;
            if (!lockUserId) {
              const precheck = await tx.appointment.findUnique({
                where: { id: appointmentId },
                select: { userId: true },
              });
              if (!precheck) {
                return { status: "missing" as const };
              }
              lockUserId = precheck.userId;
            }

            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${lockUserId}`}))`;

            // Re-read appointment AFTER acquiring the schedule advisory lock to avoid stale state.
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

            if (existingAppt.isPaid) {
              return { status: "already_paid" as const };
            }

            const now = new Date();
            await releaseExpiredPaymentHoldsInTx(tx, existingAppt.userId, now, {
              excludeAppointmentId: existingAppt.id,
            });

            const nearby = await tx.appointment.findMany({
              where: {
                userId: existingAppt.userId,
                id: { not: existingAppt.id },
                confirmationStatus: { not: "CANCELLED" },
                date: {
                  gte: new Date(existingAppt.date.getTime() - CONFLICT_WINDOW_MS),
                  lte: new Date(existingAppt.date.getTime() + CONFLICT_WINDOW_MS),
                },
              },
              select: {
                id: true,
                name: true,
                date: true,
                durationMinutes: true,
                confirmationStatus: true,
                paymentHoldExpiresAt: true,
              },
            });

            const activeNearby = nearby.filter(
              (a) =>
                a.id !== existingAppt.id &&
                a.confirmationStatus !== "CANCELLED" &&
                isActiveAppointmentSlotOccupant(a, now),
            );
            const conflict = findOverlappingAppointment(
              existingAppt.date,
              existingAppt.durationMinutes,
              activeNearby,
              existingAppt.id,
            );

            if (conflict) {
              if (!paymentIntentId) {
                return { status: "slot_taken_unrefundable" as const };
              }
              await tx.appointment.deleteMany({
                where: { id: existingAppt.id, confirmationStatus: "AWAITING_PAYMENT", isPaid: false },
              });
              if (leadId) {
                await tx.acquisitionLead.updateMany({
                  where: { id: leadId, status: "PENDING_PAYMENT" },
                  data: { status: "CANCELLED" },
                });
              } else {
                await tx.acquisitionLead.updateMany({
                  where: { appointmentId: existingAppt.id, status: "PENDING_PAYMENT" },
                  data: { status: "CANCELLED" },
                });
              }
              return { status: "slot_taken" as const };
            }

            const updated = await tx.appointment.updateMany({
              where: { id: appointmentId, isPaid: false },
              data: {
                isPaid: true,
                confirmationStatus: "CONFIRMED",
                confirmedAt: now,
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

          if (
            txResult.status === "missing" ||
            txResult.status === "slot_taken" ||
            txResult.status === "slot_taken_unrefundable"
          ) {
            if (!paymentIntentId) {
              let retrievedSession: Stripe.Checkout.Session;
              try {
                retrievedSession = await stripe.checkout.sessions.retrieve(session.id);
              } catch (err) {
                console.error("[stripeWebhook] Failed to retrieve checkout session for auto-refund");
                throw err;
              }
              paymentIntentId = extractPaymentIntentId(retrievedSession.payment_intent);
            }

            if (!paymentIntentId) {
              console.error("[stripeWebhook] Paid marketplace checkout cannot be auto-refunded without a payment intent");
              throw new Error("Marketplace checkout cannot be auto-refunded without a payment intent.");
            }

            console.error("[stripeWebhook] Paid marketplace checkout arrived after hold deletion; issuing auto-refund");
            try {
              await stripe.refunds.create(
                {
                  payment_intent: paymentIntentId,
                  reason: "requested_by_customer",
                  refund_application_fee: true,
                  reverse_transfer: true,
                },
                { idempotencyKey: `psiquia-expired-refund-${session.id}` },
              );
            } catch (err) {
              const stripeCode =
                typeof err === "object" && err !== null && "code" in err
                  ? (err as { code?: unknown }).code
                  : undefined;
              if (stripeCode !== "charge_already_refunded") {
                throw err;
              }
            }

            if (txResult.status === "slot_taken_unrefundable") {
              await prisma.$transaction(async (tx) => {
                await tx.appointment.deleteMany({
                  where: { id: appointmentId, confirmationStatus: "AWAITING_PAYMENT", isPaid: false },
                });
                if (leadId) {
                  await tx.acquisitionLead.updateMany({
                    where: { id: leadId, status: "PENDING_PAYMENT" },
                    data: { status: "CANCELLED" },
                  });
                } else {
                  await tx.acquisitionLead.updateMany({
                    where: { appointmentId, status: "PENDING_PAYMENT" },
                    data: { status: "CANCELLED" },
                  });
                }
              });
            }
          } else if (txResult.status === "confirmed" && txResult.confirmed && professionalUserId) {
            await pushAppointmentToGoogleCalendar(professionalUserId, txResult.confirmed).catch((err) => {
              logSafeError("stripeWebhook.marketplaceGoogleSync", err);
            });
          }
        }
        break;
      }

      case "checkout.session.expired":
      case "checkout.session.async_payment_failed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.metadata?.kind === "marketplace_booking") {
          const appointmentId = session.metadata.appointmentId?.trim();
          const leadId = session.metadata.leadId?.trim();
          const professionalUserId = session.metadata.professionalUserId?.trim();

          if (!appointmentId || !professionalUserId) {
            console.warn("[stripeWebhook] Ignoring checkout.session.expired with missing metadata", {
              reason: !appointmentId ? "missing_appointment_id" : "missing_professional_user_id",
            });
            break;
          }

          const expiredResult = await prisma.$transaction(async (tx) => {
            const existingAppt = await tx.appointment.findUnique({
              where: { id: appointmentId },
              select: {
                id: true,
                userId: true,
                stripeCheckoutSessionId: true,
                confirmationStatus: true,
                isPaid: true,
              },
            });

            if (!existingAppt) {
              return { status: "missing" as const };
            }

            if (
              existingAppt.stripeCheckoutSessionId !== session.id ||
              existingAppt.userId !== professionalUserId
            ) {
              return {
                status: "mismatch" as const,
                reason:
                  existingAppt.userId !== professionalUserId
                    ? ("professional_mismatch" as const)
                    : ("session_mismatch" as const),
              };
            }

            if (existingAppt.confirmationStatus !== "AWAITING_PAYMENT" || existingAppt.isPaid) {
              return { status: "not_awaiting_payment" as const };
            }

            await tx.acquisitionLead.updateMany({
              where: {
                ...(leadId ? { id: leadId } : {}),
                userId: existingAppt.userId,
                appointmentId: existingAppt.id,
                status: "PENDING_PAYMENT",
              },
              data: { status: "CANCELLED" },
            });

            await tx.appointment.deleteMany({
              where: {
                id: existingAppt.id,
                userId: existingAppt.userId,
                stripeCheckoutSessionId: session.id,
                confirmationStatus: "AWAITING_PAYMENT",
                isPaid: false,
              },
            });

            return { status: "released" as const };
          });

          if (expiredResult.status === "mismatch") {
            console.warn(
              "[stripeWebhook] Ignoring checkout.session.expired due to ownership or session mismatch",
              { reason: expiredResult.reason },
            );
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
        const paymentIntentId = extractPaymentIntentId(charge.payment_intent);
        const isFullRefund =
          charge.refunded === true ||
          (typeof charge.amount === "number" &&
            charge.amount > 0 &&
            typeof charge.amount_refunded === "number" &&
            charge.amount_refunded >= charge.amount);
        if (paymentIntentId && isFullRefund) {
          await revokePixPlanPaymentByPaymentIntent(paymentIntentId, "REFUNDED");
        }
        break;
      }

      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        const paymentIntentId = extractPaymentIntentId(dispute.payment_intent);
        let handledByPix = false;
        if (paymentIntentId) {
          const pixResult = await revokePixPlanPaymentByPaymentIntent(paymentIntentId, "DISPUTED");
          handledByPix = pixResult.status !== "not_found";
        }
        if (!handledByPix) {
          await handleCardSubscriptionDisputeCreated(dispute, event.id);
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const stripeSubFromEvent = event.data.object as Stripe.Subscription;
        const customerId =
          typeof stripeSubFromEvent.customer === "string"
            ? stripeSubFromEvent.customer
            : stripeSubFromEvent.customer.id;
        await syncSubscriptionFromStripe(
          {
            subscriptionId: stripeSubFromEvent.id,
            customerId,
            fallbackDeletedSub:
              event.type === "customer.subscription.deleted" ? stripeSubFromEvent : undefined,
          },
          stripeSubFromEvent.metadata?.userId ?? undefined,
          {
            eventId: event.id,
            eventType: event.type,
            source: "webhook",
          },
        );
        await pruneOldProcessedStripeEvents().catch((err) => {
          logSafeError("stripeWebhook.pruneProcessedEvents", err);
        });
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const subscriptionId = extractSubscriptionIdFromInvoice(invoice);
        if (subscriptionId) {
          const customerId =
            typeof invoice.customer === "string"
              ? invoice.customer
              : invoice.customer?.id ?? null;
          await syncSubscriptionFromStripe(
            { subscriptionId, customerId },
            undefined,
            {
              eventId: event.id,
              eventType: event.type,
              source: "webhook",
            },
          );
          await pruneOldProcessedStripeEvents().catch((err) => {
            logSafeError("stripeWebhook.pruneProcessedEvents", err);
          });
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
