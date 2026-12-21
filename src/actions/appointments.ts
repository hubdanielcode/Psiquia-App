"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { flexibleAppointmentInputSchema } from "@/lib/validations";
import {
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  getRemainingFreeAppointments,
  isProSubscription,
  isUltraSubscription,
} from "@/lib/billing";
import {
  DEFAULT_SCHEDULE_CONFIG,
  checkScheduleAvailabilityForDate,
  findOverlappingAppointment,
  formatAppointmentConflictMessage,
  generateRecurrenceDates,
  type BlockedSlotDTO,
  type RecurrenceFrequency,
  type ScheduleConfigDTO,
} from "@/lib/clinic-utils";
import { addDaysUTC3, formatDateDDMMYY } from "@/lib/date-utils";
import { GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE } from "@/lib/google-calendar";
import { deleteAppointmentFromGoogleCalendar, pushAppointmentToGoogleCalendar } from "@/lib/google-calendar-sync";
import { googleSyncErrorText } from "@/lib/google-sync-errors";
import { normalizeConfirmationStatus, type ConfirmationStatus } from "@/lib/whatsapp-cloud";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { calculateLeadCommissionCents } from "@/lib/directory-utils";
import { normalizeBrazilWhatsAppPhone } from "@/lib/assistant-utils";
import { isActiveAppointmentSlotOccupant } from "@/lib/stripe-connect-utils";
import {
  ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE,
  isActivePaymentHold,
  releaseExpiredPaymentHoldsInTx,
} from "@/lib/payment-holds";
import type { ActionResult } from "@/actions/auth";

const CONFLICT_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface AppointmentDTO {
  id: string;
  name: string;
  date: string; // ISO string representing exact UTC-3 instant
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  confirmationStatus: ConfirmationStatus;
  reminderSentAt: string | null;
  googleEventId: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  patientId: string | null;
  seriesId: string | null;
  created_at: string;
  updated_at: string;
}

function serializeAppointment(row: {
  id: string;
  name: string;
  date: Date;
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  confirmationStatus?: string | null;
  reminderSentAt?: Date | null;
  googleEventId?: string | null;
  meetLink?: string | null;
  whatsappCallLink?: string | null;
  patientId: string | null;
  seriesId: string | null;
  created_at: Date;
  updated_at: Date;
}): AppointmentDTO {
  return {
    id: row.id,
    name: row.name,
    date: row.date.toISOString(),
    durationMinutes: row.durationMinutes,
    isPaid: row.isPaid,
    priceCents: row.priceCents,
    phone: row.phone,
    notes: row.notes,
    confirmationStatus: normalizeConfirmationStatus(row.confirmationStatus),
    reminderSentAt: row.reminderSentAt ? row.reminderSentAt.toISOString() : null,
    googleEventId: row.googleEventId ?? null,
    meetLink: row.meetLink ?? null,
    whatsappCallLink: row.whatsappCallLink ?? null,
    patientId: row.patientId,
    seriesId: row.seriesId,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function normalizeComparablePatientName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

async function resolveOrCreatePatientIdInTx(
  tx: Pick<typeof prisma, "patient">,
  userId: string,
  input: {
    name: string;
    phone: string | null;
    priceCents: number | null;
  },
): Promise<string | null> {
  const cleanName = input.name.trim().replace(/\s+/g, " ");
  if (!cleanName) return null;

  const normPhone = normalizeBrazilWhatsAppPhone(input.phone);
  const existingPatients = await tx.patient.findMany({
    where: { userId },
    select: { id: true, name: true, phone: true },
  });

  if (normPhone) {
    const byPhone = existingPatients.find((p) => normalizeBrazilWhatsAppPhone(p.phone) === normPhone);
    if (byPhone) return byPhone.id;
  }

  const normalizedName = normalizeComparablePatientName(cleanName);
  const byName = existingPatients.find((p) => normalizeComparablePatientName(p.name) === normalizedName);
  if (byName) return byName.id;

  const created = await tx.patient.create({
    data: {
      userId,
      name: cleanName,
      phone: input.phone,
      defaultPriceCents: input.priceCents,
      acquisitionSource: "MANUAL",
    },
    select: { id: true },
  });
  return created.id;
}

async function requireUserId(): Promise<string | null> {
  const check = await requireProfessionalActionContext();
  return check.ok ? check.userId : null;
}

/**
 * Enforces the Free plan appointment limit inside a transaction.
 *
 * @param tx - The transaction client holding the `schedule:<userId>` advisory lock.
 * @param userId - The professional creating the appointments.
 * @param incoming - How many appointments the operation is about to create.
 * @returns `null` when allowed, or the PT-BR limit message.
 */
async function assertFreeAppointmentCapacity(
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

async function syncAcquisitionLeadPaymentStatus(
  userId: string,
  appointmentId: string,
  isPaid: boolean,
  priceCents: number | null,
  db: Pick<typeof prisma, "acquisitionLead"> = prisma,
): Promise<void> {
  const lead = await db.acquisitionLead.findFirst({
    where: { userId, appointmentId },
  });
  if (!lead) return;

  if (isPaid && lead.status === "BOOKED") {
    const effectivePrice = typeof priceCents === "number" && priceCents > 0 ? priceCents : lead.sessionPriceCents;
    await db.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        status: "COMPLETED",
        sessionPriceCents: effectivePrice,
        commissionCents: calculateLeadCommissionCents(effectivePrice, lead.commissionPercent),
      },
    });
  } else if (!isPaid && lead.status === "COMPLETED") {
    await db.acquisitionLead.update({
      where: { id: lead.id },
      data: { status: "BOOKED" },
    });
  }
}

