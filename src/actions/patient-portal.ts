"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { validateProfessionalIdentityDocuments } from "@/modules/directory/domain/crp-validation";
import { professionalRegistrationSchema } from "@/modules/authentication/presentation/schemas/auth.schema";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import { logSafeError } from "@/shared/observability/log-safe-error";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  activateProfessionalAccountForUser,
  getPatientPortalAppointmentsForUser,
  getPatientPortalDocumentsForUser,
  type PatientPortalAppointmentDTO,
  type PatientPortalDocumentDTO,
} from "@/modules/patients/application/patient-portal.application";

export type { PatientPortalAppointmentDTO, PatientPortalDocumentDTO };

/**
 * Fetches the authenticated user's own booked sessions as a patient.
 */
export async function getPatientPortalAppointmentsForCurrentUser(): Promise<
  PatientPortalAppointmentDTO[]
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return [];
  return getPatientPortalAppointmentsForUser(userId);
}

/**
 * Fetches non-revoked psychological documents issued for the authenticated patient.
 */
export async function getPatientPortalDocumentsForCurrentUser(): Promise<
  PatientPortalDocumentDTO[]
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return [];
  return getPatientPortalDocumentsForUser(userId);
}

/**
 * Upgrades an authenticated account to `PROFESSIONAL` after validating CRP, CPF, and documents.
 */
export async function activateProfessionalAccountAction(input: {
  crpCode: string;
  cpf: string;
  crpDocumentDataUrl?: string | null;
  crpDocumentName?: string | null;
  identityDocumentDataUrl?: string | null;
  identityDocumentName?: string | null;
}): Promise<ActionResult<{ crpCode: string; crpVerificationStatus: "SUBMITTED" }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = professionalRegistrationSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      message: fieldErrors.crpCode?.[0] ?? fieldErrors.cpf?.[0] ?? "Informe um CRP e CPF válidos.",
      fieldErrors,
    };
  }

  const docsCheck = validateProfessionalIdentityDocuments({
    crpDocumentDataUrl: input.crpDocumentDataUrl,
    crpDocumentName: input.crpDocumentName,
    identityDocumentDataUrl: input.identityDocumentDataUrl,
    identityDocumentName: input.identityDocumentName,
  });
  if (!docsCheck.valid) {
    return {
      success: false,
      message: docsCheck.message,
      fieldErrors: docsCheck.fieldErrors,
    };
  }

  try {
    const result = await activateProfessionalAccountForUser({
      userId,
      normalizedCrp: parsed.data.crpCode,
      cleanedCpf: parsed.data.cpf,
      crpDocumentData: docsCheck.crpDocumentData,
      crpDocumentName: docsCheck.crpDocumentName,
      crpDocumentMimeType: docsCheck.crpDocumentMimeType,
      identityDocumentData: docsCheck.identityDocumentData,
      identityDocumentName: docsCheck.identityDocumentName,
      identityDocumentMimeType: docsCheck.identityDocumentMimeType,
    });

    if (result.success) {
      revalidatePath("/");
      revalidatePath("/painel");
      revalidatePath("/consultas");
      revalidatePath("/perfil");
      revalidatePath("/crp-em-analise");
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
    }

    return result;
  } catch (error) {
    logSafeError("activateProfessionalAccountAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível ativar sua conta profissional agora."),
    };
  }
}
