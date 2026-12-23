"use server";

import { revalidatePath } from "next/cache";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  createStripeConnectOnboardingForUser,
  openStripeConnectDashboardForUser,
  syncStripeConnectStatusForUser,
  type StripeConnectStatusDTO,
} from "@/modules/billing/application/stripe-connect.application";

export type { StripeConnectStatusDTO };

/**
 * Starts or resumes Stripe Connect Express onboarding so the psychologist can receive
 * the automatic payout split from first consultations of eligible new Vitrine patients.
 */
export async function createStripeConnectOnboardingAction(): Promise<
  ActionResult<{ url: string }>
> {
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
    return await createStripeConnectOnboardingForUser(profCheck.userId);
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
export async function syncStripeConnectStatusAction(): Promise<
  ActionResult<StripeConnectStatusDTO>
> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  if (!process.env.STRIPE_SECRET_KEY?.trim()) {
    return {
      success: false,
      message: "O Stripe não está configurado neste ambiente.",
    };
  }

  try {
    const { result, shouldRevalidate } = await syncStripeConnectStatusForUser({
      userId: profCheck.userId,
      isAdmin: profCheck.isAdmin,
    });
    if (shouldRevalidate) {
      revalidatePath("/divulgacao");
      revalidatePath("/psicologos");
    }
    return result;
  } catch (error) {
    logSafeError("syncStripeConnectStatusAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o status da sua conta Stripe agora.",
      ),
    };
  }
}

/**
 * Generates a temporary Express Dashboard login link so the psychologist can view payouts and transfers.
 */
export async function openStripeConnectDashboardAction(): Promise<
  ActionResult<{ url: string }>
> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  try {
    return await openStripeConnectDashboardForUser(profCheck.userId);
  } catch (error) {
    logSafeError("openStripeConnectDashboardAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível abrir o painel de repasses agora.",
      ),
    };
  }
}
