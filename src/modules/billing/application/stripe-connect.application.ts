import "server-only";
import { prisma } from "@/shared/database";
import type { ActionResult } from "@/shared/contracts/action-result";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import {
  createConnectLoginLink,
  createConnectOnboardingLink,
  ensureExpressConnectAccount,
  syncConnectAccountToDb,
} from "@/modules/billing/infrastructure/stripe-connect.server";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
} from "@/modules/billing/domain/billing";
import {
  getMarketplacePayoutPercent,
  isStripeConnectReady,
} from "@/modules/billing/domain/stripe-connect-utils";

export interface StripeConnectStatusDTO {
  accountId: string | null;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  ready: boolean;
}

export async function createStripeConnectOnboardingForUser(
  userId: string,
): Promise<ActionResult<{ url: string }>> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true },
  });
  if (!user) {
    return { success: false, message: "Conta não encontrada." };
  }

  const accountId = await ensureExpressConnectAccount({
    userId,
    email: user.email,
    name: user.name,
  });
  const url = await createConnectOnboardingLink(accountId);

  return {
    success: true,
    message:
      "Redirecionando para o cadastro seguro de recebimentos na Stripe...",
    data: { url },
  };
}

export async function syncStripeConnectStatusForUser(params: {
  userId: string;
  isAdmin: boolean;
}): Promise<{
  result: ActionResult<StripeConnectStatusDTO>;
  shouldRevalidate: boolean;
}> {
  const { userId, isAdmin } = params;

  const [config, subscription] = await Promise.all([
    prisma.clinicScheduleConfig.findUnique({
      where: { userId },
      select: { stripeConnectAccountId: true },
    }),
    prisma.subscription.findUnique({
      where: { userId },
      select: { plan: true, status: true, currentPeriodEnd: true },
    }),
  ]);

  if (!config?.stripeConnectAccountId) {
    return {
      result: {
        success: true,
        message: "Nenhuma conta de recebimentos conectada ainda.",
        data: {
          accountId: null,
          onboardingComplete: false,
          chargesEnabled: false,
          payoutsEnabled: false,
          ready: false,
        },
      },
      shouldRevalidate: false,
    };
  }

  const stripe = getStripe();
  const account = await stripe.accounts.retrieve(config.stripeConnectAccountId);
  await syncConnectAccountToDb(account);

  const status: StripeConnectStatusDTO = {
    accountId: account.id,
    onboardingComplete: Boolean(account.details_submitted),
    chargesEnabled: Boolean(account.charges_enabled),
    payoutsEnabled: Boolean(account.payouts_enabled),
    ready: isStripeConnectReady({
      stripeConnectAccountId: account.id,
      stripeConnectChargesEnabled: account.charges_enabled,
      stripeConnectPayoutsEnabled: account.payouts_enabled,
    }),
  };

  const effectiveCommissionPercent = isAdmin
    ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
    : getMarketplaceCommissionPercent(subscription);
  const payoutPercent = getMarketplacePayoutPercent(effectiveCommissionPercent);

  return {
    result: {
      success: true,
      message: status.ready
        ? `Conta bancária verificada e pronta para receber os ${payoutPercent}% automaticamente!`
        : "Cadastro recebido! Aguardando validação final da Stripe para liberar os recebimentos.",
      data: status,
    },
    shouldRevalidate: true,
  };
}

export async function openStripeConnectDashboardForUser(
  userId: string,
): Promise<ActionResult<{ url: string }>> {
  const config = await prisma.clinicScheduleConfig.findUnique({
    where: { userId },
    select: {
      stripeConnectAccountId: true,
      stripeConnectOnboardingComplete: true,
    },
  });
  if (!config?.stripeConnectAccountId || !config.stripeConnectOnboardingComplete) {
    return {
      success: false,
      message:
        "Conclua primeiro a conexão da sua conta bancária antes de abrir o painel de repasses.",
    };
  }

  const url = await createConnectLoginLink(config.stripeConnectAccountId);
  return {
    success: true,
    message: "Abrindo seu painel de repasses...",
    data: { url },
  };
}
