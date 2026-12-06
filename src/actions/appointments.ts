"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { flexibleAppointmentInputSchema } from "@/lib/validations";
import {
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  isProSubscription,
} from "@/lib/billing";
import {
  generateRecurrenceDates,
  type RecurrenceFrequency,
} from "@/lib/clinic-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

export interface AppointmentDTO {
  id: string;
  name: string;
  date: string; // ISO string representing exact UTC-3 instant
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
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
    patientId: row.patientId,
    seriesId: row.seriesId,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

async function requireUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

export async function getAppointmentsForCurrentUser(): Promise<AppointmentDTO[]> {
  const userId = await requireUserId();
  if (!userId) return [];

  const rows = await prisma.appointment.findMany({
    where: { userId },
    orderBy: { date: "asc" },
  });

  return rows.map(serializeAppointment);
}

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
  usePackageCredit?: boolean;
}): Promise<ActionResult<AppointmentDTO>> {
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
    const [subscription, currentCount] = await Promise.all([
      prisma.subscription.findUnique({ where: { userId } }),
      prisma.appointment.count({ where: { userId } }),
    ]);

    const isPro = isProSubscription(subscription);
    if (!canCreateAppointment(isPro, currentCount)) {
      return {
        success: false,
        message: `Você atingiu o limite de ${FREE_APPOINTMENT_LIMIT} agendamentos do plano Gratuito. Faça upgrade para o Marcaí Pro para criar agendamentos ilimitados.`,
      };
    }

    let validPatientId: string | null = null;
    let shouldDebitPackage = false;

    if (parsed.data.patientId) {
      const patient = await prisma.patient.findFirst({
        where: { id: parsed.data.patientId, userId },
      });
      if (patient) {
        validPatientId = patient.id;
        if (parsed.data.usePackageCredit && patient.packageCredits > 0) {
          shouldDebitPackage = true;
        }
      }
    }

    const created = await prisma.$transaction(async (tx) => {
      if (shouldDebitPackage && validPatientId) {
        await tx.patient.update({
          where: { id: validPatientId },
          data: { packageCredits: { decrement: 1 } },
        });
      }

      return tx.appointment.create({
        data: {
          name: parsed.data.name,
          date: parsed.data.date,
          durationMinutes: parsed.data.durationMinutes,
          isPaid: shouldDebitPackage ? true : parsed.data.isPaid,
          priceCents: parsed.data.priceCents,
          phone: parsed.data.phone,
          notes: parsed.data.notes,
          userId,
          patientId: validPatientId,
        },
      });
    });

    revalidatePath("/dashboard");
    revalidatePath("/billing");
    revalidatePath("/patients");
    return {
      success: true,
      message: shouldDebitPackage
        ? `Agendamento de ${created.name} salvo (1 crédito do pacote utilizado)!`
        : `Agendamento de ${created.name} salvo para ${parsed.data.dateFormatted}!`,
      data: serializeAppointment(created),
    };
  } catch (error) {
    console.error("createAppointmentAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar o agendamento agora. Tente novamente em instantes."
      ),
    };
  }
}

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
    const subscription = await prisma.subscription.findUnique({ where: { userId } });
    if (!isProSubscription(subscription)) {
      return {
        success: false,
        message:
          "Séries recorrentes (semanais e quinzenais) são exclusivas do Marcaí Pro.",
      };
    }

    let validPatientId: string | null = null;
    if (parsed.data.patientId) {
      const patient = await prisma.patient.findFirst({
        where: { id: parsed.data.patientId, userId },
      });
      if (patient) validPatientId = patient.id;
    }

    const { frequency, occurrences } = parsed.data.recurrence;
    const dates = generateRecurrenceDates(parsed.data.date, frequency, occurrences);

    const createdRows = await prisma.$transaction(async (tx) => {
      const series = await tx.appointmentSeries.create({
        data: {
          userId,
          patientId: validPatientId,
          frequency,
          durationMinutes: parsed.data.durationMinutes,
          occurrences: dates.length,
        },
      });

      const results = [];
      for (const occurrenceDate of dates) {
        const row = await tx.appointment.create({
          data: {
            name: parsed.data.name,
            date: occurrenceDate,
            durationMinutes: parsed.data.durationMinutes,
            isPaid: parsed.data.isPaid,
            priceCents: parsed.data.priceCents,
            phone: parsed.data.phone,
            notes: parsed.data.notes,
            userId,
            patientId: validPatientId,
            seriesId: series.id,
          },
        });
        results.push(row);
      }
      return results;
    });

    revalidatePath("/dashboard");
    revalidatePath("/billing");
    revalidatePath("/patients");

    const freqLabel = frequency === "BIWEEKLY" ? "quinzenais" : "semanais";
    return {
      success: true,
      message: `Série criada: ${createdRows.length} sessões ${freqLabel} para ${parsed.data.name}!`,
      data: createdRows.map(serializeAppointment),
    };
  } catch (error) {
    console.error("createAppointmentSeriesAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar a série recorrente agora."
      ),
    };
  }
}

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
  }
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

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        name: parsed.data.name,
        date: parsed.data.date,
        durationMinutes: parsed.data.durationMinutes,
        isPaid: parsed.data.isPaid,
        priceCents: parsed.data.priceCents,
        phone: parsed.data.phone,
        notes: parsed.data.notes,
        patientId: validPatientId,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/patients");
    return {
      success: true,
      message: `Agendamento atualizado para ${parsed.data.dateFormatted}.`,
      data: serializeAppointment(updated),
    };
  } catch (error) {
    console.error("updateAppointmentAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o agendamento agora. Tente novamente em instantes."
      ),
    };
  }
}

export async function toggleAppointmentPaidAction(
  id: string,
  isPaid: boolean
): Promise<ActionResult<AppointmentDTO>> {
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

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: { isPaid },
    });

    revalidatePath("/dashboard");
    revalidatePath("/patients");
    return {
      success: true,
      message: isPaid
        ? `Pagamento de ${updated.name} marcado como recebido.`
        : `Pagamento de ${updated.name} marcado como pendente.`,
      data: serializeAppointment(updated),
    };
  } catch (error) {
    console.error("toggleAppointmentPaidAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o pagamento agora. Tente novamente em instantes."
      ),
    };
  }
}

export async function deleteAppointmentAction(
  id: string,
  scope: "single" | "future" = "single"
): Promise<ActionResult<{ deletedIds: string[] }>> {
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

    if (scope === "future" && existing.seriesId) {
      const targets = await prisma.appointment.findMany({
        where: {
          userId,
          seriesId: existing.seriesId,
          date: { gte: existing.date },
        },
        select: { id: true },
      });
      const deletedIds = targets.map((t) => t.id);

      await prisma.appointment.deleteMany({
        where: {
          userId,
          id: { in: deletedIds },
        },
      });

      revalidatePath("/dashboard");
      revalidatePath("/billing");
      revalidatePath("/patients");
      return {
        success: true,
        message: `${deletedIds.length} sessões da série de ${existing.name} excluídas.`,
        data: { deletedIds },
      };
    }

    await prisma.appointment.delete({
      where: { id: existing.id },
    });

    revalidatePath("/dashboard");
    revalidatePath("/billing");
    revalidatePath("/patients");
    return {
      success: true,
      message: `Agendamento de ${existing.name} excluído.`,
      data: { deletedIds: [existing.id] },
    };
  } catch (error) {
    console.error("deleteAppointmentAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível excluir o agendamento agora. Tente novamente em instantes."
      ),
    };
  }
}