async function handleAcquisitionLeadsOnAppointmentDelete(
  userId: string,
  appointmentIds: string[],
  db: Pick<typeof prisma, "acquisitionLead"> = prisma,
): Promise<void> {
  if (appointmentIds.length === 0) return;

  // Only BOOKED (unpaid) leads transition to NO_SHOW_WAIVED for the audit trail.
  // COMPLETED, INVOICED, and PAID leads remain intact (appointmentId becomes null via onDelete: SetNull).
  await db.acquisitionLead.updateMany({
    where: {
      userId,
      appointmentId: { in: appointmentIds },
      status: "BOOKED",
    },
    data: {
      status: "NO_SHOW_WAIVED",
    },
  });
}

async function loadUserScheduleGuard(userId: string): Promise<{
  config: ScheduleConfigDTO;
  blockedSlots: BlockedSlotDTO[];
  defaultWhatsappCallLink: string | null;
}> {
  const [scheduleRow, blockRows] = await Promise.all([
    prisma.clinicScheduleConfig.findUnique({
      where: { userId },
      select: {
        workStartMinutes: true,
        workEndMinutes: true,
        slotDurationMinutes: true,
        workingDays: true,
        whatsappVideoCallsEnabled: true,
        defaultWhatsappCallLink: true,
      },
    }),
    prisma.blockedSlot.findMany({ where: { userId } }),
  ]);

  const config: ScheduleConfigDTO = scheduleRow
    ? {
        workStartMinutes: scheduleRow.workStartMinutes,
        workEndMinutes: scheduleRow.workEndMinutes,
        slotDurationMinutes: scheduleRow.slotDurationMinutes,
        workingDays: scheduleRow.workingDays.length > 0 ? scheduleRow.workingDays : DEFAULT_SCHEDULE_CONFIG.workingDays,
      }
    : DEFAULT_SCHEDULE_CONFIG;

  const blockedSlots: BlockedSlotDTO[] = blockRows.map((b) => ({
    id: b.id,
    title: b.title,
    dayOfWeek: b.dayOfWeek,
    dateIso: b.dateIso,
    startMinutes: b.startMinutes,
    endMinutes: b.endMinutes,
  }));

  const defaultWhatsappCallLink =
    scheduleRow?.whatsappVideoCallsEnabled && scheduleRow.defaultWhatsappCallLink ? scheduleRow.defaultWhatsappCallLink : null;

  return { config, blockedSlots, defaultWhatsappCallLink };
}

