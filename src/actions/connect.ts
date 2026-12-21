"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { getStripe } from "@/lib/stripe";
import {
  createConnectLoginLink,
  createConnectOnboardingLink,
  ensureExpressConnectAccount,
  syncConnectAccountToDb,
} from "@/lib/stripe-connect.server";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
} from "@/lib/billing";
import { getMarketplacePayoutPercent, isStripeConnectReady } from "@/lib/stripe-connect-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import type { ActionResult } from "@/actions/auth";

export interface StripeConnectStatusDTO {
  accountId: string | null;
  onboardingComplete: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  ready: boolean;
}

/**
 * Starts or resumes Stripe Connect Express onboarding so the psychologist can receive
 * the automatic payout split from first consultations of eligible new Vitrine patients.
 */
export async function createStripeConnectOnboardingAction(): Promise<ActionResult<{ url: string }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return {
      success: false,
      message: "O Stripe ainda não está configurado neste ambiente.",
    };
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: profCheck.userId },
      select: { email: true, name: true },
    });
    if (!user) {
      return { success: false, message: "Conta não encontrada." };
    }

    const accountId = await ensureExpressConnectAccount({
      userId: profCheck.userId,
      email: user.email,
      name: user.name,
    });
    const url = await createConnectOnboardingLink(accountId);

    return {
      success: true,
      message: "Redirecionando para o cadastro seguro de recebimentos na Stripe...",
      data: { url },
    };
  } catch (error) {
    logSafeError("createStripeConnectOnboardingAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível iniciar a conexão bancária na Stripe agora. Verifique se o Stripe Connect está ativado na conta.",
      ),
    };
  }
}

/**
 * Retrieves the latest Stripe Connect account status for the logged-in psychologist and syncs it to DB.
 */
export async function syncStripeConnectStatusAction(): Promise<ActionResult<StripeConnectStatusDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return { success: false, message: "O Stripe não está configurado neste ambiente." };
  }

  try {
    const [config, subscription] = await Promise.all([
      prisma.clinicScheduleConfig.findUnique({
        where: { userId: profCheck.userId },
        select: { stripeConnectAccountId: true },
      }),
      prisma.subscription.findUnique({
        where: { userId: profCheck.userId },
        select: { plan: true, status: true, currentPeriodEnd: true },
      }),
    ]);
    if (!config?.stripeConnectAccountId) {
      return {
        success: true,
        message: "Nenhuma conta de recebimentos conectada ainda.",
        data: {
          accountId: null,
          onboardingComplete: false,
          chargesEnabled: false,
          payoutsEnabled: false,
          ready: false,
        },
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

    const effectiveCommissionPercent = profCheck.isAdmin
      ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
      : getMarketplaceCommissionPercent(subscription);
    const payoutPercent = getMarketplacePayoutPercent(effectiveCommissionPercent);

    revalidatePath("/divulgacao");
    revalidatePath("/psicologos");

    return {
      success: true,
      message: status.ready
        ? `Conta bancária verificada e pronta para receber os ${payoutPercent}% automaticamente!`
        : "Cadastro recebido! Aguardando validação final da Stripe para liberar os recebimentos.",
      data: status,
    };
  } catch (error) {
    logSafeError("syncStripeConnectStatusAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o status da sua conta Stripe agora."),
    };
  }
}

/**
 * Generates a temporary Express Dashboard login link so the psychologist can view payouts and transfers.
 */
export async function openStripeConnectDashboardAction(): Promise<ActionResult<{ url: string }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  try {
    const config = await prisma.clinicScheduleConfig.findUnique({
      where: { userId: profCheck.userId },
      select: {
        stripeConnectAccountId: true,
        stripeConnectOnboardingComplete: true,
      },
    });
    if (!config?.stripeConnectAccountId || !config.stripeConnectOnboardingComplete) {
      return {
        success: false,
        message: "Conclua primeiro a conexão da sua conta bancária antes de abrir o painel de repasses.",
      };
    }

    const url = await createConnectLoginLink(config.stripeConnectAccountId);
    return {
      success: true,
      message: "Abrindo seu painel de repasses...",
      data: { url },
    };
  } catch (error) {
    logSafeError("openStripeConnectDashboardAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível abrir o painel de repasses agora."),
    };
  }
}
