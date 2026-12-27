import { z } from "zod";

import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { isAdminAccount } from "@/modules/authentication/domain/professional-access";
import { UTC_MINUS_3_OFFSET_MS, formatDateDDMMYY } from "@/shared/datetime/date-utils";

export const FREE_APPOINTMENT_LIMIT = 25;
export const PRO_MARKETPLACE_COMMISSION_PERCENT = 20;
export const ULTRA_MARKETPLACE_COMMISSION_PERCENT = 15;
export const PIX_EXPIRATION_BANNER_DAYS = 7;
export const PIX_EXPIRATION_EMAIL_DAYS = 5;
export const FOUNDER_MAX_SUBSCRIBERS = 10;

export type PlanTier = "FREE" | "PRO" | "ULTRA";
export type PaidPlanTier = "PRO" | "ULTRA";
export type BillingInterval = "monthly" | "yearly";
export type BillingSource = "STRIPE_SUBSCRIPTION" | "PIX_PREPAID";
export type CheckoutPaymentMethod = "card" | "pix";
export type SubscriptionStatus = "INACTIVE" | "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "UNPAID" | "INCOMPLETE";

export const PIX_UPGRADE_PRICE_CENTS: Record<BillingInterval, number> = {
  monthly: 3000, // R$ 30,00 (Pro R$ 69,90 -> Ultra R$ 99,90)
  yearly: 28800, // R$ 288,00 (Pro R$ 670,80 -> Ultra R$ 958,80)
};

export interface RefundEligibilitySummary {
  canRequestUpgradeRefund: boolean;
  canRequestFullRefund: boolean;
  upgradeAmountCents: number | null;
  fullAmountCents: number | null;
  hasPendingUpgradeRefund: boolean;
  hasPendingFullRefund: boolean;
}

export interface BillingSummaryDTO {
  plan: PlanTier;
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  billingSource: BillingSource;
  /** True for any active paid tier (`PRO` or `ULTRA`). */
  isPro: boolean;
  /** True only when the active tier is `ULTRA`. */
  isUltra: boolean;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  appointmentCount: number;
  appointmentLimit: number | null;
  canCreateAppointment: boolean;
  /** AI Virtual Assistant & proactive insights (exclusive to `ULTRA`). */
  canUseAssistant: boolean;
  /** Automated WhatsApp Cloud API reminders & Google Calendar/Meet sync (exclusive to `ULTRA`). */
  canUseAutomations: boolean;
  /** Marketplace 1st-session commission percentage (`20` on Pro, `15` on Ultra). */
  marketplaceCommissionPercent: number;
  hasStripeCustomer: boolean;
  /** True only when the professional has a recurring Stripe Subscription (card) manageable via Portal. */
  hasRecurringSubscription: boolean;
  stripeConfigured: boolean;
  refundEligibility?: RefundEligibilitySummary;
  founderOfferRemaining?: number;
  founderEligible?: boolean;
}

