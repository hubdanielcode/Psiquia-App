"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { isAdminEmail } from "@/lib/admin-auth";
import { isAdminAccount } from "@/lib/professional-access";
import {
  FREE_APPOINTMENT_LIMIT,
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  canCreateAppointment,
  checkoutPlanSchema,
  formatPlanLabel,
  getMarketplaceCommissionPercent,
  isProSubscription,
  normalizeStripeStatus,
  resolveActivePlan,
  type BillingInterval,
  type BillingSummaryDTO,
  type PaidPlanTier,
  type PlanTier,
  type SubscriptionStatus,
} from "@/lib/billing";
import {
  getAppBaseUrl,
  getStripe,
  getStripePriceEnvName,
  getStripePriceId,
  isStripeConfigured,
  syncSubscriptionFromStripe,
} from "@/lib/stripe";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

function parseStoredInterval(value: string | null | undefined): BillingInterval | null {
  if (value === "monthly" || value === "yearly") return value;
  return null;
}

function parseStoredStatus(value: string | null | undefined): SubscriptionStatus {
  const upper = value?.trim().toUpperCase();
  switch (upper) {
    case "ACTIVE":
    case "TRIALING":
    case "PAST_DUE":
    case "CANCELED":
    case "UNPAID":
    case "INCOMPLETE":
    case "INACTIVE":
      return upper;
    default:
      return normalizeStripeStatus(value);
  }
}

/**
 * Builds the billing summary for a user, used by server components and the Stripe sync.
 *
 * @param userId - The professional whose subscription and appointment count are read.
 * @returns The plan, status, limits, and feature access.
 */
function isRealStripeCustomerId(id?: string | null): id is string {
  return Boolean(id && id.startsWith("cus_"));
}

export async function getBillingSummaryForUserId(userId: string): Promise<BillingSummaryDTO> {
  const [subscription, appointmentCount, user] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.appointment.count({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
  ]);

  const isAdmin = isAdminAccount({ role: user?.role, isAdmin: isAdminEmail(user?.email) });
  const status: SubscriptionStatus = isAdmin ? "ACTIVE" : parseStoredStatus(subscription?.status);
  const plan: PlanTier = isAdmin ? "ULTRA" : resolveActivePlan(subscription);
  const isPro = plan !== "FREE";
  const isUltra = plan === "ULTRA";

  return {
    plan,
    status,
    interval: parseStoredInterval(subscription?.interval),
    isPro,
    isUltra,
    cancelAtPeriodEnd: Boolean(subscription?.cancelAtPeriodEnd),
    currentPeriodEnd: subscription?.currentPeriodEnd ? subscription.currentPeriodEnd.toISOString() : null,
    appointmentCount,
    appointmentLimit: isPro ? null : FREE_APPOINTMENT_LIMIT,
    canCreateAppointment: canCreateAppointment(isPro, appointmentCount),
    canUseAssistant: isUltra,
    canUseAutomations: isUltra,
    marketplaceCommissionPercent: isUltra
      ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
      : getMarketplaceCommissionPercent(subscription),
    hasStripeCustomer: isRealStripeCustomerId(subscription?.stripeCustomerId),
    stripeConfigured: isStripeConfigured(),
  };
}

/**
 * Reads the billing summary for the signed-in professional.
 *
 * @returns The billing summary, or `null` when there is no session.
 */
export async function getBillingSummaryForCurrentUser(): Promise<BillingSummaryDTO | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  return getBillingSummaryForUserId(userId);
}

/**
 * Creates a Stripe Checkout session for the selected billing interval.
 *
 * @param input - The monthly or yearly interval chosen by the professional.
 * @returns The Checkout URL on success, or a PT-BR failure message.
 */
