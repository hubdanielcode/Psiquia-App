import "server-only";
import type Stripe from "stripe";
import { prisma } from "@/shared/database/prisma";
import { getAppBaseUrl, getStripe } from "@/modules/billing/infrastructure/stripe";
import {
  BOOKING_HOLD_MINUTES,
  calculateMarketplaceSplitCents,
  DEFAULT_MARKETPLACE_COMMISSION_PERCENT,
} from "@/modules/billing/domain/stripe-connect-utils";

/**
 * Ensures the professional has a Stripe Connect Express account (`acct_...`) in Brazil
 * and persists its ID on `ClinicScheduleConfig`.
 */
export async function ensureExpressConnectAccount(params: {
  userId: string;
  email: string;
  name?: string | null;
}): Promise<string> {
  const existing = await prisma.clinicScheduleConfig.findUnique({
    where: { userId: params.userId },
    select: { stripeConnectAccountId: true },
  });

  if (existing?.stripeConnectAccountId) {
    return existing.stripeConnectAccountId;
  }

  const stripe = getStripe();
  const account = await stripe.accounts.create(
    {
      type: "express",
      country: "BR",
      email: params.email,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      business_type: "individual",
      metadata: {
        userId: params.userId,
        platform: "Psiquia",
      },
    },
    { idempotencyKey: `psiquia-connect-express-${params.userId}` },
  );

  await prisma.clinicScheduleConfig.upsert({
    where: { userId: params.userId },
    create: {
      userId: params.userId,
      stripeConnectAccountId: account.id,
      stripeConnectOnboardingComplete: Boolean(account.details_submitted),
      stripeConnectChargesEnabled: Boolean(account.charges_enabled),
      stripeConnectPayoutsEnabled: Boolean(account.payouts_enabled),
    },
    update: {
      stripeConnectAccountId: account.id,
      stripeConnectOnboardingComplete: Boolean(account.details_submitted),
      stripeConnectChargesEnabled: Boolean(account.charges_enabled),
      stripeConnectPayoutsEnabled: Boolean(account.payouts_enabled),
    },
  });

  return account.id;
}

/**
 * Creates a single-use Stripe Connect Express onboarding URL for the professional.
 */
export async function createConnectOnboardingLink(accountId: string): Promise<string> {
  const stripe = getStripe();
  const baseUrl = getAppBaseUrl();
  const link = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: `${baseUrl}/divulgacao?connect=refresh`,
    return_url: `${baseUrl}/divulgacao?connect=return`,
    type: "account_onboarding",
  });
  return link.url;
}

/**
 * Creates a temporary login link so the psychologist can view their 80% payouts in Stripe Express Dashboard.
 */
export async function createConnectLoginLink(accountId: string): Promise<string> {
  const stripe = getStripe();
  const loginLink = await stripe.accounts.createLoginLink(accountId);
  return loginLink.url;
}

/**
 * Mirrors a Stripe Connect Account's onboarding/charges/payouts flags into `ClinicScheduleConfig`.
 */
export async function syncConnectAccountToDb(account: Stripe.Account): Promise<void> {
  await prisma.clinicScheduleConfig.updateMany({
    where: { stripeConnectAccountId: account.id },
    data: {
      stripeConnectOnboardingComplete: Boolean(account.details_submitted),
      stripeConnectChargesEnabled: Boolean(account.charges_enabled),
      stripeConnectPayoutsEnabled: Boolean(account.payouts_enabled),
    },
  });
}

/**
 * Creates a Stripe Checkout Session using Destination Charges (Plan A):
 * 20% application fee retained by Psiquia, 80% transferred to the psychologist's connected account.
 */
export async function createMarketplaceBookingCheckoutSession(params: {
  slug: string;
  appointmentId: string;
  leadId: string;
  professionalUserId: string;
  professionalName: string;
  connectAccountId: string;
  patientEmail: string;
  patientName: string;
  sessionDateLabel: string;
  sessionPriceCents: number;
  commissionPercent?: number;
}): Promise<{ sessionId: string; url: string; applicationFeeCents: number; expiresAt: Date }> {
  const split = calculateMarketplaceSplitCents(
    params.sessionPriceCents,
    params.commissionPercent ?? DEFAULT_MARKETPLACE_COMMISSION_PERCENT,
  );
  if (!split) {
    throw new Error("Valor da consulta inválido para cobrança online.");
  }

  const stripe = getStripe();
  const baseUrl = getAppBaseUrl();
  const expiresAtUnix = Math.floor(Date.now() / 1000) + BOOKING_HOLD_MINUTES * 60;
  const expiresAt = new Date(expiresAtUnix * 1000);

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    currency: "brl",
    branding_settings: {
      display_name: "Psiquia",
    },
    allowed_payment_method_types: ["card", "pix"],
    payment_method_options: {
      pix: {
        expires_after_seconds: BOOKING_HOLD_MINUTES * 60,
      },
    },
    customer_email: params.patientEmail,
    expires_at: expiresAtUnix,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: split.totalCents,
          product_data: {
            name: `1ª Sessão de Psicoterapia — ${params.professionalName}`,
            description: `Agendamento confirmado para ${params.sessionDateLabel} (Paciente: ${params.patientName})`,
          },
        },
      },
    ],
    payment_intent_data: {
      application_fee_amount: split.platformFeeCents,
      transfer_data: {
        destination: params.connectAccountId,
      },
      metadata: {
        kind: "marketplace_booking",
        appointmentId: params.appointmentId,
        leadId: params.leadId,
        professionalUserId: params.professionalUserId,
      },
    },
    metadata: {
      kind: "marketplace_booking",
      appointmentId: params.appointmentId,
      leadId: params.leadId,
      professionalUserId: params.professionalUserId,
    },
    success_url: `${baseUrl}/agendar/${encodeURIComponent(params.slug)}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/agendar/${encodeURIComponent(params.slug)}?origem=vitrine&payment=cancelled`,
  });

  if (!session.url) {
    throw new Error("Stripe não retornou a URL de checkout.");
  }

  return {
    sessionId: session.id,
    url: session.url,
    applicationFeeCents: split.platformFeeCents,
    expiresAt,
  };
}