export interface DashboardAppointmentsWindowDTO {
  appointments: AppointmentDTO[];
  hasMoreHistorical: boolean;
  windowStartIso: string;
  windowEndIso: string;
}

/**
 * Bounded appointment fetch for `/painel` SSR: loads `[today - 90d, today + 180d]`
 * plus any unpaid balances (capped at 500 rows) so large accounts never perform
 * unbounded full-table loads into memory.
 *
 * @returns {@link DashboardAppointmentsWindowDTO} containing appointments, historical flag, and UTC window bounds.
 */
export async function getDashboardAppointmentsForCurrentUser(): Promise<DashboardAppointmentsWindowDTO> {
  const userId = await requireUserId();
  const now = new Date();
  const windowStart = addDaysUTC3(now, -90);
  const windowEnd = addDaysUTC3(now, 180);

  if (!userId) {
    return {
      appointments: [],
      hasMoreHistorical: false,
      windowStartIso: windowStart.toISOString(),
      windowEndIso: windowEnd.toISOString(),
    };
  }

  const [windowRows, olderCount] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        userId,
        OR: [{ date: { gte: windowStart, lte: windowEnd } }, { isPaid: false }],
      },
      orderBy: { date: "asc" },
      take: 500,
    }),
    prisma.appointment.count({
      where: {
        userId,
        isPaid: true,
        OR: [{ date: { lt: windowStart } }, { date: { gt: windowEnd } }],
      },
    }),
  ]);

  return {
    appointments: windowRows.map(serializeAppointment),
    hasMoreHistorical: olderCount > 0,
    windowStartIso: windowStart.toISOString(),
    windowEndIso: windowEnd.toISOString(),
  };
}

/**
 * On-demand paginated/range fetch when the clinician navigates outside the initial
 * dashboard date window or requests older historical appointments.
 *
 * @param input - Optional ISO date bounds (`startIso`, `endIso`) and row cap (`take`, clamped to `20..500`).
 * @returns {@link ActionResult} carrying the matching serialized {@link AppointmentDTO} list.
 */
export async function getAppointmentsInRangeAction(input?: {
  startIso?: string;
  endIso?: string;
  take?: number;
}): Promise<ActionResult<AppointmentDTO[]>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const startDate = input?.startIso ? new Date(input.startIso) : undefined;
  const endDate = input?.endIso ? new Date(input.endIso) : undefined;
  const safeTake = Math.min(500, Math.max(20, input?.take ?? 300));

  const rows = await prisma.appointment.findMany({
    where: {
      userId,
      ...(startDate || endDate
        ? {
            date: {
              ...(startDate && !Number.isNaN(startDate.getTime()) ? { gte: startDate } : {}),
              ...(endDate && !Number.isNaN(endDate.getTime()) ? { lte: endDate } : {}),
            },
          }
        : {}),
    },
    orderBy: { date: "asc" },
    take: safeTake,
  });

  return {
    success: true,
    message: "Agendamentos carregados.",
    data: rows.map(serializeAppointment),
  };
}

/**
 * Reads the signed-in professional's appointments for the interface.
 *
 * @returns The owned appointments, newest first.
 */
export async function getAppointmentsForCurrentUser(): Promise<AppointmentDTO[]> {
  const { appointments } = await getDashboardAppointmentsForCurrentUser();
  return appointments;
}

/**
 * Creates one appointment, enforcing ownership, the Free limit, working hours, conflicts, and packages.
 *
 * @param input - The appointment fields validated by the flexible appointment schema.
 * @returns The created appointment on success, or a PT-BR failure message.
 */
