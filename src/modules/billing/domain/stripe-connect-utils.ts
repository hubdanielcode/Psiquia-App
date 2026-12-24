export const MIN_MARKETPLACE_SESSION_CENTS = 1000; // R$ 10,00
export const DEFAULT_MARKETPLACE_COMMISSION_PERCENT = 20;
export const ULTRA_MARKETPLACE_COMMISSION_PERCENT = 15;
export const BOOKING_HOLD_MINUTES = 30;

/**
 * Computes the psychologist payout percentage corresponding to a marketplace commission percentage
 * (e.g. 20% commission -> 80% payout; 15% commission -> 85% payout).
 */
export function getMarketplacePayoutPercent(
  commissionPercent: number = DEFAULT_MARKETPLACE_COMMISSION_PERCENT,
): number {
  const safePercent = Math.min(50, Math.max(0, Math.round(commissionPercent)));
  return 100 - safePercent;
}

export interface MarketplaceSplitBreakdown {
  totalCents: number;
  commissionPercent: number;
  platformFeeCents: number;
  professionalNetCents: number;
}

/**
 * Computes the exact integer BRL centavos split for a Vitrine first-session Destination Charge.
 * Defaults to 20% Psiquia platform fee / 80% psychologist net transfer.
 */
export function calculateMarketplaceSplitCents(
  sessionPriceCents: number,
  commissionPercent: number = DEFAULT_MARKETPLACE_COMMISSION_PERCENT,
): MarketplaceSplitBreakdown | null {
  if (!Number.isInteger(sessionPriceCents) || sessionPriceCents < MIN_MARKETPLACE_SESSION_CENTS) {
    return null;
  }
  const safePercent = Math.min(50, Math.max(0, Math.round(commissionPercent)));
  const platformFeeCents = Math.round((sessionPriceCents * safePercent) / 100);
  const professionalNetCents = sessionPriceCents - platformFeeCents;

  return {
    totalCents: sessionPriceCents,
    commissionPercent: safePercent,
    platformFeeCents,
    professionalNetCents,
  };
}

/**
 * Reports whether a psychologist's Stripe Connect Express account is fully ready to receive payouts.
 */
export function isStripeConnectReady(
  config:
    | {
        stripeConnectAccountId?: string | null;
        stripeConnectChargesEnabled?: boolean | null;
        stripeConnectPayoutsEnabled?: boolean | null;
      }
    | null
    | undefined,
): boolean {
  if (!config?.stripeConnectAccountId?.trim()) return false;
  return Boolean(config.stripeConnectChargesEnabled && config.stripeConnectPayoutsEnabled);
}

/**
 * Determines whether a public booking must go through Stripe Checkout with a 20%/80% Destination Charge split.
 * Only applies to brand-new patients acquired via the Vitrine (`MARKETPLACE`) when Connect is active.
 */
export function shouldRequireMarketplaceCheckout(params: {
  acquisitionSource: string;
  isBrandNewPatient: boolean;
  commissionOptIn: boolean;
  sessionPriceCents: number | null | undefined;
  stripeConnectReady: boolean;
  stripeSecretConfigured: boolean;
}): boolean {
  if (params.acquisitionSource !== "MARKETPLACE") return false;
  if (!params.isBrandNewPatient) return false;
  if (!params.commissionOptIn) return false;
  if (!params.stripeConnectReady || !params.stripeSecretConfigured) return false;
  if (typeof params.sessionPriceCents !== "number" || params.sessionPriceCents < MIN_MARKETPLACE_SESSION_CENTS) {
    return false;
  }
  return true;
}

/**
 * Checks whether an appointment still occupies a schedule slot.
 * Unpaid Stripe Checkout holds (`AWAITING_PAYMENT`) whose `paymentHoldExpiresAt` has elapsed do not block slots.
 */
export function isActiveAppointmentSlotOccupant(
  appt: {
    confirmationStatus?: string | null;
    paymentHoldExpiresAt?: Date | null;
  },
  now: Date = new Date(),
): boolean {
  if (appt.confirmationStatus !== "AWAITING_PAYMENT") {
    return true;
  }
  if (!appt.paymentHoldExpiresAt) {
    return false;
  }
  return appt.paymentHoldExpiresAt.getTime() > now.getTime();
}
