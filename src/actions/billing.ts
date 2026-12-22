"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { isAdminEmail } from "@/lib/admin-auth";
import { isAdminAccount } from "@/lib/professional-access";
import {
  BILLING_PLANS,
  FREE_APPOINTMENT_LIMIT,
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  canCreateAppointment,
  checkoutPlanSchema,
  formatPlanLabel,
  getMarketplaceCommissionPercent,
  getPixPlanPriceCents,
  getPixUpgradePriceCents,
  isProSubscription,
  normalizeStripeStatus,
  resolveActivePlan,
  type BillingInterval,
  type BillingSource,
  type BillingSummaryDTO,
  type CheckoutPaymentMethod,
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
import { PIX_PLAN_QR_EXPIRES_SECONDS, fulfillPixPlanCheckoutSession } from "@/lib/pix-billing.server";
import {
  createPlanRefundRequestForUser,
  getRefundEligibilityForUserId,
  type RefundScope,
} from "@/lib/plan-refunds.server";
import { formatDateDDMMYY } from "@/lib/date-utils";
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
  const [subscription, appointmentCount, user, refundEligibility] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.appointment.count({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true } }),
    getRefundEligibilityForUserId(userId).catch(() => undefined),
  ]);

  const isAdmin = isAdminAccount({ role: user?.role, isAdmin: isAdminEmail(user?.email) });
  const billingSource: BillingSource =
    subscription?.billingSource === "PIX_PREPAID" ? "PIX_PREPAID" : "STRIPE_SUBSCRIPTION";
  const status: SubscriptionStatus = isAdmin ? "ACTIVE" : parseStoredStatus(subscription?.status);
  const plan: PlanTier = isAdmin ? "ULTRA" : resolveActivePlan(subscription);
  const isPro = plan !== "FREE";
  const isUltra = plan === "ULTRA";
  const hasStripeCustomer = isRealStripeCustomerId(subscription?.stripeCustomerId);
  const hasRecurringSubscription =
    hasStripeCustomer &&
    billingSource === "STRIPE_SUBSCRIPTION" &&
    Boolean(subscription?.stripeSubscriptionId);

  return {
    plan,
    status,
    interval: parseStoredInterval(subscription?.interval),
    billingSource,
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
    hasStripeCustomer,
    hasRecurringSubscription,
    stripeConfigured: isStripeConfigured(),
    refundEligibility: isAdmin ? undefined : refundEligibility,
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
  paymentMethod?: CheckoutPaymentMethod;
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
      message: "Selecione um plano, período e forma de pagamento válidos.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return {
      success: false,
      message: "O pagamento via Stripe ainda não foi configurado neste ambiente. Defina STRIPE_SECRET_KEY e os IDs de preço no .env.",
    };
  }

  const { tier, interval, paymentMethod } = parsed.data;
  const priceId = paymentMethod === "card" ? getStripePriceId(interval, tier) : null;
  if (paymentMethod === "card" && !priceId) {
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
    const sub = user.subscription;
    const isPixSource = sub?.billingSource === "PIX_PREPAID";
    const hasActiveCardSub =
      !isPixSource &&
      isRealStripeCustomerId(sub?.stripeCustomerId) &&
      Boolean(sub?.stripeSubscriptionId) &&
      isProSubscription(sub);
    const activePixPlan: PlanTier = isPixSource ? resolveActivePlan(sub) : "FREE";
    const formattedPixExpiry = sub?.currentPeriodEnd ? formatDateDDMMYY(sub.currentPeriodEnd) : null;

    if (paymentMethod === "card") {
      // Prevent double billing: active Pix prepaid period blocks starting a recurring card subscription
      if (activePixPlan !== "FREE") {
        return {
          success: false,
          message: formattedPixExpiry
            ? `Você já possui um plano ativo pago via Pix até ${formattedPixExpiry}. Para evitar cobrança dupla, aguarde o vencimento antes de assinar no cartão.`
            : "Você já possui um plano ativo pago via Pix. Aguarde o vencimento antes de assinar no cartão.",
        };
      }

      // Active Stripe-managed subscribers: Pro → Ultra uses standalone fixed-price card Checkout;
      // other actions open the Stripe Customer Portal.
      if (hasActiveCardSub && sub?.stripeCustomerId) {
        const activeCardPlan: PlanTier = resolveActivePlan(sub);
        if (activeCardPlan === "PRO" && tier === "ULTRA" && sub.stripeSubscriptionId) {
          const effectiveInterval: BillingInterval = sub.interval === "yearly" ? "yearly" : "monthly";
          const ultraPriceId = getStripePriceId(effectiveInterval, "ULTRA");
          if (!ultraPriceId) {
            const missingEnv = getStripePriceEnvName(effectiveInterval, "ULTRA");
            return {
              success: false,
              message: `O plano Ultra ainda não tem um preço configurado no Stripe (${missingEnv}).`,
            };
          }

          const upgradeAmountCents = getPixUpgradePriceCents(effectiveInterval);
          const formattedRenewal = sub.currentPeriodEnd ? formatDateDDMMYY(sub.currentPeriodEnd) : null;
          const upgradeDescription = formattedRenewal
            ? `Diferença fixa para subir ao Ultra mantendo o vencimento em ${formattedRenewal}. A próxima renovação cobrará o Psiquia Ultra cheio.`
            : "Diferença fixa para subir ao Ultra mantendo o vencimento atual. A próxima renovação cobrará o Psiquia Ultra cheio.";

          const upgradeCheckout = await stripe.checkout.sessions.create({
            mode: "payment",
            currency: "brl",
            customer: sub.stripeCustomerId,
            locale: "pt-BR",
            branding_settings: {
              display_name: "Psiquia",
            },
            allowed_payment_method_types: ["card"],
            client_reference_id: user.id,
            line_items: [
              {
                quantity: 1,
                price_data: {
                  currency: "brl",
                  unit_amount: upgradeAmountCents,
                  product_data: {
                    name: `Upgrade Psiquia Pro → Ultra (${effectiveInterval === "yearly" ? "Anual" : "Mensal"})`,
                    description: upgradeDescription,
                  },
                },
              },
            ],
            payment_intent_data: {
              metadata: {
                kind: "card_plan_upgrade",
                userId: user.id,
                subscriptionId: sub.stripeSubscriptionId,
                tier: "ULTRA",
                interval: effectiveInterval,
              },
            },
            metadata: {
              kind: "card_plan_upgrade",
              userId: user.id,
              subscriptionId: sub.stripeSubscriptionId,
              tier: "ULTRA",
              interval: effectiveInterval,
            },
            success_url: `${baseUrl}/painel?billing=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${baseUrl}/planos?billing=canceled`,
          });

          if (!upgradeCheckout.url) {
            return {
              success: false,
              message: "Não foi possível iniciar o pagamento do upgrade no Stripe. Tente novamente.",
            };
          }

          return {
            success: true,
            message: "Redirecionando para o pagamento do upgrade no Stripe...",
            data: { url: upgradeCheckout.url },
          };
        }

        const portal = await stripe.billingPortal.sessions.create({
          customer: sub.stripeCustomerId,
          return_url: `${baseUrl}/planos`,
        });
        return {
          success: true,
          message: "Redirecionando para o portal de gerenciamento da sua assinatura.",
          data: { url: portal.url },
        };
      }
    } else {
      // paymentMethod === "pix"
      if (hasActiveCardSub) {
        return {
          success: false,
          message:
            "Você já possui uma assinatura ativa no cartão. Para evitar cobrança dupla, gerencie ou cancele sua assinatura no Portal do Cliente Stripe antes de pagar via Pix.",
        };
      }

      if (activePixPlan === "ULTRA") {
        return {
          success: false,
          message: formattedPixExpiry
            ? `Seu Psiquia Ultra via Pix já está ativo até ${formattedPixExpiry}. Não há renovação antecipada: faça um novo pagamento após o vencimento.`
            : "Seu Psiquia Ultra via Pix já está ativo. Faça um novo pagamento após o vencimento.",
        };
      }

      if (activePixPlan === "PRO" && tier === "PRO") {
        return {
          success: false,
          message: formattedPixExpiry
            ? `Seu Psiquia Pro via Pix já está ativo até ${formattedPixExpiry}. Não há renovação antecipada: faça um novo pagamento após o vencimento.`
            : "Seu Psiquia Pro via Pix já está ativo. Faça um novo pagamento após o vencimento.",
        };
      }
    }

    let stripeCustomerId = isRealStripeCustomerId(sub?.stripeCustomerId) ? sub.stripeCustomerId : null;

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

    if (paymentMethod === "pix") {
      const isUpgradeProToUltra = activePixPlan === "PRO" && tier === "ULTRA";
      const effectiveInterval: BillingInterval =
        isUpgradeProToUltra && sub?.interval === "yearly" ? "yearly" : isUpgradeProToUltra ? "monthly" : interval;
      const amountCents = isUpgradeProToUltra
        ? getPixUpgradePriceCents(effectiveInterval)
        : getPixPlanPriceCents(tier, effectiveInterval);
      const kind = isUpgradeProToUltra ? "pix_plan_upgrade" : "pix_plan_purchase";
      const planTitle = isUpgradeProToUltra
        ? `Upgrade Psiquia Pro → Ultra (${effectiveInterval === "yearly" ? "Anual" : "Mensal"}) — Pix`
        : `${BILLING_PLANS[tier].name} (${effectiveInterval === "yearly" ? "Anual" : "Mensal"}) — Pix`;
      const planDescription = isUpgradeProToUltra
        ? formattedPixExpiry
          ? `Diferença fixa para subir ao Ultra mantendo o vencimento atual em ${formattedPixExpiry}.`
          : "Diferença fixa para subir ao Ultra mantendo o vencimento atual."
        : effectiveInterval === "yearly"
          ? "Pagamento avulso via Pix válido por 1 ano (sem renovação automática)."
          : "Pagamento avulso via Pix válido por 1 mês (sem renovação automática).";

      const checkoutSession = await stripe.checkout.sessions.create({
        mode: "payment",
        currency: "brl",
        customer: stripeCustomerId,
        locale: "pt-BR",
        branding_settings: {
          display_name: "Psiquia",
        },
        allowed_payment_method_types: ["pix"],
        payment_method_options: {
          pix: {
            expires_after_seconds: PIX_PLAN_QR_EXPIRES_SECONDS,
          },
        },
        client_reference_id: user.id,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "brl",
              unit_amount: amountCents,
              product_data: {
                name: planTitle,
                description: planDescription,
              },
            },
          },
        ],
        payment_intent_data: {
          metadata: {
            kind,
            userId: user.id,
            tier: isUpgradeProToUltra ? "ULTRA" : tier,
            interval: effectiveInterval,
          },
        },
        metadata: {
          kind,
          userId: user.id,
          tier: isUpgradeProToUltra ? "ULTRA" : tier,
          interval: effectiveInterval,
        },
        success_url: `${baseUrl}/painel?billing=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${baseUrl}/planos?billing=canceled`,
      });

      if (!checkoutSession.url) {
        return {
          success: false,
          message: "Não foi possível gerar o pagamento Pix no Stripe. Tente novamente.",
        };
      }

      return {
        success: true,
        message: "Redirecionando para o pagamento Pix seguro do Stripe...",
        data: { url: checkoutSession.url },
      };
    }

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: stripeCustomerId,
      locale: "pt-BR",
      branding_settings: {
        display_name: "Psiquia",
      },
      allowed_payment_method_types: ["card"],
      allow_promotion_codes: true,
      client_reference_id: user.id,
      line_items: [
        {
          price: priceId!,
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
      const subscriptionId =
        typeof checkoutSession.subscription === "string"
          ? checkoutSession.subscription
          : checkoutSession.subscription.id;
      await syncSubscriptionFromStripe(
        { subscriptionId, customerId: sessionCustomerId },
        userId,
        {
          source: "sync_checkout_session",
        },
      );
    } else if (
      checkoutSession.mode === "payment" &&
      checkoutSession.payment_status === "paid" &&
      (checkoutSession.metadata?.kind === "pix_plan_purchase" ||
        checkoutSession.metadata?.kind === "pix_plan_upgrade")
    ) {
      await fulfillPixPlanCheckoutSession(checkoutSession);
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

/**
 * Submits a fixed-scope 7-day withdrawal refund request (`UPGRADE_ONLY` or `FULL`) for Admin review.
 */
export async function requestPlanRefundAction(scope: RefundScope): Promise<ActionResult<{ recordId: string }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  if (scope !== "UPGRADE_ONLY" && scope !== "FULL") {
    return { success: false, message: "Selecione uma opção válida de reembolso." };
  }

  try {
    const res = await createPlanRefundRequestForUser(profCheck.userId, scope);
    if (!res.ok) {
      return { success: false, message: res.message };
    }
    revalidatePath("/planos");
    revalidatePath("/admin");
    return {
      success: true,
      message:
        scope === "UPGRADE_ONLY"
          ? "Pedido de reembolso do upgrade enviado! Nossa equipe analisará em breve e, ao aprovar, seu plano voltará ao Psiquia Pro."
          : "Pedido de reembolso total enviado! Nossa equipe analisará em breve e, ao aprovar, o valor será devolvido pelo Stripe.",
      data: { recordId: res.recordId },
    };
  } catch (error) {
    logSafeError("requestPlanRefundAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível registrar seu pedido de reembolso agora. Tente novamente ou envie um e-mail ao suporte."),
    };
  }
}
