import "server-only";
import { prisma } from "@/shared/database";
import { loadUserScheduleGuard } from "@/shared/schedule/schedule-guard.server";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  serializeAppointment,
  type AppointmentDTO,
} from "@/shared/contracts/appointments.dto";
import { resolveOrCreatePatientIdInTx } from "@/modules/patients/application/patient-linking.application";
import { isProSubscription, isUltraSubscription } from "@/modules/billing/domain/billing";
import {
  checkScheduleAvailabilityForDate,
  findOverlappingAppointment,
  formatAppointmentConflictMessage,
  generateRecurrenceDates,
  type RecurrenceFrequency,
} from "@/modules/clinical/domain/clinic-utils";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE } from "@/modules/integrations/infrastructure/google-calendar";
import {
  deleteAppointmentFromGoogleCalendar,
  pushAppointmentToGoogleCalendar,
} from "@/modules/integrations/application/google-calendar-sync.application";
import { googleSyncErrorText } from "@/modules/integrations/domain/google-sync-errors";
import { getFriendlyErrorMessage, isScheduleConflictDatabaseError } from "@/shared/errors";
import { isActiveAppointmentSlotOccupant } from "@/modules/billing/domain/stripe-connect-utils";
import { ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE, isActivePaymentHold } from "@/modules/booking/domain/payment-hold-policy";
import { releaseExpiredPaymentHoldsInTx } from "@/modules/booking/application/release-expired-payment-holds.application";
import {
  CONFLICT_WINDOW_MS,
  assertFreeAppointmentCapacity,
  handleAcquisitionLeadsOnAppointmentDelete,
  syncAcquisitionLeadPaymentStatus,
} from "./appointments-helpers.server";

export interface ValidatedAppointmentData {
  name: string;
  date: Date;
  dateFormatted: string;
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  patientId: string | null;
  whatsappCallLink: string | null;
  usePackageCredit: boolean;
  recurrence?: {
    frequency: RecurrenceFrequency;
    occurrences: number;
  } | null;
}