export const BILLING_PLANS = {
  FREE: {
    tier: "FREE" as const,
    name: "Gratuito",
    description: "Ideal para começar a organizar sua agenda clínica sem cartão de crédito.",
    priceLabel: "R$ 0",
    periodLabel: "/mês",
    features: [
      `Até ${FREE_APPOINTMENT_LIMIT} agendamentos na agenda`,
      "Grade semanal flexível (06h às 22h) e bloqueios/feriados",
      "Cadastro de pacientes com CPF, WhatsApp e pacotes",
      "Controle manual de status de pagamento",
      "Modo Discreto (Alt+D), backup (JSON/CSV) e app PWA",
    ],
  },
  PRO: {
    tier: "PRO" as const,
    name: "Psiquia Pro",
    description: "Consultório completo, prontuário criptografado, fiscal e captação na vitrine.",
    founderBadge: "Oferta de Fundador",
    commissionPercent: PRO_MARKETPLACE_COMMISSION_PERCENT,
    monthly: {
      interval: "monthly" as const,
      label: "Mensal",
      amountCents: 4990,
      priceLabel: "R$ 49,90",
      regularAmountCents: 6990,
      regularPriceLabel: "R$ 69,90",
      periodLabel: "/mês",
      helperText: "Oferta de Fundador exclusiva para as 10 primeiras assinaturas: R$ 49,90 na 1ª assinatura do plano mensal; depois R$ 69,90/mês.",
    },
    yearly: {
      interval: "yearly" as const,
      label: "Anual",
      amountCents: 47880,
      priceLabel: "R$ 478,80",
      regularAmountCents: 67080,
      regularPriceLabel: "R$ 670,80",
      monthlyEquivalentLabel: "R$ 39,90/mês",
      regularMonthlyEquivalentLabel: "R$ 55,90/mês",
      periodLabel: "/ano",
      savingsBadge: "20% OFF",
      helperText: "Cobrança anual via Stripe (equivale a R$ 55,90/mês). Cancele quando quiser.",
    },
    features: [
      "Agendamentos ilimitados e séries recorrentes (semanal/quinzenal/mensal)",
      "Prontuário Simplificado criptografado (AES-256-GCM • LGPD/CFP)",
      "Documentos Psicológicos em PDF (laudos, atestados e declarações)",
      "Link público (/agendar/seu-nome) + Portal do Paciente gratuito",
      "Resumo financeiro em R$, Recibos em PDF e Receita Saúde (CSV)",
      "Pix Copia e Cola e cobranças no WhatsApp em 1 clique",
      "Vitrine com CRP verificado (20% só na 1ª sessão de novos pacientes)",
    ],
  },
  ULTRA: {
    tier: "ULTRA" as const,
    name: "Psiquia Ultra",
    description: "Automação total com Copiloto IA, WhatsApp automático, Google Meet e taxa reduzida.",
    founderBadge: "Oferta de Fundador",
    commissionPercent: ULTRA_MARKETPLACE_COMMISSION_PERCENT,
    monthly: {
      interval: "monthly" as const,
      label: "Mensal",
      amountCents: 7990,
      priceLabel: "R$ 79,90",
      regularAmountCents: 9990,
      regularPriceLabel: "R$ 99,90",
      periodLabel: "/mês",
      helperText: "Oferta de Fundador exclusiva para as 10 primeiras assinaturas: R$ 79,90 na 1ª assinatura do plano mensal; depois R$ 99,90/mês.",
    },
    yearly: {
      interval: "yearly" as const,
      label: "Anual",
      amountCents: 76680,
      priceLabel: "R$ 766,80",
      regularAmountCents: 95880,
      regularPriceLabel: "R$ 958,80",
      monthlyEquivalentLabel: "R$ 63,90/mês",
      regularMonthlyEquivalentLabel: "R$ 79,90/mês",
      periodLabel: "/ano",
      savingsBadge: "20% OFF",
      helperText: "Cobrança anual via Stripe (equivale a R$ 79,90/mês). Cancele quando quiser.",
    },
    features: [
      "Tudo do Psiquia Pro incluído",
      "Assistente Virtual com Copiloto IA (Gemini) para agenda e rotina",
      "Insights proativos de IA (risco de evasão e horários vagos)",
      "Lembretes automáticos no WhatsApp (Meta API) com confirmação na agenda",
      "Modo texto ultra-neutro (CFP) para lembretes automáticos",
      "Google Calendar bidirecional + Google Meet automático nas sessões",
      "Vitrine com comissão reduzida para 15% só na 1ª sessão",
    ],
  },
} as const;

export const checkoutPlanSchema = z.object({
  tier: z
    .enum(["PRO", "ULTRA"], {
      errorMap: () => ({
        message: "Selecione um plano válido (Pro ou Ultra).",
      }),
    })
    .default("PRO"),
  interval: z.enum(["monthly", "yearly"], {
    errorMap: () => ({
      message: "Selecione um período de cobrança válido (mensal ou anual).",
    }),
  }),
  paymentMethod: z
    .enum(["card", "pix"], {
      errorMap: () => ({
        message: "Selecione uma forma de pagamento válida (cartão ou Pix).",
      }),
    })
    .default("card"),
});

export type CheckoutPlanInput = z.input<typeof checkoutPlanSchema>;

/**
 * Adds 1 calendar month (`monthly`) or 1 calendar year (`yearly`) in fixed UTC-3 (Brasília),
 * clamping to the last valid day of the target month (e.g. 31/01 -> 28/02 or 29/02 in leap years;
 * 29/02/2028 + 1 year -> 28/02/2029) while preserving the wall-clock time in Brasília.
 */