export async function createAppointmentAction(input: {
  name: string;
  dateFormatted: string;
  hour: number;
  minute?: number;
  durationMinutes?: number;
  isPaid?: boolean;
  priceCents?: number | null;
  phone?: string | null;
  notes?: string | null;
  patientId?: string | null;
  whatsappCallLink?: string | null;
  usePackageCredit?: boolean;
}): Promise<ActionResult<AppointmentDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  const parsed = flexibleAppointmentInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os dados do agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const [subscription, scheduleGuard] = await Promise.all([
      prisma.subscription.findUnique({ where: { userId } }),
      loadUserScheduleGuard(userId),
    ]);

    const isPro = profCheck.isAdmin || isProSubscription(subscription);
    const effectiveDuration =
      input.durationMinutes !== undefined
        ? parsed.data.durationMinutes
        : scheduleGuard.config.slotDurationMinutes;
    const availabilityError = checkScheduleAvailabilityForDate(parsed.data.date, effectiveDuration, scheduleGuard.config, scheduleGuard.blockedSlots);
    if (availabilityError) {
      return {
        success: false,
        message: availabilityError,
      };
    }

    const txResult = await prisma.$transaction(async (tx) => {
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
            gte: new Date(parsed.data.date.getTime() - CONFLICT_WINDOW_MS),
            lte: new Date(parsed.data.date.getTime() + CONFLICT_WINDOW_MS),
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

      const activeNearby = nearbyAppointments.filter((a) => isActiveAppointmentSlotOccupant(a, now));
      const conflict = findOverlappingAppointment(parsed.data.date, effectiveDuration, activeNearby);
      if (conflict) {
        return { error: formatAppointmentConflictMessage(conflict) };
      }

      let validPatientId: string | null = null;
      let debitedPackage = false;

      if (parsed.data.patientId) {
        const patient = await tx.patient.findFirst({
          where: { id: parsed.data.patientId, userId },
          select: { id: true },
        });
        if (patient) {
          validPatientId = patient.id;
          if (parsed.data.usePackageCredit) {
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
          name: parsed.data.name,
          phone: parsed.data.phone,
          priceCents: parsed.data.priceCents,
        });
      }

      const created = await tx.appointment.create({
        data: {
          name: parsed.data.name,
          date: parsed.data.date,
          durationMinutes: effectiveDuration,
          isPaid: debitedPackage ? true : parsed.data.isPaid,
          priceCents: parsed.data.priceCents,
          phone: parsed.data.phone,
          notes: parsed.data.notes,
          whatsappCallLink: parsed.data.whatsappCallLink ?? scheduleGuard.defaultWhatsappCallLink,
          userId,
          patientId: validPatientId,
        },
      });

      return { created, debitedPackage };
    });

    if ("error" in txResult) {
      return { success: false, message: txResult.error ?? "Não foi possível salvar o agendamento." };
    }

    const { created, debitedPackage: shouldDebitPackage } = txResult;

    const synced = await pushAppointmentToGoogleCalendar(userId, created);

    revalidatePath("/painel");
    revalidatePath("/planos");
    revalidatePath("/pacientes");
    return {
      success: true,
      message: shouldDebitPackage
        ? `Agendamento de ${created.name} salvo (1 crédito do pacote utilizado)!`
        : `Agendamento de ${created.name} salvo para ${parsed.data.dateFormatted}!`,
      data: serializeAppointment({
        ...created,
        googleEventId: synced.googleEventId,
        meetLink: synced.meetLink,
      }),
    };
  } catch (error) {
    logSafeError("createAppointmentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar o agendamento agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Creates a Pro recurring series, validating every occurrence for working hours and conflicts.
 *
 * @param input - The series fields, including frequency and occurrence count.
 * @returns The created appointments on success, or a PT-BR failure message.
 */
export async function createAppointmentSeriesAction(input: {
  name: string;
  dateFormatted: string;
  hour: number;
  minute?: number;
  durationMinutes?: number;
  isPaid?: boolean;
  priceCents?: number | null;
  phone?: string | null;
  notes?: string | null;
  patientId?: string | null;
  whatsappCallLink?: string | null;
  recurrence: {
    frequency: RecurrenceFrequency;
    occurrences: number;
  };
}): Promise<ActionResult<AppointmentDTO[]>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = flexibleAppointmentInputSchema.safeParse(input);
  if (!parsed.success || !parsed.data.recurrence) {
    return {
      success: false,
      message: "Revise os dados da série recorrente.",
      fieldErrors: parsed.success ? undefined : parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const [subscription, scheduleGuard] = await Promise.all([prisma.subscription.findUnique({ where: { userId } }), loadUserScheduleGuard(userId)]);
    const access = await requireProfessionalActionContext();
    const isPro = access.ok && (access.isAdmin || isProSubscription(subscription));
    if (!access.ok || !isPro) {
      return {
        success: false,
        message: "Séries recorrentes (semanais e quinzenais) são exclusivas do Psiquia Pro.",
      };
    }

    let validPatientId: string | null = null;
    if (parsed.data.patientId) {
      const patient = await prisma.patient.findFirst({
        where: { id: parsed.data.patientId, userId },
      });
      if (patient) validPatientId = patient.id;
    }

    const effectiveDuration =
      input.durationMinutes !== undefined
        ? parsed.data.durationMinutes
        : scheduleGuard.config.slotDurationMinutes;
    const { frequency, occurrences } = parsed.data.recurrence;
    const dates = generateRecurrenceDates(parsed.data.date, frequency, occurrences);

    for (const occurrenceDate of dates) {
      const availabilityError = checkScheduleAvailabilityForDate(occurrenceDate, effectiveDuration, scheduleGuard.config, scheduleGuard.blockedSlots);
      if (availabilityError) {
        return {
          success: false,
          message: `Não foi possível criar a série: em ${formatDateDDMMYY(occurrenceDate)} — ${availabilityError}`,
        };
      }
    }

    const seriesTx = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${userId}`}))`;

      const now = new Date();
      await releaseExpiredPaymentHoldsInTx(tx, userId, now);

      // Defense-in-depth: if a Free account ever reaches this transaction, enforce the
      // 25-appointment ceiling under the advisory lock; Pro, Ultra, and Admin are unlimited.
      if (!isPro) {
        const limitError = await assertFreeAppointmentCapacity(tx, userId, dates.length);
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

      const activeExisting = existingInRange.filter((a) => isActiveAppointmentSlotOccupant(a, now));

      for (const occurrenceDate of dates) {
        const conflict = findOverlappingAppointment(occurrenceDate, effectiveDuration, activeExisting);
        if (conflict) {
          return {
            error: `Não foi possível criar a série: em ${formatDateDDMMYY(occurrenceDate)} — ${formatAppointmentConflictMessage(conflict)}`,
          };
        }
      }

      const resolvedSeriesPatientId =
        validPatientId ??
        (await resolveOrCreatePatientIdInTx(tx, userId, {
          name: parsed.data.name,
          phone: parsed.data.phone,
          priceCents: parsed.data.priceCents,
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
            name: parsed.data.name,
            date: occurrenceDate,
            durationMinutes: effectiveDuration,
            isPaid: parsed.data.isPaid,
            priceCents: parsed.data.priceCents,
            phone: parsed.data.phone,
            notes: parsed.data.notes,
            whatsappCallLink: parsed.data.whatsappCallLink ?? scheduleGuard.defaultWhatsappCallLink,
            userId,
            patientId: resolvedSeriesPatientId,
            seriesId: series.id,
          },
        });
        results.push(row);
      }
      return { createdRows: results };
    });

    if ("error" in seriesTx) {
      return { success: false, message: seriesTx.error ?? "Não foi possível criar a série." };
    }

    const createdRows = seriesTx.createdRows;

    const syncedRows = await Promise.all(
      createdRows.map(async (row) => {
        const synced = await pushAppointmentToGoogleCalendar(userId, row);
        return {
          ...row,
          googleEventId: synced.googleEventId,
          meetLink: synced.meetLink,
        };
      }),
    );

    revalidatePath("/painel");
    revalidatePath("/planos");
    revalidatePath("/pacientes");

    const freqLabel = frequency === "MONTHLY" ? "mensais" : frequency === "BIWEEKLY" ? "quinzenais" : "semanais";
    return {
      success: true,
      message: `Série criada: ${syncedRows.length} sessões ${freqLabel} para ${parsed.data.name}!`,
      data: syncedRows.map(serializeAppointment),
    };
  } catch (error) {
    logSafeError("createAppointmentSeriesAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível criar a série recorrente agora."),
    };
  }
}

