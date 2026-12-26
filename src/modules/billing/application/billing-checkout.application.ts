import "server-only";
import { prisma } from "@/shared/database";
import { getAppBaseUrl } from "@/shared/config/app-url";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  BILLING_PLANS,
  formatPlanLabel,
  getPixPlanPriceCents,
  getPixUpgradePriceCents,
  isProSubscription,
  resolveActivePlan,
  type BillingInterval,
  type BillingSummaryDTO,
  type CheckoutPaymentMethod,
  type PaidPlanTier,
  type PlanTier,
} from "@/modules/billing/domain/billing";
import {
  getStripe,
  getStripeFounderCouponId,
  getStripePriceEnvName,
  getStripePriceId,
  syncSubscriptionFromStripe,
} from "@/modules/billing/infrastructure/stripe";
import { lockAndCheckFounderEligibility } from "@/modules/billing/application/founder-offer.application";
import {
  PIX_PLAN_QR_EXPIRES_SECONDS,
  fulfillPixPlanCheckoutSession,
} from "@/modules/billing/application/pix-billing.application";
import {
  createPlanRefundRequestForUser,
  type RefundScope,
} from "@/modules/billing/application/plan-refunds.application";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import {
  getBillingSummaryForUserId,
  isRealStripeCustomerId,
} from "./billing-summary.application";

export async function createCheckoutSessionForUser(params: {
  userId: string;
  tier: PaidPlanTier;
  interval: BillingInterval;
  paymentMethod: CheckoutPaymentMethod;
}): Promise<ActionResult<{ url: string }>> {
  const { userId, tier, interval, paymentMethod } = params;

  const priceId =
    paymentMethod === "card" ? getStripePriceId(interval, tier) : null;
  if (paymentMethod === "card" && !priceId) {
    const missingEnv = getStripePriceEnvName(interval, tier);
    return {
      success: false,
      message: `O plano selecionado ainda não tem um preço configurado no Stripe (${missingEnv}).`,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { subscription: true },
  });

  if (!user) {
    return {
      success: false,
      message: "Usuário não encontrado. Faça login novamente.",
    };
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
  const formattedPixExpiry = sub?.currentPeriodEnd
    ? formatDateDDMMYY(sub.currentPeriodEnd)
    : null;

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
      if (
        activeCardPlan === "PRO" &&
        tier === "ULTRA" &&
        sub.stripeSubscriptionId
      ) {
        const effectiveInterval: BillingInterval =
          sub.interval === "yearly" ? "yearly" : "monthly";
        const ultraPriceId = getStripePriceId(effectiveInterval, "ULTRA");
        if (!ultraPriceId) {
          const missingEnv = getStripePriceEnvName(effectiveInterval, "ULTRA");
          return {
            success: false,
            message: `O plano Ultra ainda não tem um preço configurado no Stripe (${missingEnv}).`,
          };
        }

        const upgradeAmountCents = getPixUpgradePriceCents(effectiveInterval);
        const formattedRenewal = sub.currentPeriodEnd
          ? formatDateDDMMYY(sub.currentPeriodEnd)
          : null;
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
            message:
              "Não foi possível iniciar o pagamento do upgrade no Stripe. Tente novamente.",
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
        message:
          "Redirecionando para o portal de gerenciamento da sua assinatura.",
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

  let stripeCustomerId = isRealStripeCustomerId(sub?.stripeCustomerId)
    ? sub.stripeCustomerId
    : null;

  if (!stripeCustomerId) {
    const customer = await stripe.customers.create(
      {
        email: user.email,
        name: user.name ?? undefined,
        metadata: { userId: user.id },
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
      update: { stripeCustomerId },
    });
  }

  if (paymentMethod === "pix") {
    const isUpgradeProToUltra = activePixPlan === "PRO" && tier === "ULTRA";
    const effectiveInterval: BillingInterval =
      isUpgradeProToUltra && sub?.interval === "yearly"
        ? "yearly"
        : isUpgradeProToUltra
          ? "monthly"
          : interval;
    const founderEligible =
      !isUpgradeProToUltra && effectiveInterval === "monthly"
        ? (await lockAndCheckFounderEligibility(user.id)).userEligible
        : false;
    const amountCents = isUpgradeProToUltra
      ? getPixUpgradePriceCents(effectiveInterval)
      : getPixPlanPriceCents(tier, effectiveInterval, { founderEligible });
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
        : founderEligible
          ? "Oferta de Fundador (1ª mensalidade via Pix). Renovações futuras pelo valor padrão."
          : "Pagamento avulso via Pix válido por 1 mês (sem renovação automática).";

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "brl",
      customer: stripeCustomerId,
      locale: "pt-BR",
      branding_settings: { display_name: "Psiquia" },
      allowed_payment_method_types: ["pix"],
      payment_method_options: {
        pix: { expires_after_seconds: PIX_PLAN_QR_EXPIRES_SECONDS },
      },
      client_reference_id: user.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "brl",
            unit_amount: amountCents,
            product_data: { name: planTitle, description: planDescription },
          },
        },
      ],
      payment_intent_data: {
        metadata: {
          kind,
          userId: user.id,
          tier: isUpgradeProToUltra ? "ULTRA" : tier,
          interval: effectiveInterval,
          founderApplied: String(founderEligible),
        },
      },
      metadata: {
        kind,
        userId: user.id,
        tier: isUpgradeProToUltra ? "ULTRA" : tier,
        interval: effectiveInterval,
        founderApplied: String(founderEligible),
      },
      success_url: `${baseUrl}/painel?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/planos?billing=canceled`,
    });

    if (!checkoutSession.url) {
      return {
        success: false,
        message:
          "Não foi possível gerar o pagamento Pix no Stripe. Tente novamente.",
      };
    }

    return {
      success: true,
      message: "Redirecionando para o pagamento Pix seguro do Stripe...",
      data: { url: checkoutSession.url },
    };
  }

  const founderCouponId = interval === "monthly" ? getStripeFounderCouponId() : null;
  const cardFounderEligible =
    founderCouponId !== null && (await lockAndCheckFounderEligibility(user.id)).userEligible;

  const checkoutSession = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: stripeCustomerId,
    locale: "pt-BR",
    branding_settings: { display_name: "Psiquia" },
    allowed_payment_method_types: ["card"],
    ...(cardFounderEligible && founderCouponId
      ? { discounts: [{ coupon: founderCouponId }] }
      : { allow_promotion_codes: true }),
    client_reference_id: user.id,
    line_items: [{ price: priceId!, quantity: 1 }],
    metadata: { userId: user.id, tier, interval, founderApplied: String(cardFounderEligible) },
    subscription_data: { metadata: { userId: user.id, tier, interval, founderApplied: String(cardFounderEligible) } },
    success_url: `${baseUrl}/painel?billing=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/planos?billing=canceled`,
  });

  if (!checkoutSession.url) {
    return {
      success: false,
      message:
        "Não foi possível gerar o link de pagamento no Stripe. Tente novamente.",
    };
  }

  return {
    success: true,
    message: "Redirecionando para o checkout seguro do Stripe...",
    data: { url: checkoutSession.url },
  };
}

