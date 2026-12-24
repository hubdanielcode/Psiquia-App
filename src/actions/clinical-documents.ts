"use server";

import { revalidatePath } from "next/cache";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { checkUserProAccess } from "@/shared/billing/pro-gate.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  createClinicalDocumentSchema,
  sendClinicalDocumentSchema,
  type CreateClinicalDocumentInput,
  type SendClinicalDocumentInput,
} from "@/modules/clinical/domain/clinical-documents";
import type {
  ClinicalDocumentDeliveryLogDTO,
  ClinicalDocumentDTO,
  CreatedClinicalDocumentResult,
  SendClinicalDocumentResult,
} from "@/modules/clinical/application/clinical-document-helpers.server";
import {
  createClinicalDocumentForPatient,
  listClinicalDocumentsForPatient,
  regenerateDocumentShareLinkForUser,
  revokeClinicalDocumentForUser,
  sendClinicalDocumentForUser,
} from "@/modules/clinical/application/clinical-documents.application";

export type {
  ClinicalDocumentDeliveryLogDTO,
  ClinicalDocumentDTO,
  CreatedClinicalDocumentResult,
  SendClinicalDocumentResult,
};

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
      message:
        "A emissão e envio de Documentos Psicológicos é exclusiva do Psiquia Pro.",
    };
  }

  return { ok: true, userId: profCheck.userId };
}

/**
 * Lists all psychological documents issued for an owned patient (decrypted server-side).
 */
export async function listClinicalDocumentsForPatientAction(
  patientId: string,
): Promise<
  ActionResult<{
    documents: ClinicalDocumentDTO[];
    whatsappCloudConfigured: boolean;
  }>
> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    return await listClinicalDocumentsForPatient(authCheck.userId, patientId);
  } catch (error) {
    logSafeError("listClinicalDocumentsForPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível carregar os documentos agora.",
      ),
    };
  }
}

/**
 * Encrypts and stores a new CFP nº 06/2019 psychological document and generates a 30-day public share link.
 */
export async function createClinicalDocumentAction(
  input: CreateClinicalDocumentInput,
): Promise<ActionResult<CreatedClinicalDocumentResult>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  const parsed = createClinicalDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Verifique os campos do documento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await createClinicalDocumentForPatient(
      authCheck.userId,
      parsed.data,
    );
    if (result.success) {
      revalidatePath("/pacientes");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("createClinicalDocumentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível emitir o documento agora.",
      ),
    };
  }
}

/**
 * Regenerates the public share link for an active document (invalidating any previous link).
 */
export async function regenerateDocumentShareLinkAction(
  documentId: string,
): Promise<ActionResult<{ shareUrl: string; shareExpiresAt: string }>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const result = await regenerateDocumentShareLinkForUser(
      authCheck.userId,
      documentId,
    );
    if (result.success) {
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("regenerateDocumentShareLinkAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível gerar o link agora.",
      ),
    };
  }
}

/**
 * Sends a psychological document link to the patient via WhatsApp (Cloud API or 1-click wa.me) or Resend Email.
 */
export async function sendClinicalDocumentAction(
  input: SendClinicalDocumentInput,
): Promise<ActionResult<SendClinicalDocumentResult>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  const parsed = sendClinicalDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Dados de envio inválidos.",
    };
  }

  try {
    const result = await sendClinicalDocumentForUser(
      authCheck.userId,
      parsed.data,
    );
    if (result.success) {
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("sendClinicalDocumentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível enviar o documento agora.",
      ),
    };
  }
}

/**
 * Revokes a psychological document and invalidates its public share link immediately.
 */
export async function revokeClinicalDocumentAction(
  documentId: string,
): Promise<ActionResult> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const result = await revokeClinicalDocumentForUser(
      authCheck.userId,
      documentId,
    );
    if (result.success) {
      revalidatePath("/pacientes");
    }
    return result;
  } catch (error) {
    logSafeError("revokeClinicalDocumentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível revogar o documento agora.",
      ),
    };
  }
}
