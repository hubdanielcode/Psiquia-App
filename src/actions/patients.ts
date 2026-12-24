"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import { patientInputSchema } from "@/modules/patients/presentation/schemas/patient.schema";
import type {
  PatientDTO,
  PatientHistoryDTO,
} from "@/modules/patients/domain/patient-mappers";
import {
  addPatientPackageForUser,
  convertAppointmentToPatientForUser,
  createPatientForUser,
  deletePatientForUser,
  getPatientHistoryForUser,
  listPatientsForUser,
  updatePatientForUser,
} from "@/modules/patients/application/patients.application";

export type { PatientDTO, PatientHistoryDTO };

async function requireUserId(): Promise<string | null> {
  const check = await requireProfessionalActionContext();
  return check.ok ? check.userId : null;
}

/**
 * Reads the signed-in professional's patients with their appointment counters.
 *
 * @returns The owned patients sorted by name, or an empty list when there is no session.
 */
export async function getPatientsForCurrentUser(): Promise<PatientDTO[]> {
  const userId = await requireUserId();
  if (!userId) return [];
  return listPatientsForUser(userId);
}

/**
 * Reads the full chronological session history of an owned patient.
 *
 * @param patientId - The patient whose history is read.
 * @returns The history on success, or a PT-BR failure message.
 */
export async function getPatientHistoryAction(
  patientId: string,
): Promise<ActionResult<PatientHistoryDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    return await getPatientHistoryForUser(userId, patientId);
  } catch (error) {
    logSafeError("getPatientHistoryAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível carregar o histórico do paciente.",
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
    const result = await createPatientForUser(userId, parsed.data);
    if (result.success) {
      revalidatePath("/pacientes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("createPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível cadastrar o paciente agora. Tente novamente.",
      ),
    };
  }
}

/**
 * Converts an existing agenda appointment into a registered Patient (or links to an existing match)
 * and links all other unlinked sessions for that same patient.
 */
export async function convertAppointmentToPatientAction(
  appointmentId: string,
): Promise<ActionResult<PatientDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsedId = z.string().uuid().safeParse(appointmentId);
  if (!parsedId.success) {
    return { success: false, message: "Agendamento inválido." };
  }

  try {
    const result = await convertAppointmentToPatientForUser(
      userId,
      parsedId.data,
    );
    if (result.success) {
      revalidatePath("/pacientes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("convertAppointmentToPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível converter o agendamento em paciente agora.",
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
  },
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
    const result = await updatePatientForUser(userId, id, parsed.data);
    if (result.success) {
      revalidatePath("/pacientes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("updatePatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o paciente agora.",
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
  sessionsToAdd: number,
): Promise<ActionResult<PatientDTO>> {
  const userId = await requireUserId();
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  if (
    !Number.isInteger(sessionsToAdd) ||
    sessionsToAdd < 1 ||
    sessionsToAdd > 50
  ) {
    return {
      success: false,
      message: "Informe entre 1 e 50 sessões para adicionar ao pacote.",
    };
  }

  try {
    const result = await addPatientPackageForUser(userId, id, sessionsToAdd);
    if (result.success) {
      revalidatePath("/pacientes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("addPatientPackageAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível adicionar o pacote agora.",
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
    const result = await deletePatientForUser(userId, id);
    if (result.success) {
      revalidatePath("/pacientes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("deletePatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o paciente agora.",
      ),
    };
  }
}