export async function createAppointmentForUser(params: {
  userId: string;
  isAdmin: boolean;
  data: ValidatedAppointmentData;
  hasExplicitDuration: boolean;
}): Promise<ActionResult<AppointmentDTO>> {
  const { userId, isAdmin, data, hasExplicitDuration } = params;

  const [subscription, scheduleGuard] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    loadUserScheduleGuard(userId),
  ]);

  const isPro = isAdmin || isProSubscription(subscription);
  const effectiveDuration = hasExplicitDuration
    ? data.durationMinutes
    : scheduleGuard.config.slotDurationMinutes;
  const availabilityError = checkScheduleAvailabilityForDate(
    data.date,
    effectiveDuration,
    scheduleGuard.config,
    scheduleGuard.blockedSlots,
  );
  if (availabilityError) {
    return {
      success: false,
      message: availabilityError,
    };
  }

  let txResult;
  try {
    txResult = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${userId}`}))`;

    const now = new Date();
    await releaseExpiredPaymentHoldsInTx(tx, userId, now);

    if (!isPro) {
      const limitError = await assertFreeAppointmentCapacity(tx, userId, 1);
      if (limitError) {
        return { error: limitError };
      }
    }

    const nearbyAppointments = await tx.appointment.findMany({
      where: {
        userId,
        date: {
          gte: new Date(data.date.getTime() - CONFLICT_WINDOW_MS),
          lte: new Date(data.date.getTime() + CONFLICT_WINDOW_MS),
        },
      },
      select: {
        id: true,
        name: true,
        date: true,
        durationMinutes: true,
        confirmationStatus: true,
        paymentHoldExpiresAt: true,
      },
    });

    const activeNearby = nearbyAppointments.filter((a) =>
      isActiveAppointmentSlotOccupant(a, now),
    );
    const conflict = findOverlappingAppointment(
      data.date,
      effectiveDuration,
      activeNearby,
    );
    if (conflict) {
      return { error: formatAppointmentConflictMessage(conflict) };
    }

    let validPatientId: string | null = null;
    let debitedPackage = false;

    if (data.patientId) {
      const patient = await tx.patient.findFirst({
        where: { id: data.patientId, userId },
        select: { id: true },
      });
      if (patient) {
        validPatientId = patient.id;
        if (data.usePackageCredit) {
          const debited = await tx.patient.updateMany({
            where: { id: validPatientId, userId, packageCredits: { gt: 0 } },
            data: { packageCredits: { decrement: 1 } },
          });
          debitedPackage = debited.count === 1;
        }
      }
    }

    if (!validPatientId) {
      validPatientId = await resolveOrCreatePatientIdInTx(tx, userId, {
        name: data.name,
        phone: data.phone,
        priceCents: data.priceCents,
      });
    }

    const created = await tx.appointment.create({
      data: {
        name: data.name,
        date: data.date,
        durationMinutes: effectiveDuration,
        isPaid: debitedPackage ? true : data.isPaid,
        priceCents: data.priceCents,
        phone: data.phone,
        notes: data.notes,
        whatsappCallLink:
          data.whatsappCallLink ?? scheduleGuard.defaultWhatsappCallLink,
        userId,
        patientId: validPatientId,
      },
    });

    return { created, debitedPackage };
  });
  } catch (error) {
    if (isScheduleConflictDatabaseError(error)) {
      return { success: false, message: getFriendlyErrorMessage(error) };
    }
    throw error;
  }

  if ("error" in txResult) {
    return {
      success: false,
      message: txResult.error ?? "Não foi possível salvar o agendamento.",
    };
  }

  const { created, debitedPackage: shouldDebitPackage } = txResult;
  const synced = await pushAppointmentToGoogleCalendar(userId, created);

  return {
    success: true,
    message: shouldDebitPackage
      ? `Agendamento de ${created.name} salvo (1 crédito do pacote utilizado)!`
      : `Agendamento de ${created.name} salvo para ${data.dateFormatted}!`,
    data: serializeAppointment({
      ...created,
      googleEventId: synced.googleEventId,
      meetLink: synced.meetLink,
    }),
  };
}

