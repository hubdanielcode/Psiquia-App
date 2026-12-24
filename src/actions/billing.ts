"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  checkoutPlanSchema,
  type BillingInterval,
  type BillingSummaryDTO,
  type CheckoutPaymentMethod,
  type PaidPlanTier,
} from "@/modules/billing/domain/billing";
import type { RefundScope } from "@/modules/billing/application/plan-refunds.application";
import { getBillingSummaryForUserId } from "@/modules/billing/application/billing-summary.application";
import {
  createBillingPortalSessionForUser,
  createCheckoutSessionForUser,
  requestPlanRefundForUser,
  syncCheckoutSessionForUser,
} from "@/modules/billing/application/billing-checkout.application";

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
 * Creates a Stripe Checkout session (or Portal session for active recurring subscribers).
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
      message:
        "O pagamento via Stripe ainda não foi configurado neste ambiente. Defina STRIPE_SECRET_KEY e os IDs de preço no .env.",
    };
  }

  try {
    return await createCheckoutSessionForUser({
      userId: profCheck.userId,
      tier: parsed.data.tier,
      interval: parsed.data.interval,
      paymentMethod: parsed.data.paymentMethod,
    });
  } catch (error) {
    logSafeError("createCheckoutSessionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível iniciar o pagamento com o Stripe agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Creates a Stripe billing portal session so the professional can manage their subscription.
 */
export async function createBillingPortalSessionAction(): Promise<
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
    return await createBillingPortalSessionForUser(profCheck.userId);
  } catch (error) {
    logSafeError("createBillingPortalSessionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível abrir o portal do Stripe agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Confirms a Stripe Checkout session and mirrors its subscription locally after payment.
 */
export async function syncCheckoutSessionAction(
  sessionId: string,
): Promise<ActionResult<BillingSummaryDTO>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  if (
    !sessionId ||
    !sessionId.startsWith("cs_") ||
    !process.env.STRIPE_SECRET_KEY?.trim()
  ) {
    return { success: false, message: "Sessão de checkout inválida." };
  }

  try {
    const result = await syncCheckoutSessionForUser(userId, sessionId);
    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/planos");
    }
    return result;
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
export async function requestPlanRefundAction(
  scope: RefundScope,
): Promise<ActionResult<{ recordId: string }>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  if (scope !== "UPGRADE_ONLY" && scope !== "FULL") {
    return { success: false, message: "Selecione uma opção válida de reembolso." };
  }

  try {
    const result = await requestPlanRefundForUser(profCheck.userId, scope);
    if (result.success) {
      revalidatePath("/planos");
      revalidatePath("/admin");
    }
    return result;
  } catch (error) {
    logSafeError("requestPlanRefundAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível registrar seu pedido de reembolso agora. Tente novamente ou envie um e-mail ao suporte.",
      ),
    };
  }
}
