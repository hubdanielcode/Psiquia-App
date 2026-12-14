"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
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
  const check = await requireProfessionalActionContext();
  return check.ok ? check.userId : null;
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

/**
 * Reads the signed-in professional's patients with their appointment counters.
 *
 * @returns The owned patients sorted by name, or an empty list when there is no session.
 */
export async function getPatientsForCurrentUser(): Promise<PatientDTO[]> {
  const userId = await requireUserId();
  if (!userId) return [];

  const [rows, unpaidGrouped] = await Promise.all([
    prisma.patient.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      include: {
        _count: { select: { appointments: true } },
      },
    }),
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: { userId, isPaid: false, patientId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const unpaidMap = new Map<string, number>();
  for (const entry of unpaidGrouped) {
    if (entry.patientId) unpaidMap.set(entry.patientId, entry._count._all);
  }

  return rows.map((row) =>
    serializePatient(row, {
      appointmentCount: row._count.appointments,
      unpaidCount: unpaidMap.get(row.id) ?? 0,
    })
  );
}

/**
 * Reads the full chronological session history of an owned patient.
 *
 * @param patientId - The patient whose history is read.
 * @returns The history on success, or a PT-BR failure message.
 */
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
    logSafeError("getPatientHistoryAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível carregar o histórico do paciente."
      ),
    };
  }
}

/**
 * Creates a patient owned by the signed-in professional.
 *
 * @param input - The validated patient fields, including CPF and package values.
 * @returns The created patient on success, or a PT-BR failure message.
 */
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
        userId,
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email,
        cpf: parsed.data.cpf,
        defaultPriceCents: parsed.data.defaultPriceCents,
        packageCredits: parsed.data.packageCredits,
        packageTotal: parsed.data.packageTotal,
        notes: parsed.data.notes,
      },
    });

    revalidatePath("/pacientes");
    revalidatePath("/painel");
    return {
      success: true,
      message: `Paciente ${created.name} cadastrado com sucesso!`,
      data: serializePatient(created),
    };
  } catch (error) {
    logSafeError("createPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível cadastrar o paciente agora. Tente novamente."
      ),
    };
  }
}

/**
 * Updates an owned patient using an explicit field map, never the raw input object.
 *
 * @param id - The patient to update.
 * @param input - The validated patient fields.
 * @returns The updated patient on success, or a PT-BR failure message.
 */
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
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email,
        cpf: parsed.data.cpf,
        defaultPriceCents: parsed.data.defaultPriceCents,
        packageCredits: parsed.data.packageCredits,
        packageTotal: parsed.data.packageTotal,
        notes: parsed.data.notes,
      },
    });

    revalidatePath("/pacientes");
    revalidatePath("/painel");
    return {
      success: true,
      message: `Cadastro de ${updated.name} atualizado.`,
      data: serializePatient(updated, {
        appointmentCount: existing.appointments.length,
        unpaidCount: existing.appointments.filter((a) => !a.isPaid).length,
      }),
    };
  } catch (error) {
    logSafeError("updatePatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o paciente agora."
      ),
    };
  }
}

/**
 * Adds sessions to an owned patient's package and extends its total.
 *
 * @param id - The patient whose package is extended.
 * @param sessionsToAdd - The number of sessions to add.
 * @returns The updated patient on success, or a PT-BR failure message.
 */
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
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.patient.findFirst({
        where: { id, userId },
        select: { id: true, packageCredits: true, packageTotal: true },
      });

      if (!existing) return null;

      // Atomic credit increment avoids lost updates under concurrent session debits.
      const incremented = await tx.patient.update({
        where: { id: existing.id },
        data: {
          packageCredits: { increment: sessionsToAdd },
          packageTotal:
            existing.packageCredits === 0
              ? sessionsToAdd
              : { increment: sessionsToAdd },
        },
      });

      const [appointmentCount, unpaidCount] = await Promise.all([
        tx.appointment.count({ where: { userId, patientId: existing.id } }),
        tx.appointment.count({ where: { userId, patientId: existing.id, isPaid: false } }),
      ]);

      return { updated: incremented, appointmentCount, unpaidCount };
    });

    if (!result) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const { updated, appointmentCount, unpaidCount } = result;

    revalidatePath("/pacientes");
    revalidatePath("/painel");
    return {
      success: true,
      message: `Pacote de +${sessionsToAdd} ${sessionsToAdd === 1 ? "sessão" : "sessões"} adicionado para ${updated.name}!`,
      data: serializePatient(updated, {
        appointmentCount,
        unpaidCount,
      }),
    };
  } catch (error) {
    logSafeError("addPatientPackageAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível adicionar o pacote agora."
      ),
    };
  }
}

/**
 * Deletes an owned patient.
 *
 * @param id - The patient to delete.
 * @returns A PT-BR success or failure message.
 */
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

    revalidatePath("/pacientes");
    revalidatePath("/painel");
    return {
      success: true,
      message: `Cadastro de ${existing.name} removido. O histórico de agendamentos foi preservado.`,
    };
  } catch (error) {
    logSafeError("deletePatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o paciente agora."
      ),
    };
  }
}
