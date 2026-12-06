"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { appointmentInputSchema } from "@/lib/validations";
import {
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  isProSubscription,
} from "@/lib/billing";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

export interface AppointmentDTO {
  id: string;
  name: string;
  date: string; // ISO string representing exact UTC-3 instant
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

function serializeAppointment(row: {
  id: string;
  name: string;
  date: Date;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}): AppointmentDTO {
  return {
    id: row.id,
    name: row.name,
    date: row.date.toISOString(),
    isPaid: row.isPaid,
    priceCents: row.priceCents,
    phone: row.phone,
    notes: row.notes,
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
  isPaid?: boolean;
  priceCents?: number | null;
  phone?: string | null;
  notes?: string | null;
}): Promise<ActionResult<AppointmentDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = appointmentInputSchema.safeParse(input);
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

    const created = await prisma.appointment.create({
      data: {
        name: parsed.data.name,
        date: parsed.data.date,
        isPaid: parsed.data.isPaid,
        priceCents: parsed.data.priceCents,
        phone: parsed.data.phone,
        notes: parsed.data.notes,
        userId,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/billing");
    return {
      success: true,
      message: `Agendamento de ${created.name} salvo para ${parsed.data.dateFormatted}!`,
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

export async function updateAppointmentAction(
  id: string,
  input: {
    name: string;
    dateFormatted: string;
    hour: number;
    isPaid?: boolean;
    priceCents?: number | null;
    phone?: string | null;
    notes?: string | null;
  }
): Promise<ActionResult<AppointmentDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = appointmentInputSchema.safeParse(input);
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

    const updated = await prisma.appointment.update({
      where: { id: existing.id },
      data: {
        name: parsed.data.name,
        date: parsed.data.date,
        isPaid: parsed.data.isPaid,
        priceCents: parsed.data.priceCents,
        phone: parsed.data.phone,
        notes: parsed.data.notes,
      },
    });

    revalidatePath("/dashboard");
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

export async function deleteAppointmentAction(id: string): Promise<ActionResult> {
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

    await prisma.appointment.delete({
      where: { id: existing.id },
    });

    revalidatePath("/dashboard");
    revalidatePath("/billing");
    return {
      success: true,
      message: `Agendamento de ${existing.name} excluído.`,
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