/**
 * Updates an owned appointment, re-checking working hours and conflicts when the slot moves.
 *
 * @param id - The appointment to update.
 * @param input - The updated appointment fields.
 * @returns The updated appointment on success, or a PT-BR failure message.
 */
export async function updateAppointmentAction(
  id: string,
  input: {
    name: string;
    dateFormatted: string;
    hour: number;
    minute?: number;
    durationMinutes?: number;
    isPaid?: boolean;
    priceCents?: number | null;
    phone?: string | null;
    notes?: string | null;
    patientId?: string | null;
    whatsappCallLink?: string | null;
  },
): Promise<ActionResult<AppointmentDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = flexibleAppointmentInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os dados do agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const existing = await prisma.appointment.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return { success: false, message: "Agendamento não encontrado." };
    }

    if (isActivePaymentHold(existing)) {
      return { success: false, message: ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE };
    }

    const effectiveDuration =
      input.durationMinutes !== undefined ? parsed.data.durationMinutes : existing.durationMinutes;
    const slotChanged = parsed.data.date.getTime() !== existing.date.getTime() || effectiveDuration !== existing.durationMinutes;

    if (slotChanged) {
      const scheduleGuard = await loadUserScheduleGuard(userId);
      const availabilityError = checkScheduleAvailabilityForDate(
        parsed.data.date,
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
    if (input.patientId !== undefined) {
      if (parsed.data.patientId) {
        const patient = await prisma.patient.findFirst({
          where: { id: parsed.data.patientId, userId },
        });
        validPatientId = patient ? patient.id : null;
      } else {
        validPatientId = null;
      }
    }

    const updateTx = await prisma.$transaction(async (tx) => {
      const resolvedPatientId =
        validPatientId ??
        (await resolveOrCreatePatientIdInTx(tx, userId, {
          name: parsed.data.name,
          phone: parsed.data.phone,
          priceCents: parsed.data.priceCents,
        }));

      if (slotChanged) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`schedule:${userId}`}))`;
        const now = new Date();
        await releaseExpiredPaymentHoldsInTx(tx, userId, now, { excludeAppointmentId: existing.id });
        const nearbyAppointments = await tx.appointment.findMany({
          where: {
            userId,
            date: {
              gte: new Date(parsed.data.date.getTime() - CONFLICT_WINDOW_MS),
              lte: new Date(parsed.data.date.getTime() + CONFLICT_WINDOW_MS),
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
        const activeNearby = nearbyAppointments.filter((a) => isActiveAppointmentSlotOccupant(a, now));
        const conflict = findOverlappingAppointment(parsed.data.date, effectiveDuration, activeNearby, existing.id);
        if (conflict) {
          return { error: formatAppointmentConflictMessage(conflict) };
        }
      }

      const updated = await tx.appointment.update({
        where: { id: existing.id },
        data: {
          name: parsed.data.name,
          date: parsed.data.date,
          durationMinutes: effectiveDuration,
          isPaid: parsed.data.isPaid,
          priceCents: parsed.data.priceCents,
          phone: parsed.data.phone,
          notes: parsed.data.notes,
          ...(input.whatsappCallLink !== undefined ? { whatsappCallLink: parsed.data.whatsappCallLink } : {}),
          patientId: resolvedPatientId,
        },
      });

      await syncAcquisitionLeadPaymentStatus(userId, updated.id, updated.isPaid, updated.priceCents, tx);
      return { updated };
    });

    if ("error" in updateTx) {
      return { success: false, message: updateTx.error ?? "Não foi possível atualizar o agendamento." };
    }

    const updated = updateTx.updated;

    const synced = await pushAppointmentToGoogleCalendar(userId, updated);

    revalidatePath("/painel");
    revalidatePath("/pacientes");
    revalidatePath("/divulgacao");
    return {
      success: true,
      message: `Agendamento atualizado para ${parsed.data.dateFormatted}.`,
      data: serializeAppointment({
        ...updated,
        googleEventId: synced.googleEventId,
        meetLink: synced.meetLink,
      }),
    };
  } catch (error) {
    logSafeError("updateAppointmentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o agendamento agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Marks an owned appointment as paid or unpaid and keeps the referral lead in sync.
 *
 * @param id - The appointment to update.
 * @param isPaid - The new payment state.
 * @returns The updated appointment on success, or a PT-BR failure message.
 */
export async function toggleAppointmentPaidAction(id: string, isPaid: boolean): Promise<ActionResult<AppointmentDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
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
      await syncAcquisitionLeadPaymentStatus(userId, row.id, row.isPaid, row.priceCents, tx);
      return row;
    });

    revalidatePath("/painel");
    revalidatePath("/pacientes");
    revalidatePath("/divulgacao");
    return {
      success: true,
      message: isPaid ? `Pagamento de ${updated.name} agendado como recebido.` : `Pagamento de ${updated.name} agendado como pendente.`,
      data: serializeAppointment(updated),
    };
  } catch (error) {
    logSafeError("toggleAppointmentPaidAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o pagamento agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Deletes an owned appointment, or every future occurrence of its series, and its Google events.
 *
 * @param id - The appointment to delete.
 * @param scope - `single` for one occurrence, `future` for the rest of the series.
 * @returns The deleted IDs on success, or a PT-BR failure message.
 */
export async function deleteAppointmentAction(id: string, scope: "single" | "future" = "single"): Promise<ActionResult<{ deletedIds: string[] }>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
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

      await Promise.all(targets.filter((t) => Boolean(t.googleEventId)).map((t) => deleteAppointmentFromGoogleCalendar(userId, t.googleEventId)));

      revalidatePath("/painel");
      revalidatePath("/planos");
      revalidatePath("/pacientes");
      revalidatePath("/divulgacao");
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

    revalidatePath("/painel");
    revalidatePath("/planos");
    revalidatePath("/pacientes");
    revalidatePath("/divulgacao");
    return {
      success: true,
      message: `Agendamento de ${existing.name} excluído.`,
      data: { deletedIds: [existing.id] },
    };
  } catch (error) {
    logSafeError("deleteAppointmentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível excluir o agendamento agora. Tente novamente em instantes."),
    };
  }
}

/**
 * Generates (or refreshes) a Google Meet telehealth room for an existing appointment
 * via the clinician's connected Google Calendar integration.
 *
 * @param id - UUID of the appointment owned by the authenticated professional.
 * @returns {@link ActionResult} containing the updated {@link AppointmentDTO} with its `meetLink`, or a PT-BR error message.
 */
export async function generateAppointmentMeetLinkAction(id: string): Promise<ActionResult<AppointmentDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  try {
    const [existing, integration, subscription] = await Promise.all([
      prisma.appointment.findFirst({ where: { id, userId } }),
      prisma.googleCalendarIntegration.findUnique({ where: { userId } }),
      prisma.subscription.findUnique({ where: { userId } }),
    ]);

    if (!existing) {
      return { success: false, message: "Agendamento não encontrado." };
    }

    if (!profCheck.isAdmin && !isUltraSubscription(subscription)) {
      return {
        success: false,
        message: GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE,
      };
    }

    if (!integration || !integration.syncEnabled) {
      return {
        success: false,
        message: "Conecte o Google Calendar em Integrações para gerar salas do Google Meet automaticamente.",
      };
    }

    const synced = await pushAppointmentToGoogleCalendar(userId, existing);
    if (!synced.meetLink) {
      const refreshedIntegration = await prisma.googleCalendarIntegration.findUnique({
        where: { userId },
        select: { lastSyncError: true },
      });
      const syncWarning = googleSyncErrorText(refreshedIntegration?.lastSyncError);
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

    revalidatePath("/painel");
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
  } catch (error) {
    logSafeError("generateAppointmentMeetLinkAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível gerar o link do Google Meet agora."),
    };
  }
}
