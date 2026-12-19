"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { isProSubscription } from "@/lib/billing";
import {
  CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER,
  decryptClinicalText,
  encryptClinicalText,
} from "@/lib/clinical-crypto";
import { buildUTC3Date } from "@/lib/date-utils";
import { clinicalNoteInputSchema } from "@/lib/validations";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import type { ActionResult } from "@/actions/auth";

export interface ClinicalNoteDTO {
  id: string;
  patientId: string;
  appointmentId: string | null;
  sessionDate: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  /**
   * `true` when the stored ciphertext could not be decrypted with the current key
   * (e.g. after a key rotation). The note is still returned so the rest of the
   * medical record stays readable; `content` then carries a placeholder.
   */
  decryptionFailed?: boolean;
}

async function requireProUserId(): Promise<{ ok: true; userId: string } | { ok: false; message: string }> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return profCheck;
  }

  if (!profCheck.isAdmin) {
    const sub = await prisma.subscription.findUnique({ where: { userId: profCheck.userId } });
    if (!isProSubscription(sub)) {
      return {
        ok: false,
        message: "O Prontuário Criptografado é exclusivo para assinantes Psiquia Pro.",
      };
    }
  }

  return { ok: true, userId: profCheck.userId };
}

function parseIsoDateToUTC3Noon(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return buildUTC3Date(y, m - 1, d, 12, 0);
}

/**
 * Reads the decrypted clinical notes of an owned patient for a Pro professional.
 *
 * @param patientId - The patient whose notes are read.
 * @returns The notes on success, or a PT-BR failure message.
 */
export async function getClinicalNotesForPatientAction(patientId: string): Promise<ActionResult<ClinicalNoteDTO[]>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, userId: authCheck.userId },
      select: { id: true },
    });
    if (!patient) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const rows = await prisma.clinicalNote.findMany({
      where: { userId: authCheck.userId, patientId },
      orderBy: [{ sessionDate: "desc" }, { created_at: "desc" }],
    });

    const aad = `${authCheck.userId}:${patientId}`;

    // Decryption is isolated per row: one note encrypted with a rotated (or corrupted)
    // key must never take the whole medical record down with it.
    let undecryptableCount = 0;
    const decrypted: ClinicalNoteDTO[] = rows.map((row) => {
      let content: string;
      let decryptionFailed = false;
      try {
        content = decryptClinicalText(
          {
            encryptedContent: row.encryptedContent,
            iv: row.iv,
            authTag: row.authTag,
          },
          aad,
        );
      } catch (error) {
        decryptionFailed = true;
        undecryptableCount += 1;
        logSafeError("getClinicalNotesForPatientAction.decryptRow", error);
        content = CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER;
      }

      return {
        id: row.id,
        patientId: row.patientId,
        appointmentId: row.appointmentId,
        sessionDate: row.sessionDate.toISOString(),
        title: row.title,
        content,
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
        ...(decryptionFailed ? { decryptionFailed: true } : {}),
      };
    });

    return {
      success: true,
      message:
        undecryptableCount > 0
          ? `Prontuário carregado com ${undecryptableCount} evolução(ões) que não pôde(ram) ser aberta(s) com a chave atual.`
          : "Prontuário carregado.",
      data: decrypted,
    };
  } catch (error) {
    logSafeError("getClinicalNotesForPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível abrir o prontuário agora. Tente novamente em instantes."),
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
      message: parsed.error.issues[0]?.message ?? "Revise os dados da evolução clínica.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const patient = await prisma.patient.findFirst({
      where: { id: parsed.data.patientId, userId: authCheck.userId },
      select: { id: true },
    });
    if (!patient) {
      return { success: false, message: "Paciente não encontrado." };
    }

    if (parsed.data.appointmentId) {
      const appointment = await prisma.appointment.findFirst({
        where: {
          id: parsed.data.appointmentId,
          userId: authCheck.userId,
          patientId: patient.id,
        },
        select: { id: true },
      });
      if (!appointment) {
        return { success: false, message: "Sessão vinculada não pertence a este paciente." };
      }
    }

    const aad = `${authCheck.userId}:${patient.id}`;
    const encrypted = encryptClinicalText(parsed.data.content, aad);
    const sessionDate = parseIsoDateToUTC3Noon(parsed.data.sessionDateIso);

    const created = await prisma.clinicalNote.create({
      data: {
        userId: authCheck.userId,
        patientId: patient.id,
        appointmentId: parsed.data.appointmentId ?? null,
        sessionDate,
        title: parsed.data.title,
        encryptedContent: encrypted.encryptedContent,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: 1,
      },
    });

    revalidatePath("/pacientes");
    return {
      success: true,
      message: "Evolução clínica salva com criptografia AES-256-GCM.",
      data: {
        id: created.id,
        patientId: created.patientId,
        appointmentId: created.appointmentId,
        sessionDate: created.sessionDate.toISOString(),
        title: created.title,
        content: parsed.data.content,
        created_at: created.created_at.toISOString(),
        updated_at: created.updated_at.toISOString(),
      },
    };
  } catch (error) {
    logSafeError("createClinicalNoteAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar a evolução clínica agora."),
    };
  }
}

/**
 * Deletes an owned clinical note.
 *
 * @param id - The note to delete.
 * @returns A PT-BR success or failure message.
 */
export async function deleteClinicalNoteAction(id: string): Promise<ActionResult> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const existing = await prisma.clinicalNote.findFirst({
      where: { id, userId: authCheck.userId },
      select: { id: true },
    });
    if (!existing) {
      return { success: false, message: "Registro não encontrado." };
    }

    await prisma.clinicalNote.delete({ where: { id: existing.id } });
    revalidatePath("/pacientes");
    return { success: true, message: "Registro de evolução removido." };
  } catch (error) {
    logSafeError("deleteClinicalNoteAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível remover o registro agora."),
    };
  }
}