export async function createCheckoutSessionAction(input: {
  tier?: PaidPlanTier;
  interval: BillingInterval;
}): Promise<ActionResult<{ url: string }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  const parsed = checkoutPlanSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Selecione um plano e período de cobrança válidos.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return {
      success: false,
      message: "O pagamento via Stripe ainda não foi configurado neste ambiente. Defina STRIPE_SECRET_KEY e os IDs de preço no .env.",
    };
  }

  const { tier, interval } = parsed.data;
  const priceId = getStripePriceId(interval, tier);
  if (!priceId) {
    const missingEnv = getStripePriceEnvName(interval, tier);
    return {
      success: false,
      message: `O plano selecionado ainda não tem um preço configurado no Stripe (${missingEnv}).`,
    };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { subscription: true },
    });

    if (!user) {
      return { success: false, message: "Usuário não encontrado. Faça login novamente." };
    }

    const stripe = getStripe();
    const baseUrl = getAppBaseUrl();

    // Prevent double-subscribing: active Stripe-managed subscribers switch plans via Stripe Customer Portal
    if (
      isRealStripeCustomerId(user.subscription?.stripeCustomerId) &&
      Boolean(user.subscription?.stripeSubscriptionId) &&
      isProSubscription(user.subscription)
    ) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: user.subscription.stripeCustomerId,
        return_url: `${baseUrl}/planos`,
      });
      return {
        success: true,
        message: "Redirecionando para o portal de gerenciamento da sua assinatura.",
        data: { url: portal.url },
      };
    }

    let stripeCustomerId = isRealStripeCustomerId(user.subscription?.stripeCustomerId)
      ? user.subscription.stripeCustomerId
      : null;

    if (!stripeCustomerId) {
      const customer = await stripe.customers.create(
        {
          email: user.email,
          name: user.name ?? undefined,
          metadata: {
            userId: user.id,
          },
        },
        { idempotencyKey: `psiquia-stripe-customer-${user.id}` },
      );
      stripeCustomerId = customer.id;

      await prisma.subscription.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          stripeCustomerId,
          plan: "FREE",
          status: "INACTIVE",
        },
        update: {
          stripeCustomerId,
        },
      });
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      locale: "pt-BR",
      allow_promotion_codes: true,
      client_reference_id: user.id,
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      metadata: {
        userId: user.id,
        tier,
        interval,
      },
      subscription_data: {
        metadata: {
          userId: user.id,
          tier,
          interval,
        },
      },
      success_url: `${baseUrl}/painel?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/planos?billing=canceled`,
    });

    if (!checkoutSession.url) {
      return {
        success: false,
        message: "Não foi possível gerar o link de pagamento no Stripe. Tente novamente.",
      };
    }

    return {
      success: true,
      message: "Redirecionando para o checkout seguro do Stripe...",
      data: { url: checkoutSession.url },
    };
  } catch (error) {
    logSafeError("createCheckoutSessionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível iniciar o pagamento com o Stripe agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Creates a Stripe billing portal session so the professional can manage their subscription.
 *
 * @returns The portal URL on success, or a PT-BR failure message.
 */
export async function createBillingPortalSessionAction(): Promise<ActionResult<{ url: string }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return {
      success: false,
      message: "O Stripe ainda não foi configurado neste ambiente.",
    };
  }

  try {
    const subscription = await prisma.subscription.findUnique({
      where: { userId },
    });

    if (!isRealStripeCustomerId(subscription?.stripeCustomerId)) {
      return {
        success: false,
        message: "Nenhuma assinatura Stripe encontrada para esta conta.",
      };
    }

    const stripe = getStripe();
    const baseUrl = getAppBaseUrl();

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: subscription.stripeCustomerId,
      return_url: `${baseUrl}/planos`,
    });

    return {
      success: true,
      message: "Abrindo o portal de cobrança do Stripe...",
      data: { url: portalSession.url },
    };
  } catch (error) {
    logSafeError("createBillingPortalSessionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível abrir o portal do Stripe agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Confirms a Stripe Checkout session and mirrors its subscription locally after payment.
 *
 * @param sessionId - The Stripe Checkout session ID returned to the success page.
 * @returns The refreshed billing summary on success, or a PT-BR failure message.
 */
export async function syncCheckoutSessionAction(sessionId: string): Promise<ActionResult<BillingSummaryDTO>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  if (!sessionId || !sessionId.startsWith("cs_") || !process.env.STRIPE_SECRET_KEY?.trim()) {
    return { success: false, message: "Sessão de checkout inválida." };
  }

  try {
    const stripe = getStripe();
    const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["subscription"],
    });

    const existingSub = await prisma.subscription.findUnique({
      where: { userId },
      select: { stripeCustomerId: true },
    });

    const sessionCustomerId = typeof checkoutSession.customer === "string" ? checkoutSession.customer : (checkoutSession.customer?.id ?? null);

    const belongsToUser =
      checkoutSession.client_reference_id === userId ||
      checkoutSession.metadata?.userId === userId ||
      (existingSub?.stripeCustomerId && sessionCustomerId === existingSub.stripeCustomerId);

    if (!belongsToUser) {
      return {
        success: false,
        message: "Não foi possível confirmar esta sessão de pagamento para sua conta.",
      };
    }

    if (checkoutSession.subscription) {
      const stripeSub =
        typeof checkoutSession.subscription === "string"
          ? await stripe.subscriptions.retrieve(checkoutSession.subscription)
          : checkoutSession.subscription;
      await syncSubscriptionFromStripe(stripeSub, userId);
    }

    revalidatePath("/painel");
    revalidatePath("/planos");

    const updated = await getBillingSummaryForUserId(userId);
    const activeLabel = formatPlanLabel(updated.plan, updated.interval);
    return {
      success: true,
      message: updated.isPro ? `Assinatura ${activeLabel} ativada com sucesso!` : "Status da assinatura atualizado.",
      data: updated,
    };
  } catch (error) {
    logSafeError("syncCheckoutSessionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não conseguimos confirmar o status do pagamento agora. Aguarde alguns segundos e recarregue a página.",
      ),
    };
  }
}
