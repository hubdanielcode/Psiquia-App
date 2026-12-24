import "server-only";
import type { prisma } from "@/shared/database";
import {
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  getRemainingFreeAppointments,
} from "@/modules/billing/domain/billing";
import {
  calculateLeadCommissionCents,
  resolveLeadStatusOnAppointmentDelete,
} from "@/modules/directory/domain/directory-utils";

export const CONFLICT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Enforces the Free plan appointment limit inside a transaction under the schedule advisory lock.
 *
 * @param tx - Transaction client scoped to appointments.
 * @param userId - Authenticated professional user ID.
 * @param incoming - How many appointments the operation is about to create.
 * @returns `null` when allowed, or the PT-BR limit message.
 */
export async function assertFreeAppointmentCapacity(
  tx: Pick<typeof prisma, "appointment">,
  userId: string,
  incoming: number,
): Promise<string | null> {
  const currentCount = await tx.appointment.count({ where: { userId } });
  if (canCreateAppointment(false, currentCount)) {
    const remaining = getRemainingFreeAppointments(false, currentCount) ?? 0;
    if (incoming <= remaining) return null;
    return `Você atingiu o limite de ${FREE_APPOINTMENT_LIMIT} agendamentos do plano Gratuito: restam ${remaining} e esta série cria ${incoming}. Faça upgrade para o Psiquia Pro para criar agendamentos ilimitados.`;
  }
  return `Você atingiu o limite de ${FREE_APPOINTMENT_LIMIT} agendamentos do plano Gratuito. Faça upgrade para o Psiquia Pro para criar agendamentos ilimitados.`;
}

/**
 * Synchronizes an acquisition lead between `BOOKED` and `COMPLETED` when its
 * linked appointment's payment status changes.
 */
export async function syncAcquisitionLeadPaymentStatus(
  userId: string,
  appointmentId: string,
  isPaid: boolean,
  priceCents: number | null,
  db: Pick<typeof prisma, "acquisitionLead">,
): Promise<void> {
  const lead = await db.acquisitionLead.findFirst({
    where: { userId, appointmentId },
  });
  if (!lead) return;

  if (isPaid && lead.status === "BOOKED") {
    const effectivePrice =
      typeof priceCents === "number" && priceCents > 0
        ? priceCents
        : lead.sessionPriceCents;
    await db.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        status: "COMPLETED",
        sessionPriceCents: effectivePrice,
        commissionCents: calculateLeadCommissionCents(
          effectivePrice,
          lead.commissionPercent,
        ),
      },
    });
  } else if (!isPaid && lead.status === "COMPLETED") {
    await db.acquisitionLead.update({
      where: { id: lead.id },
      data: { status: "BOOKED" },
    });
  }
}

/**
 * Transitions only `BOOKED` (unpaid) acquisition leads using the pure
 * `resolveLeadStatusOnAppointmentDelete` rule. `COMPLETED`, `INVOICED`, and
 * `PAID` leads remain intact (with `appointmentId` cleared by `onDelete: SetNull`).
 */
export async function handleAcquisitionLeadsOnAppointmentDelete(
  userId: string,
  appointmentIds: string[],
  db: Pick<typeof prisma, "acquisitionLead">,
): Promise<void> {
  if (appointmentIds.length === 0) return;

  await db.acquisitionLead.updateMany({
    where: {
      userId,
      appointmentId: { in: appointmentIds },
      status: "BOOKED",
    },
    data: {
      status: resolveLeadStatusOnAppointmentDelete("BOOKED"),
    },
  });
}