export function addCalendarBillingPeriodUTC3(start: Date, interval: BillingInterval): Date {
  const shifted = new Date(start.getTime() + UTC_MINUS_3_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth();
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const second = shifted.getUTCSeconds();
  const ms = shifted.getUTCMilliseconds();

  const targetYear = interval === "yearly" ? year + 1 : year + Math.floor((month + 1) / 12);
  const targetMonth = interval === "yearly" ? month : (month + 1) % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);

  const utcMs = Date.UTC(targetYear, targetMonth, clampedDay, hour, minute, second, ms) - UTC_MINUS_3_OFFSET_MS;
  return new Date(utcMs);
}

/**
 * Returns the fixed BRL centavos price for a one-off Pix plan period (Pro or Ultra, monthly or yearly).
 * Founder pricing applies ONLY to the first monthly payment for the first 10 subscribers; yearly and
 * subsequent monthly payments always use the regular price.
 */
export function getPixPlanPriceCents(
  tier: PaidPlanTier,
  interval: BillingInterval,
  options?: { founderEligible?: boolean },
): number {
  if (interval === "yearly") {
    return BILLING_PLANS[tier].yearly.regularAmountCents;
  }
  return options?.founderEligible
    ? BILLING_PLANS[tier].monthly.amountCents
    : BILLING_PLANS[tier].monthly.regularAmountCents;
}

/**
 * Returns the fixed BRL centavos difference for upgrading an active Pix Pro plan to Ultra
 * while keeping the existing expiration date (`R$ 30,00` monthly, `R$ 288,00` yearly).
 */
export function getPixUpgradePriceCents(interval: BillingInterval): number {
  return PIX_UPGRADE_PRICE_CENTS[interval];
}

/**
 * Computes whether the Pix expiration warning banner should be shown (within the last 7 days before expiry).
 */
export function getPixExpirationBannerState(
  billing: {
    billingSource?: BillingSource | null;
    isPro: boolean;
    currentPeriodEnd: string | null;
  },
  now: Date = new Date(),
): { show: boolean; daysLeft: number | null; formattedDate: string | null } {
  if (billing.billingSource !== "PIX_PREPAID" || !billing.isPro || !billing.currentPeriodEnd) {
    return { show: false, daysLeft: null, formattedDate: null };
  }
  const endDate = new Date(billing.currentPeriodEnd);
  if (Number.isNaN(endDate.getTime())) {
    return { show: false, daysLeft: null, formattedDate: null };
  }
  const remainingMs = endDate.getTime() - now.getTime();
  if (remainingMs <= 0) {
    return { show: false, daysLeft: 0, formattedDate: formatDateDDMMYY(endDate) };
  }
  const windowMs = PIX_EXPIRATION_BANNER_DAYS * 24 * 60 * 60 * 1000;
  const daysLeft = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  return {
    show: remainingMs <= windowMs,
    daysLeft,
    formattedDate: formatDateDDMMYY(endDate),
  };
}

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
 * Resolves the effective active plan tier (`FREE`, `PRO`, or `ULTRA`) for a subscription record.
 * A 24-hour grace window keeps paid access active while a webhook catches up with Stripe.
 */
export function resolveActivePlan(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        billingSource?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): PlanTier {
  if (!subscription?.status) return "FREE";
  const upperStatus = subscription.status.trim().toUpperCase();
  if (upperStatus !== "ACTIVE" && upperStatus !== "TRIALING") {
    return "FREE";
  }

  if (subscription.currentPeriodEnd) {
    const endDate = subscription.currentPeriodEnd instanceof Date ? subscription.currentPeriodEnd : new Date(subscription.currentPeriodEnd);

    if (!Number.isNaN(endDate.getTime())) {
      const isPixPrepaid = subscription.billingSource?.trim().toUpperCase() === "PIX_PREPAID";
      // Pix prepaid has no automatic renewal, so it returns to FREE immediately at expiration.
      // Recurring Stripe card subscriptions keep a 24h webhook/clock grace window.
      const graceMs = isPixPrepaid ? 0 : 24 * 60 * 60 * 1000;
      if (isPixPrepaid ? endDate.getTime() <= now.getTime() : endDate.getTime() + graceMs < now.getTime()) {
        return "FREE";
      }
    }
  }

  const upperPlan = subscription.plan?.trim().toUpperCase();
  if (upperPlan === "ULTRA") {
    return "ULTRA";
  }

  return "PRO";
}

/**
 * Decides whether a subscription currently grants at least Psiquia Pro (`PRO` or `ULTRA`).
 */
export function isProSubscription(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        billingSource?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): boolean {
  return resolveActivePlan(subscription, now) !== "FREE";
}

/**
 * Decides whether a subscription currently grants Psiquia Ultra (`ULTRA`).
 */
