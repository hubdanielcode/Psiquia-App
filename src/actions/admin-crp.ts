"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSessionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import type { AdminCrpSubmissionDTO } from "@/shared/contracts/admin-crp.dto";
import {
  cfpManualCheckSchema,
  crpReviewDecisionSchema,
  type CfpCheckStatus,
  type CfpManualCheckInput,
  type CrpAiConsensusStatus,
  type CrpReviewDecisionInput,
} from "@/modules/directory/domain/crp-validation";
import { listAdminCrpSubmissions } from "@/modules/admin/application/crp-queue.application";
import {
  recordCfpManualCheck,
  rerunCrpAiValidation,
  reviewCrpVerification,
} from "@/modules/admin/application/crp-moderation.application";

export type { AdminCrpSubmissionDTO };

/**
 * Fetches all psychologist CRP verification submissions for the admin review queue.
 * Fails closed and returns `null` if the caller is not an authenticated admin.
 */
export async function getAdminCrpQueueForCurrentUser(): Promise<
  AdminCrpSubmissionDTO[] | null
> {
  const admin = await requireAdminSessionContext();
  if (!admin) return null;
  return listAdminCrpSubmissions();
}

/**
 * Records the admin's manual lookup result on https://cadastro.cfp.org.br/.
 */
export async function recordCfpManualCheckAction(
  input: CfpManualCheckInput,
): Promise<
  ActionResult<{
    cfpCheckStatus: CfpCheckStatus;
    cfpNameMatches: boolean;
    cfpDocumentsChecked: boolean;
    cfpCheckedAtIso: string;
  }>
> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = cfpManualCheckSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revise os dados da conferência no CFP.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await recordCfpManualCheck(admin.userId, parsed.data);
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
    }
    return result;
  } catch (error) {
    logSafeError("recordCfpManualCheckAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível registrar a conferência no CFP agora.",
      ),
    };
  }
}

/**
 * Reruns the sequential dual-AI validation (IA 1 Gemini -> IA 2 Claude) for a submission.
 */
export async function rerunCrpAiValidationAction(
  configId: string,
): Promise<
  ActionResult<{
    consensus: CrpAiConsensusStatus;
    bothAiChecksComplete: boolean;
  }>
> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  if (!configId || typeof configId !== "string") {
    return { success: false, message: "Solicitação de CRP inválida." };
  }

  try {
    const { result, shouldRevalidate } = await rerunCrpAiValidation(configId);
    if (shouldRevalidate) {
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
    }
    return result;
  } catch (error) {
    logSafeError("rerunCrpAiValidationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível reexecutar a validação das IAs agora.",
      ),
    };
  }
}

/**
 * Approves (`VERIFIED`) or rejects (`REJECTED`) a psychologist's CRP submission.
 */
export async function reviewCrpVerificationAction(
  input: CrpReviewDecisionInput,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = crpReviewDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados da revisão.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const { result, bookingSlug } = await reviewCrpVerification(parsed.data);
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
      revalidatePath("/divulgacao");
      revalidatePath("/psicologos");
      if (bookingSlug) {
        revalidatePath(`/agendar/${bookingSlug}`);
      }
    }
    return result;
  } catch (error) {
    logSafeError("reviewCrpVerificationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível concluir a revisão do CRP agora.",
      ),
    };
  }
}
