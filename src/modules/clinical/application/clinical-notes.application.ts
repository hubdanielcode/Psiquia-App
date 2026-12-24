import "server-only";
import { prisma } from "@/shared/database";
import { logSafeError } from "@/shared/errors";
import {
  CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER,
  decryptClinicalText,
  encryptClinicalText,
} from "@/modules/clinical/infrastructure/clinical-crypto";
import { buildUTC3Date } from "@/shared/datetime/date-utils";
import type { ActionResult } from "@/shared/contracts/action-result";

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

function parseIsoDateToUTC3Noon(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return buildUTC3Date(y, m - 1, d, 12, 0);
}

export async function listClinicalNotesForPatient(
  userId: string,
  patientId: string,
): Promise<ActionResult<ClinicalNoteDTO[]>> {
  const patient = await prisma.patient.findFirst({
    where: { id: patientId, userId },
    select: { id: true },
  });
  if (!patient) {
    return { success: false, message: "Paciente não encontrado." };
  }

  const rows = await prisma.clinicalNote.findMany({
    where: { userId, patientId },
    orderBy: [{ sessionDate: "desc" }, { created_at: "desc" }],
  });

  const aad = `${userId}:${patientId}`;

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
      logSafeError("listClinicalNotesForPatient.decryptRow", error);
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
}

export async function createClinicalNoteForPatient(
  userId: string,
  data: {
    patientId: string;
    appointmentId?: string | null;
    sessionDateIso: string;
    title: string;
    content: string;
  },
): Promise<ActionResult<ClinicalNoteDTO>> {
  const patient = await prisma.patient.findFirst({
    where: { id: data.patientId, userId },
    select: { id: true },
  });
  if (!patient) {
    return { success: false, message: "Paciente não encontrado." };
  }

  if (data.appointmentId) {
    const appointment = await prisma.appointment.findFirst({
      where: {
        id: data.appointmentId,
        userId,
        patientId: patient.id,
      },
      select: { id: true },
    });
    if (!appointment) {
      return {
        success: false,
        message: "Sessão vinculada não pertence a este paciente.",
      };
    }
  }

  const aad = `${userId}:${patient.id}`;
  const encrypted = encryptClinicalText(data.content, aad);
  const sessionDate = parseIsoDateToUTC3Noon(data.sessionDateIso);

  const created = await prisma.clinicalNote.create({
    data: {
      userId,
      patientId: patient.id,
      appointmentId: data.appointmentId ?? null,
      sessionDate,
      title: data.title,
      encryptedContent: encrypted.encryptedContent,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: 1,
    },
  });

  return {
    success: true,
    message: "Evolução clínica salva com criptografia AES-256-GCM.",
    data: {
      id: created.id,
      patientId: created.patientId,
      appointmentId: created.appointmentId,
      sessionDate: created.sessionDate.toISOString(),
      title: created.title,
      content: data.content,
      created_at: created.created_at.toISOString(),
      updated_at: created.updated_at.toISOString(),
    },
  };
}

export async function deleteClinicalNoteForUser(
  userId: string,
  id: string,
): Promise<ActionResult> {
  const existing = await prisma.clinicalNote.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) {
    return { success: false, message: "Registro não encontrado." };
  }

  await prisma.clinicalNote.delete({ where: { id: existing.id } });
  return { success: true, message: "Registro de evolução removido." };
}
