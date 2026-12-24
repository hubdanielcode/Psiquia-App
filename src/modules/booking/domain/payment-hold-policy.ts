export const ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE =
  "Este agendamento está aguardando pagamento online. Aguarde a confirmação ou a expiração da reserva para alterá-lo.";

export interface PaymentHoldLike {
  confirmationStatus?: string | null;
  isPaid?: boolean | null;
  paymentHoldExpiresAt?: Date | null;
}

/**
 * Returns `true` when an appointment row is an unpaid `AWAITING_PAYMENT` checkout hold
 * whose reservation window (`paymentHoldExpiresAt`) is still active.
 */
export function isActivePaymentHold(
  appt: PaymentHoldLike,
  now: Date = new Date(),
): boolean {
  if (appt.confirmationStatus !== "AWAITING_PAYMENT") return false;
  if (appt.isPaid) return false;
  if (!appt.paymentHoldExpiresAt) return false;
  return appt.paymentHoldExpiresAt.getTime() > now.getTime();
}

/**
 * Returns `true` when an appointment row is an unpaid `AWAITING_PAYMENT` checkout hold
 * whose reservation window (`paymentHoldExpiresAt`) has already elapsed (or is unset).
 */
export function isExpiredPaymentHold(
  appt: PaymentHoldLike,
  now: Date = new Date(),
): boolean {
  if (appt.confirmationStatus !== "AWAITING_PAYMENT") return false;
  if (appt.isPaid) return false;
  if (!appt.paymentHoldExpiresAt) return true;
  return appt.paymentHoldExpiresAt.getTime() <= now.getTime();
}