export async function createAppointmentSeriesForUser(params: {
  userId: string;
  isAdmin: boolean;
  data: ValidatedAppointmentData & {
    recurrence: {
      frequency: RecurrenceFrequency;
      occurrences: number;
    };
  };
  hasExplicitDuration: boolean;
}): Promise<ActionResult<AppointmentDTO[]>> {
  const { userId, isAdmin, data, hasExplicitDuration } = params;

  const [subscription, scheduleGuard] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    loadUserScheduleGuard(userId),
  ]);
  const isPro = isAdmin || isProSubscription(subscription);
  if (!isPro) {
    return {
      success: false,
      message:
        "Séries recorrentes (semanais e quinzenais) são exclusivas do Psiquia Pro.",
    };
  }

  let validPatientId: string | null = null;
  if (data.patientId) {
    const patient = await prisma.patient.findFirst({
      where: { id: data.patientId, userId },
    });
    if (patient) validPatientId = patient.id;
  }

  const effectiveDuration = hasExplicitDuration
    ? data.durationMinutes
    : scheduleGuard.config.slotDurationMinutes;
  const { frequency, occurrences } = data.recurrence;
  const dates = generateRecurrenceDates(data.date, frequency, occurrences);

  for (const occurrenceDate of dates) {
    const availabilityError = checkScheduleAvailabilityForDate(
      occurrenceDate,
      effectiveDuration,
      scheduleGuard.config,
      scheduleGuard.blockedSlots,
    );
    if (availabilityError) {
      return {
        success: false,
        message: `Não foi possível criar a série: em ${formatDateDDMMYY(occurrenceDate)} — ${availabilityError}`,
      };
    }
  }

  let seriesTx;
  try {
    seriesTx = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${userId}`}))`;

    const now = new Date();
    await releaseExpiredPaymentHoldsInTx(tx, userId, now);

    // Defense-in-depth: if a Free account ever reaches this transaction, enforce the
    // 25-appointment ceiling under the advisory lock; Pro, Ultra, and Admin are unlimited.
    if (!isPro) {
      const limitError = await assertFreeAppointmentCapacity(
        tx,
        userId,
        dates.length,
      );
      if (limitError) {
        return { error: limitError };
      }
    }

    const existingInRange = await tx.appointment.findMany({
      where: {
        userId,
        date: {
          gte: new Date(dates[0].getTime() - CONFLICT_WINDOW_MS),
          lte: new Date(dates[dates.length - 1].getTime() + CONFLICT_WINDOW_MS),
        },
      },
      select: {
        id: true,
        name: true,
        date: true,
        durationMinutes: true,
        confirmationStatus: true,
        paymentHoldExpiresAt: true,
      },
    });

    const activeExisting = existingInRange.filter((a) =>
      isActiveAppointmentSlotOccupant(a, now),
    );

    for (const occurrenceDate of dates) {
      const conflict = findOverlappingAppointment(
        occurrenceDate,
        effectiveDuration,
        activeExisting,
      );
      if (conflict) {
        return {
          error: `Não foi possível criar a série: em ${formatDateDDMMYY(occurrenceDate)} — ${formatAppointmentConflictMessage(conflict)}`,
        };
      }
    }

    const resolvedSeriesPatientId =
      validPatientId ??
      (await resolveOrCreatePatientIdInTx(tx, userId, {
        name: data.name,
        phone: data.phone,
        priceCents: data.priceCents,
      }));

    const series = await tx.appointmentSeries.create({
      data: {
        userId,
        patientId: resolvedSeriesPatientId,
        frequency,
        durationMinutes: effectiveDuration,
        occurrences: dates.length,
      },
    });

    const results = [];
    for (const occurrenceDate of dates) {
      const row = await tx.appointment.create({
        data: {
          name: data.name,
          date: occurrenceDate,
          durationMinutes: effectiveDuration,
          isPaid: data.isPaid,
          priceCents: data.priceCents,
          phone: data.phone,
          notes: data.notes,
          whatsappCallLink:
            data.whatsappCallLink ?? scheduleGuard.defaultWhatsappCallLink,
          userId,
          patientId: resolvedSeriesPatientId,
          seriesId: series.id,
        },
      });
      results.push(row);
    }
    return { createdRows: results };
  });
  } catch (error) {
    if (isScheduleConflictDatabaseError(error)) {
      return {
        success: false,
        message: `Não foi possível criar a série (nenhuma sessão foi salva): ${getFriendlyErrorMessage(error)}`,
      };
    }
    throw error;
  }

  if ("error" in seriesTx) {
    return {
      success: false,
      message: seriesTx.error ?? "Não foi possível criar a série.",
    };
  }

  const syncedRows = await Promise.all(
    seriesTx.createdRows.map(async (row) => {
      const synced = await pushAppointmentToGoogleCalendar(userId, row);
      return {
        ...row,
        googleEventId: synced.googleEventId,
        meetLink: synced.meetLink,
      };
    }),
  );

  const freqLabel =
    frequency === "MONTHLY"
      ? "mensais"
      : frequency === "BIWEEKLY"
        ? "quinzenais"
        : "semanais";
  return {
    success: true,
    message: `Série criada: ${syncedRows.length} sessões ${freqLabel} para ${data.name}!`,
    data: syncedRows.map(serializeAppointment),
  };
}

