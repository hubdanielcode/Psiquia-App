"use server";

import { revalidatePath } from "next/cache";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { checkUserProAccess } from "@/shared/billing/pro-gate.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import { clinicalNoteInputSchema } from "@/modules/clinical/presentation/schemas/clinical-note.schema";
import {
  createClinicalNoteForPatient,
  deleteClinicalNoteForUser,
  listClinicalNotesForPatient,
  type ClinicalNoteDTO,
} from "@/modules/clinical/application/clinical-notes.application";

export type { ClinicalNoteDTO };

async function requireProUserId(): Promise<
  { ok: true; userId: string } | { ok: false; message: string }
> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return profCheck;
  }

  const isPro = await checkUserProAccess(profCheck.userId, {
    isAdmin: profCheck.isAdmin,
  });
  if (!isPro) {
    return {
      ok: false,
      message: "O Prontuário Criptografado é exclusivo para assinantes Psiquia Pro.",
    };
  }

  return { ok: true, userId: profCheck.userId };
}

/**
 * Reads the decrypted clinical notes of an owned patient for a Pro professional.
 *
 * @param patientId - The patient whose notes are read.
 * @returns The notes on success, or a PT-BR failure message.
 */
export async function getClinicalNotesForPatientAction(
  patientId: string,
): Promise<ActionResult<ClinicalNoteDTO[]>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    return await listClinicalNotesForPatient(authCheck.userId, patientId);
  } catch (error) {
    logSafeError("getClinicalNotesForPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível abrir o prontuário agora. Tente novamente em instantes.",
      ),
    };
  }
}

/**
 * Encrypts and stores a clinical note for an owned patient.
 *
 * @param input - The patient, session date, title, and clinical content.
 * @returns The created note on success, or a PT-BR failure message.
 */
export async function createClinicalNoteAction(input: {
  patientId: string;
  appointmentId?: string | null;
  sessionDateIso: string;
  title: string;
  content: string;
}): Promise<ActionResult<ClinicalNoteDTO>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  const parsed = clinicalNoteInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados da evolução clínica.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await createClinicalNoteForPatient(
      authCheck.userId,
      parsed.data,
    );
    if (result.success) {
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("createClinicalNoteAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar a evolução clínica agora.",
      ),
    };
  }
}

/**
 * Deletes an owned clinical note.
 *
 * @param id - The note to delete.
 * @returns A PT-BR success or failure message.
 */
export async function deleteClinicalNoteAction(
  id: string,
): Promise<ActionResult> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const result = await deleteClinicalNoteForUser(authCheck.userId, id);
    if (result.success) {
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("deleteClinicalNoteAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível remover o registro agora.",
      ),
    };
  }
}