export async function createBillingPortalSessionForUser(
  userId: string,
): Promise<ActionResult<{ url: string }>> {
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
}

export async function syncCheckoutSessionForUser(
  userId: string,
  sessionId: string,
): Promise<ActionResult<BillingSummaryDTO>> {
  const stripe = getStripe();
  const checkoutSession = await stripe.checkout.sessions.retrieve(sessionId, {
    expand: ["subscription"],
  });

  const existingSub = await prisma.subscription.findUnique({
    where: { userId },
    select: { stripeCustomerId: true },
  });

  const sessionCustomerId =
    typeof checkoutSession.customer === "string"
      ? checkoutSession.customer
      : (checkoutSession.customer?.id ?? null);

  const belongsToUser =
    checkoutSession.client_reference_id === userId ||
    checkoutSession.metadata?.userId === userId ||
    (existingSub?.stripeCustomerId &&
      sessionCustomerId === existingSub.stripeCustomerId);

  if (!belongsToUser) {
    return {
      success: false,
      message:
        "Não foi possível confirmar esta sessão de pagamento para sua conta.",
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
      { source: "sync_checkout_session" },
    );
  } else if (
    checkoutSession.mode === "payment" &&
    checkoutSession.payment_status === "paid" &&
    (checkoutSession.metadata?.kind === "pix_plan_purchase" ||
      checkoutSession.metadata?.kind === "pix_plan_upgrade")
  ) {
    await fulfillPixPlanCheckoutSession(checkoutSession);
  }

  const updated = await getBillingSummaryForUserId(userId);
  const activeLabel = formatPlanLabel(updated.plan, updated.interval);
  return {
    success: true,
    message: updated.isPro
      ? `Assinatura ${activeLabel} ativada com sucesso!`
      : "Status da assinatura atualizado.",
    data: updated,
  };
}

export async function requestPlanRefundForUser(
  userId: string,
  scope: RefundScope,
): Promise<ActionResult<{ recordId: string }>> {
  const res = await createPlanRefundRequestForUser(userId, scope);
  if (!res.ok) {
    return { success: false, message: res.message };
  }
  return {
    success: true,
    message:
      scope === "UPGRADE_ONLY"
        ? "Pedido de reembolso do upgrade enviado! Nossa equipe analisará em breve e, ao aprovar, seu plano voltará ao Psiquia Pro."
        : "Pedido de reembolso total enviado! Nossa equipe analisará em breve e, ao aprovar, o valor será devolvido pelo Stripe.",
    data: { recordId: res.recordId },
  };
}