export async function updateAppointmentForUser(params: {
  userId: string;
  id: string;
  data: ValidatedAppointmentData;
  hasExplicitDuration: boolean;
  hasExplicitPatientId: boolean;
  hasExplicitWhatsappCallLink: boolean;
}): Promise<ActionResult<AppointmentDTO>> {
  const {
    userId,
    id,
    data,
    hasExplicitDuration,
    hasExplicitPatientId,
    hasExplicitWhatsappCallLink,
  } = params;

  const existing = await prisma.appointment.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    return { success: false, message: "Agendamento não encontrado." };
  }

  if (isActivePaymentHold(existing)) {
    return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
  }

  const effectiveDuration = hasExplicitDuration
    ? data.durationMinutes
    : existing.durationMinutes;
  const slotChanged =
    data.date.getTime() !== existing.date.getTime() ||
    effectiveDuration !== existing.durationMinutes;

  if (slotChanged) {
    const scheduleGuard = await loadUserScheduleGuard(userId);
    const availabilityError = checkScheduleAvailabilityForDate(
      data.date,
      effectiveDuration,
      scheduleGuard.config,
      scheduleGuard.blockedSlots,
    );
    if (availabilityError) {
      return {
        success: false,
        message: availabilityError,
      };
    }
  }

  let validPatientId = existing.patientId;
  if (hasExplicitPatientId) {
    if (data.patientId) {
      const patient = await prisma.patient.findFirst({
        where: { id: data.patientId, userId },
      });
      validPatientId = patient ? patient.id : null;
    } else {
      validPatientId = null;
    }
  }

  let updateTx;
  try {
    updateTx = await prisma.$transaction(async (tx) => {
    const resolvedPatientId =
      validPatientId ??
      (await resolveOrCreatePatientIdInTx(tx, userId, {
        name: data.name,
        phone: data.phone,
        priceCents: data.priceCents,
      }));

    if (slotChanged) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${userId}`}))`;
      const now = new Date();
      await releaseExpiredPaymentHoldsInTx(tx, userId, now, {
        excludeAppointmentId: existing.id,
      });
      const nearbyAppointments = await tx.appointment.findMany({
        where: {
          userId,
          date: {
            gte: new Date(data.date.getTime() - CONFLICT_WINDOW_MS),
            lte: new Date(data.date.getTime() + CONFLICT_WINDOW_MS),
          },
        },
        select: {
          id: true,
          name: true,
          date: true,
          durationMinutes: true,
          confirmationStatus: true,
          paymentHoldExpiresAt: true,
        },
      });
      const activeNearby = nearbyAppointments.filter((a) =>
        isActiveAppointmentSlotOccupant(a, now),
      );
      const conflict = findOverlappingAppointment(
        data.date,
        effectiveDuration,
        activeNearby,
        existing.id,
      );
      if (conflict) {
        return { error: formatAppointmentConflictMessage(conflict) };
      }
    }

    const updated = await tx.appointment.update({
      where: { id: existing.id },
      data: {
        name: data.name,
        date: data.date,
        durationMinutes: effectiveDuration,
        isPaid: data.isPaid,
        priceCents: data.priceCents,
        phone: data.phone,
        notes: data.notes,
        ...(hasExplicitWhatsappCallLink
          ? { whatsappCallLink: data.whatsappCallLink }
          : {}),
        patientId: resolvedPatientId,
      },
    });

    await syncAcquisitionLeadPaymentStatus(
      userId,
      updated.id,
      updated.isPaid,
      updated.priceCents,
      tx,
    );
    return { updated };
  });
  } catch (error) {
    if (isScheduleConflictDatabaseError(error)) {
      return { success: false, message: getFriendlyErrorMessage(error) };
    }
    throw error;
  }

  if ("error" in updateTx) {
    return {
      success: false,
      message: updateTx.error ?? "Não foi possível atualizar o agendamento.",
    };
  }

  const updated = updateTx.updated;
  const synced = await pushAppointmentToGoogleCalendar(userId, updated);

  return {
    success: true,
    message: `Agendamento atualizado para ${data.dateFormatted}.`,
    data: serializeAppointment({
      ...updated,
      googleEventId: synced.googleEventId,
      meetLink: synced.meetLink,
    }),
  };
}

export async function toggleAppointmentPaidForUser(
  userId: string,
  id: string,
  isPaid: boolean,
): Promise<ActionResult<AppointmentDTO>> {
  const existing = await prisma.appointment.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    return { success: false, message: "Agendamento não encontrado." };
  }

  if (isActivePaymentHold(existing)) {
    return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.appointment.update({
      where: { id: existing.id },
      data: { isPaid },
    });
    await syncAcquisitionLeadPaymentStatus(
      userId,
      row.id,
      row.isPaid,
      row.priceCents,
      tx,
    );
    return row;
  });

  return {
    success: true,
    message: isPaid
      ? `Pagamento de ${updated.name} agendado como recebido.`
      : `Pagamento de ${updated.name} agendado como pendente.`,
    data: serializeAppointment(updated),
  };
}

