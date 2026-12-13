import { z } from "zod";

export const FREE_APPOINTMENT_LIMIT = 25;

export type PlanTier = "FREE" | "PRO";
export type BillingInterval = "monthly" | "yearly";
export type SubscriptionStatus = "INACTIVE" | "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "UNPAID" | "INCOMPLETE";

export interface BillingSummaryDTO {
  plan: PlanTier;
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  isPro: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  appointmentCount: number;
  appointmentLimit: number | null;
  canCreateAppointment: boolean;
  canUseAssistant: boolean;
  hasStripeCustomer: boolean;
  stripeConfigured: boolean;
}

export const BILLING_PLANS = {
  FREE: {
    tier: "FREE" as const,
    name: "Gratuito",
    description: "Ideal para começar a organizar sua agenda clínica.",
    priceLabel: "R$ 0",
    periodLabel: "/mês",
    features: [
      `Até ${FREE_APPOINTMENT_LIMIT} agendamentos na agenda`,
      "Grade semanal das 08:00h às 20:00h",
      "Visualização em grade e tabela",
      "Controle manual de status de pagamento",
      "Login com Google ou e-mail e senha",
    ],
  },
  PRO: {
    tier: "PRO" as const,
    name: "Psiquia Pro",
    description: "Para profissionais que querem agenda sem limites e assistente inteligente.",
    monthly: {
      interval: "monthly" as const,
      label: "Mensal",
      amountCents: 3990,
      priceLabel: "R$ 39,90",
      periodLabel: "/mês",
      helperText: "Cobrança mensal recorrente via Stripe. Cancele quando quiser.",
    },
    yearly: {
      interval: "yearly" as const,
      label: "Anual",
      amountCents: 43990,
      priceLabel: "R$ 439,90",
      monthlyEquivalentLabel: "R$ 36,65/mês",
      periodLabel: "/ano",
      savingsBadge: "1 mês grátis",
      helperText: "Cobrança anual via Stripe (equivale a R$ 36,65/mês). Cancele quando quiser.",
    },
    features: [
      "Agendamentos ilimitados e séries recorrentes (semanal/quinzenal)",
      "Assistente Virtual com Copiloto IA (Gemini) e WhatsApp em 1 clique",
      "Link público de agendamento online (/book/seu-nome)",
      "Prontuário Simplificado criptografado (AES-256-GCM • LGPD/CFP)",
      "Resumo financeiro em R$, Recibos em PDF e Exportação Receita Saúde",
      "Lembretes automáticos no WhatsApp (Meta API) e Google Calendar / Meet",
    ],
  },
} as const;

export const checkoutPlanSchema = z.object({
  interval: z.enum(["monthly", "yearly"], {
    errorMap: () => ({
      message: "Selecione um período de cobrança válido (mensal ou anual).",
    }),
  }),
});

export type CheckoutPlanInput = z.infer<typeof checkoutPlanSchema>;

const STRIPE_STATUS_MAP: Record<string, SubscriptionStatus> = {
  active: "ACTIVE",
  trialing: "TRIALING",
  past_due: "PAST_DUE",
  canceled: "CANCELED",
  unpaid: "UNPAID",
  incomplete: "INCOMPLETE",
  incomplete_expired: "CANCELED",
  paused: "INACTIVE",
};

/**
 * Maps a raw Stripe subscription status to the internal status enum.
 *
 * @param stripeStatus - The status reported by Stripe, possibly empty.
 * @returns The internal status; unknown or missing values become `INACTIVE`.
 */
export function normalizeStripeStatus(stripeStatus: string | null | undefined): SubscriptionStatus {
  if (!stripeStatus) return "INACTIVE";
  const normalized = stripeStatus.trim().toLowerCase();
  return STRIPE_STATUS_MAP[normalized] ?? "INACTIVE";
}

/**
 * Decides whether a subscription currently grants Psiquia Pro.
 * A 24-hour grace window keeps Pro active while a webhook catches up with Stripe.
 *
 * @param subscription - The subscription status and optional period end.
 * @param now - The reference instant, passed explicitly for deterministic tests.
 * @returns `true` when the status is `ACTIVE` or `TRIALING` and not past the grace window.
 */
export function isProSubscription(
  subscription:
    | {
        status?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): boolean {
  if (!subscription?.status) return false;
  const upper = subscription.status.trim().toUpperCase();
  if (upper !== "ACTIVE" && upper !== "TRIALING") {
    return false;
  }

  if (subscription.currentPeriodEnd) {
    const endDate = subscription.currentPeriodEnd instanceof Date ? subscription.currentPeriodEnd : new Date(subscription.currentPeriodEnd);

    if (!Number.isNaN(endDate.getTime())) {
      // Allow a 24h webhook/clock grace window past currentPeriodEnd while Stripe still reports ACTIVE/TRIALING
      const graceMs = 24 * 60 * 60 * 1000;
      if (endDate.getTime() + graceMs < now.getTime()) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Resolves the billing interval from a Stripe price ID by comparing it with the configured IDs.
 *
 * @param priceId - The price ID reported by Stripe.
 * @param env - The configured monthly and yearly price IDs.
 * @returns `"monthly"`, `"yearly"`, or `null` when the ID matches neither.
 */
export function resolveIntervalFromPriceId(
  priceId: string | null | undefined,
  env: {
    monthlyPriceId?: string | null;
    yearlyPriceId?: string | null;
  } = {},
): BillingInterval | null {
  if (!priceId) return null;
  if (env.monthlyPriceId && priceId === env.monthlyPriceId) {
    return "monthly";
  }
  if (env.yearlyPriceId && priceId === env.yearlyPriceId) {
    return "yearly";
  }
  return null;
}

/**
 * Decides whether the plan still allows another appointment.
 *
 * @param isPro - Whether the professional has Psiquia Pro.
 * @param currentAppointmentCount - The number of appointments already stored.
 * @returns `true` for Pro, or while the Free limit has not been reached.
 */
export function canCreateAppointment(isPro: boolean, currentAppointmentCount: number): boolean {
  if (isPro) return true;
  return currentAppointmentCount < FREE_APPOINTMENT_LIMIT;
}

/**
 * Counts the appointments left on the Free plan.
 *
 * @param isPro - Whether the professional has Psiquia Pro.
 * @param currentAppointmentCount - The number of appointments already stored.
 * @returns The remaining count, never negative, or `null` for Pro.
 */
export function getRemainingFreeAppointments(isPro: boolean, currentAppointmentCount: number): number | null {
  if (isPro) return null;
  return Math.max(0, FREE_APPOINTMENT_LIMIT - Math.max(0, currentAppointmentCount));
}

/**
 * Translates an internal subscription status to a PT-BR label for the interface.
 *
 * @param status - The internal subscription status.
 * @param cancelAtPeriodEnd - Whether a cancellation is already scheduled.
 * @returns The PT-BR label shown next to the plan.
 */
export function formatSubscriptionStatusLabel(status: SubscriptionStatus, cancelAtPeriodEnd = false): string {
  if (cancelAtPeriodEnd && (status === "ACTIVE" || status === "TRIALING")) {
    return "Cancelamento agendado";
  }

  switch (status) {
    case "ACTIVE":
      return "Ativa";
    case "TRIALING":
      return "Período de teste";
    case "PAST_DUE":
      return "Pagamento pendente";
    case "UNPAID":
      return "Em atraso";
    case "CANCELED":
      return "Cancelada";
    case "INCOMPLETE":
      return "Aguardando pagamento";
    default:
      return "Plano gratuito";
  }
}