export function isUltraSubscription(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        billingSource?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): boolean {
  return resolveActivePlan(subscription, now) === "ULTRA";
}

export interface PlanAccountIdentity {
  role?: string | null;
  email?: string | null;
  isAdmin?: boolean;
}

/**
 * Resolves the effective plan tier for an account, granting `ULTRA` to platform Admins
 * (recognized either by `role === "ADMIN"` or `ADMIN_EMAILS`) regardless of subscription.
 * Non-admin accounts follow strictly {@link resolveActivePlan}.
 */
export function resolveEffectivePlan(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  account?: PlanAccountIdentity | null,
  now: Date = new Date(),
): PlanTier {
  if (
    account &&
    isAdminAccount({
      role: account.role,
      isAdmin: Boolean(account.isAdmin) || isAdminEmail(account.email),
    })
  ) {
    return "ULTRA";
  }
  return resolveActivePlan(subscription, now);
}

/**
 * Decides whether an account has at least Psiquia Pro access (Admin or active Pro/Ultra subscription).
 */
export function hasProAccess(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  account?: PlanAccountIdentity | null,
  now: Date = new Date(),
): boolean {
  return resolveEffectivePlan(subscription, account, now) !== "FREE";
}

/**
 * Decides whether an account has Psiquia Ultra access (Admin or active Ultra subscription).
 */
export function hasUltraAccess(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  account?: PlanAccountIdentity | null,
  now: Date = new Date(),
): boolean {
  return resolveEffectivePlan(subscription, account, now) === "ULTRA";
}

/**
 * Returns the marketplace 1st-session commission percentage for a professional's active plan.
 * `ULTRA` pays 15%; `PRO` (and fallback) pays 20%.
 */
export function getMarketplaceCommissionPercent(
  subscription:
    | {
        plan?: string | null;
        status?: string | null;
        currentPeriodEnd?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): number {
  return isUltraSubscription(subscription, now) ? ULTRA_MARKETPLACE_COMMISSION_PERCENT : PRO_MARKETPLACE_COMMISSION_PERCENT;
}

/**
 * Resolves both paid plan tier (`PRO` | `ULTRA`) and billing interval from a Stripe price ID.
 */
export function resolvePlanAndIntervalFromPriceId(
  priceId: string | null | undefined,
  env: {
    monthlyPriceId?: string | null;
    yearlyPriceId?: string | null;
    ultraMonthlyPriceId?: string | null;
    ultraYearlyPriceId?: string | null;
  } = {},
): { plan: PaidPlanTier; interval: BillingInterval } | null {
  if (!priceId) return null;
  if (env.ultraMonthlyPriceId && priceId === env.ultraMonthlyPriceId) {
    return { plan: "ULTRA", interval: "monthly" };
  }
  if (env.ultraYearlyPriceId && priceId === env.ultraYearlyPriceId) {
    return { plan: "ULTRA", interval: "yearly" };
  }
  if (env.monthlyPriceId && priceId === env.monthlyPriceId) {
    return { plan: "PRO", interval: "monthly" };
  }
  if (env.yearlyPriceId && priceId === env.yearlyPriceId) {
    return { plan: "PRO", interval: "yearly" };
  }
  return null;
}

/**
 * Resolves the billing interval from a Stripe price ID by comparing it with the configured IDs.
 *
 * @param priceId - The price ID reported by Stripe.
 * @param env - The configured Pro and Ultra monthly/yearly price IDs.
 * @returns `"monthly"`, `"yearly"`, or `null` when the ID matches none.
 */
export function resolveIntervalFromPriceId(
  priceId: string | null | undefined,
  env: {
    monthlyPriceId?: string | null;
    yearlyPriceId?: string | null;
    ultraMonthlyPriceId?: string | null;
    ultraYearlyPriceId?: string | null;
  } = {},
): BillingInterval | null {
  return resolvePlanAndIntervalFromPriceId(priceId, env)?.interval ?? null;
}

/**
 * Formats a PT-BR display name for a plan tier + optional billing interval.
 */
export function formatPlanLabel(plan: PlanTier, interval?: BillingInterval | null): string {
  if (plan === "FREE") return "Plano Gratuito";
  const baseName = plan === "ULTRA" ? "Psiquia Ultra" : "Psiquia Pro";
  if (!interval) return baseName;
  return `${baseName} (${interval === "yearly" ? "Anual" : "Mensal"})`;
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
