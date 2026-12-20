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

export interface ExpiredHoldCleanupTx {
  appointment: {
    findMany: (args: {
      where: {
        userId: string;
        confirmationStatus: string;
        isPaid: boolean;
        id?: { not: string };
        OR: Array<{ paymentHoldExpiresAt: null } | { paymentHoldExpiresAt: { lte: Date } }>;
      };
      select: {
        id: true;
        confirmationStatus: true;
        isPaid: true;
        paymentHoldExpiresAt: true;
      };
    }) => Promise<
      Array<{
        id: string;
        confirmationStatus?: string | null;
        isPaid?: boolean | null;
        paymentHoldExpiresAt?: Date | null;
      }>
    >;
    deleteMany: (args: {
      where: {
        userId: string;
        id: { in: string[] };
        confirmationStatus: string;
        isPaid: boolean;
      };
    }) => Promise<{ count: number }>;
  };
  acquisitionLead: {
    updateMany: (args: {
      where: {
        userId: string;
        appointmentId: { in: string[] };
        status: string;
      };
      data: {
        status: string;
      };
    }) => Promise<{ count: number }>;
  };
}

/**
 * Deletes expired unpaid `AWAITING_PAYMENT` holds for a psychologist and cancels their
 * corresponding `PENDING_PAYMENT` acquisition leads.
 *
 * Must be invoked inside a Prisma `$transaction` that already holds
 * `pg_advisory_xact_lock(hashtext('schedule:' || userId))`, before inserting or moving
 * an appointment, so expired rows neither trigger `23P01` exclusion-constraint errors
 * nor remain in the table to cause late-webhook double-bookings.
 *
 * @param tx - Transaction client holding the psychologist's schedule advisory lock.
 * @param userId - Psychologist user ID whose expired holds should be released.
 * @param now - Reference timestamp for expiration comparison.
 * @param options - Optional appointment ID to exclude from cleanup.
 * @returns The IDs of the expired hold appointments removed.
 */
export async function releaseExpiredPaymentHoldsInTx(
  tx: ExpiredHoldCleanupTx,
  userId: string,
  now: Date = new Date(),
  options?: { excludeAppointmentId?: string },
): Promise<string[]> {
  const excludeId = options?.excludeAppointmentId;

  const candidates = await tx.appointment.findMany({
    where: {
      userId,
      confirmationStatus: "AWAITING_PAYMENT",
      isPaid: false,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: [{ paymentHoldExpiresAt: null }, { paymentHoldExpiresAt: { lte: now } }],
    },
    select: {
      id: true,
      confirmationStatus: true,
      isPaid: true,
      paymentHoldExpiresAt: true,
    },
  });

  const expiredIds = candidates
    .filter((row) => row.id !== excludeId && isExpiredPaymentHold(row, now))
    .map((row) => row.id);

  if (expiredIds.length === 0) {
    return [];
  }

  await tx.acquisitionLead.updateMany({
    where: {
      userId,
      appointmentId: { in: expiredIds },
      status: "PENDING_PAYMENT",
    },
    data: { status: "CANCELLED" },
  });

  await tx.appointment.deleteMany({
    where: {
      userId,
      id: { in: expiredIds },
      confirmationStatus: "AWAITING_PAYMENT",
      isPaid: false,
    },
  });

  return expiredIds;
}
