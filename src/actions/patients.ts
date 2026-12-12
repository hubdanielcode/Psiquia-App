"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { patientInputSchema } from "@/lib/validations";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { normalizeConfirmationStatus } from "@/lib/whatsapp-cloud";
import type { ActionResult } from "@/actions/auth";
import type { AppointmentDTO } from "@/actions/appointments";

export interface PatientDTO {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  cpf: string | null;
  defaultPriceCents: number | null;
  packageCredits: number;
  packageTotal: number;
  notes: string | null;
  appointmentCount: number;
  unpaidCount: number;
  created_at: string;
  updated_at: string;
}

export interface PatientHistoryDTO {
  patient: PatientDTO;
  appointments: AppointmentDTO[];
}

async function requireUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

function serializePatient(
  row: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    cpf: string | null;
    defaultPriceCents: number | null;
    packageCredits: number;
    packageTotal: number;
    notes: string | null;
    created_at: Date;
    updated_at: Date;
  },
  stats?: { appointmentCount: number; unpaidCount: number }
): PatientDTO {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    cpf: row.cpf,
    defaultPriceCents: row.defaultPriceCents,
    packageCredits: row.packageCredits,
    packageTotal: row.packageTotal,
    notes: row.notes,
    appointmentCount: stats?.appointmentCount ?? 0,
    unpaidCount: stats?.unpaidCount ?? 0,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export async function getPatientsForCurrentUser(): Promise<PatientDTO[]> {
  const userId = await requireUserId();
  if (!userId) return [];

  const rows = await prisma.patient.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    include: {
      appointments: {
        select: { isPaid: true },
      },
    },
  });

  return rows.map((row) =>
    serializePatient(row, {
      appointmentCount: row.appointments.length,
      unpaidCount: row.appointments.filter((a) => !a.isPaid).length,
    })
  );
}

export async function getPatientHistoryAction(
  patientId: string
): Promise<ActionResult<PatientHistoryDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, userId },
      include: {
        appointments: {
          orderBy: { date: "desc" },
        },
      },
    });

    if (!patient) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const appointments: AppointmentDTO[] = patient.appointments.map((a) => ({
      id: a.id,
      name: a.name,
      date: a.date.toISOString(),
      durationMinutes: a.durationMinutes,
      isPaid: a.isPaid,
      priceCents: a.priceCents,
      phone: a.phone,
      notes: a.notes,
      confirmationStatus: normalizeConfirmationStatus(a.confirmationStatus),
      reminderSentAt: a.reminderSentAt ? a.reminderSentAt.toISOString() : null,
      googleEventId: a.googleEventId ?? null,
      meetLink: a.meetLink ?? null,
      whatsappCallLink: a.whatsappCallLink ?? null,
      patientId: a.patientId,
      seriesId: a.seriesId,
      created_at: a.created_at.toISOString(),
      updated_at: a.updated_at.toISOString(),
    }));

    return {
      success: true,
      message: "Histórico carregado.",
      data: {
        patient: serializePatient(patient, {
          appointmentCount: appointments.length,
          unpaidCount: appointments.filter((a) => !a.isPaid).length,
        }),
        appointments,
      },
    };
  } catch (error) {
    console.error("getPatientHistoryAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível carregar o histórico do paciente."
      ),
    };
  }
}

export async function createPatientAction(input: {
  name: string;
  phone?: string | null;
  email?: string | null;
  cpf?: string | null;
  defaultPriceCents?: number | null;
  packageCredits?: number;
  packageTotal?: number;
  notes?: string | null;
}): Promise<ActionResult<PatientDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = patientInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os dados do paciente.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const created = await prisma.patient.create({
      data: {
        ...parsed.data,
        userId,
      },
    });

    revalidatePath("/patients");
    revalidatePath("/dashboard");
    return {
      success: true,
      message: `Paciente ${created.name} cadastrado com sucesso!`,
      data: serializePatient(created),
    };
  } catch (error) {
    console.error("createPatientAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível cadastrar o paciente agora. Tente novamente."
      ),
    };
  }
}

export async function updatePatientAction(
  id: string,
  input: {
    name: string;
    phone?: string | null;
    email?: string | null;
    cpf?: string | null;
    defaultPriceCents?: number | null;
    packageCredits?: number;
    packageTotal?: number;
    notes?: string | null;
  }
): Promise<ActionResult<PatientDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = patientInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os dados do paciente.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const existing = await prisma.patient.findFirst({
      where: { id, userId },
      include: { appointments: { select: { isPaid: true } } },
    });

    if (!existing) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const updated = await prisma.patient.update({
      where: { id: existing.id },
      data: parsed.data,
    });

    revalidatePath("/patients");
    revalidatePath("/dashboard");
    return {
      success: true,
      message: `Cadastro de ${updated.name} atualizado.`,
      data: serializePatient(updated, {
        appointmentCount: existing.appointments.length,
        unpaidCount: existing.appointments.filter((a) => !a.isPaid).length,
      }),
    };
  } catch (error) {
    console.error("updatePatientAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o paciente agora."
      ),
    };
  }
}

export async function addPatientPackageAction(
  id: string,
  sessionsToAdd: number
): Promise<ActionResult<PatientDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  if (!Number.isInteger(sessionsToAdd) || sessionsToAdd < 1 || sessionsToAdd > 50) {
    return {
      success: false,
      message: "Informe entre 1 e 50 sessões para adicionar ao pacote.",
    };
  }

  try {
    const existing = await prisma.patient.findFirst({
      where: { id, userId },
      include: { appointments: { select: { isPaid: true } } },
    });

    if (!existing) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const nextCredits = existing.packageCredits + sessionsToAdd;
    const nextTotal =
      existing.packageCredits === 0
        ? sessionsToAdd
        : Math.max(existing.packageTotal + sessionsToAdd, nextCredits);

    const updated = await prisma.patient.update({
      where: { id: existing.id },
      data: {
        packageCredits: nextCredits,
        packageTotal: nextTotal,
      },
    });

    revalidatePath("/patients");
    revalidatePath("/dashboard");
    return {
      success: true,
      message: `Pacote de +${sessionsToAdd} ${sessionsToAdd === 1 ? "sessão" : "sessões"} adicionado para ${updated.name}!`,
      data: serializePatient(updated, {
        appointmentCount: existing.appointments.length,
        unpaidCount: existing.appointments.filter((a) => !a.isPaid).length,
      }),
    };
  } catch (error) {
    console.error("addPatientPackageAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível adicionar o pacote agora."
      ),
    };
  }
}

export async function deletePatientAction(id: string): Promise<ActionResult> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const existing = await prisma.patient.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      return { success: false, message: "Paciente não encontrado." };
    }

    await prisma.patient.delete({
      where: { id: existing.id },
    });

    revalidatePath("/patients");
    revalidatePath("/dashboard");
    return {
      success: true,
      message: `Cadastro de ${existing.name} removido. O histórico de agendamentos foi preservado.`,
    };
  } catch (error) {
    console.error("deletePatientAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o paciente agora."
      ),
    };
  }
}
