"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import {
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
}

async function requireProUserId(): Promise<
  { ok: true; userId: string } | { ok: false; message: string }
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { ok: false, message: "Sessão expirada. Faça login novamente." };
  }

  const sub = await prisma.subscription.findUnique({ where: { userId } });
  if (!isProSubscription(sub)) {
    return {
      ok: false,
      message: "O Prontuário Criptografado é exclusivo para assinantes Marcaí Pro.",
    };
  }

  return { ok: true, userId };
}

function parseIsoDateToUTC3Noon(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return buildUTC3Date(y, m - 1, d, 12, 0);
}

export async function getClinicalNotesForPatientAction(
  patientId: string
): Promise<ActionResult<ClinicalNoteDTO[]>> {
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
    const decrypted: ClinicalNoteDTO[] = rows.map((row) => ({
      id: row.id,
      patientId: row.patientId,
      appointmentId: row.appointmentId,
      sessionDate: row.sessionDate.toISOString(),
      title: row.title,
      content: decryptClinicalText(
        {
          encryptedContent: row.encryptedContent,
          iv: row.iv,
          authTag: row.authTag,
        },
        aad
      ),
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    }));

    return {
      success: true,
      message: "Prontuário carregado.",
      data: decrypted,
    };
  } catch (error) {
    console.error("getClinicalNotesForPatientAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível descriptografar o prontuário agora. Verifique CLINICAL_NOTES_ENCRYPTION_KEY."
      ),
    };
  }
}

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

    revalidatePath("/patients");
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
    console.error("createClinicalNoteAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar a evolução clínica agora."
      ),
    };
  }
}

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
    revalidatePath("/patients");
    return { success: true, message: "Registro de evolução removido." };
  } catch (error) {
    console.error("deleteClinicalNoteAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível remover o registro agora."),
    };
  }
}