export async function deleteAppointmentForUser(
  userId: string,
  id: string,
  scope: "single" | "future",
): Promise<ActionResult<{ deletedIds: string[] }>> {
  const existing = await prisma.appointment.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    return { success: false, message: "Agendamento não encontrado." };
  }

  if (isActivePaymentHold(existing)) {
    return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
  }

  if (scope === "future" && existing.seriesId) {
    const targets = await prisma.appointment.findMany({
      where: {
        userId,
        seriesId: existing.seriesId,
        date: { gte: existing.date },
      },
      select: {
        id: true,
        googleEventId: true,
        confirmationStatus: true,
        isPaid: true,
        paymentHoldExpiresAt: true,
      },
    });
    if (targets.some((t) => isActivePaymentHold(t))) {
      return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
    }
    const deletedIds = targets.map((t) => t.id);

    await prisma.$transaction(async (tx) => {
      await handleAcquisitionLeadsOnAppointmentDelete(userId, deletedIds, tx);
      await tx.appointment.deleteMany({
        where: {
          userId,
          id: { in: deletedIds },
        },
      });
    });

    await Promise.all(
      targets
        .filter((t) => Boolean(t.googleEventId))
        .map((t) => deleteAppointmentFromGoogleCalendar(userId, t.googleEventId)),
    );

    return {
      success: true,
      message: `${deletedIds.length} sessões da série de ${existing.name} excluídas.`,
      data: { deletedIds },
    };
  }

  await prisma.$transaction(async (tx) => {
    await handleAcquisitionLeadsOnAppointmentDelete(userId, [existing.id], tx);
    await tx.appointment.delete({
      where: { id: existing.id },
    });
  });

  if (existing.googleEventId) {
    await deleteAppointmentFromGoogleCalendar(userId, existing.googleEventId);
  }

  return {
    success: true,
    message: `Agendamento de ${existing.name} excluído.`,
    data: { deletedIds: [existing.id] },
  };
}

export async function generateAppointmentMeetLinkForUser(params: {
  userId: string;
  isAdmin: boolean;
  id: string;
}): Promise<ActionResult<AppointmentDTO>> {
  const { userId, isAdmin, id } = params;

  const [existing, integration, subscription] = await Promise.all([
    prisma.appointment.findFirst({ where: { id, userId } }),
    prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
    prisma.subscription.findUnique({ where: { userId } }),
  ]);

  if (!existing) {
    return { success: false, message: "Agendamento não encontrado." };
  }

  if (!isAdmin && !isUltraSubscription(subscription)) {
    return {
      success: false,
      message: GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
    };
  }

  if (!integration || !integration.syncEnabled) {
    return {
      success: false,
      message:
        "Conecte o Google Calendar em Integrações para gerar salas do Google Meet automaticamente.",
    };
  }

  const synced = await pushAppointmentToGoogleCalendar(userId, existing);
  if (!synced.meetLink) {
    const refreshedIntegration =
      await prisma.googleCalendarIntegration.findUnique({
        where: { userId },
        select: { lastSyncError: true },
      });
    const syncWarning = googleSyncErrorText(
      refreshedIntegration?.lastSyncError,
    );
    return {
      success: false,
      message: syncWarning
        ? `Não foi possível gerar o link do Google Meet: ${syncWarning}`
        : "Não foi possível gerar o link do Google Meet agora. Verifique sua conexão em Integrações.",
    };
  }

  const updated = await prisma.appointment.findUnique({
    where: { id: existing.id },
  });

  return {
    success: true,
    message: "Sala do Google Meet gerada com sucesso!",
    data: serializeAppointment(
      updated ?? {
        ...existing,
        googleEventId: synced.googleEventId,
        meetLink: synced.meetLink,
      },
    ),
  };
}
