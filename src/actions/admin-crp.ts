"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminSessionContext } from "@/lib/professional-access.server";
import {
  areBothCrpAiChecksComplete,
  canApproveCrpOnServer,
  canRejectCrpOnServer,
  cfpManualCheckSchema,
  computeCrpAiConsensus,
  crpReviewDecisionSchema,
  type CfpCheckStatus,
  type CfpManualCheckInput,
  type CrpAiCheckStatus,
  type CrpAiConsensusStatus,
  type CrpAiFraudCheckStatus,
  type CrpDocumentMimeType,
  type CrpReviewDecisionInput,
  type CrpVerificationStatus,
} from "@/lib/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/lib/crp-ai-check";
import { isCrpAi1Enabled } from "@/lib/gemini-env";
import { isCrpAi2Enabled } from "@/lib/anthropic-env";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import type { ActionResult } from "@/actions/auth";

export interface AdminCrpSubmissionDTO {
  configId: string;
  userName: string;
  userEmail: string;
  clinicName: string | null;
  crpCode: string;
  hasCrpDocument: boolean;
  crpDocumentName: string | null;
  crpDocumentMimeType: string | null;
  hasIdentityDocument: boolean;
  identityDocumentName: string | null;
  crpVerificationStatus: CrpVerificationStatus;
  crpRejectionReason: string | null;
  crpAiCheckStatus: CrpAiCheckStatus | null;
  crpAiCheckSummary: string | null;
  crpAiCheck1Model: string | null;
  crpAiCheck2Status: CrpAiFraudCheckStatus | null;
  crpAiCheck2Summary: string | null;
  crpAiCheck2Model: string | null;
  crpAiConsensusStatus: CrpAiConsensusStatus;
  bothAiChecksComplete: boolean;
  cfpCheckStatus: CfpCheckStatus | null;
  cfpNameMatches: boolean | null;
  cfpDocumentsChecked: boolean | null;
  requiresDocumentsCheck: boolean;
  cfpCheckedAtIso: string | null;
  cfpCheckedByName: string | null;
  cfpCheckedByEmail: string | null;
  crpSubmittedAtIso: string | null;
  crpVerifiedAtIso: string | null;
  stripeConnectOnboardingComplete: boolean;
  stripeConnectKycVerified: boolean;
  hasProfessionalCpf: boolean;
}

/**
 * Fetches all psychologist CRP verification submissions for the admin review queue.
 * Fails closed and returns `null` if the caller is not an authenticated admin.
 * Never returns raw document bytes (`crpDocumentData` / `identityDocumentData`).
 */
export async function getAdminCrpQueueForCurrentUser(): Promise<AdminCrpSubmissionDTO[] | null> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return null;
  }

  const rows = await prisma.clinicScheduleConfig.findMany({
    where: {
      OR: [
        {
          crpCode: { not: null },
        },
        {
          crpVerificationStatus: { in: ["SUBMITTED", "VERIFIED", "REJECTED"] },
        },
        {
          crpDocumentData: { not: null },
        },
      ],
    },
    select: {
      id: true,
      clinicName: true,
      crpCode: true,
      professionalRegistry: true,
      crpDocumentName: true,
      crpDocumentMimeType: true,
      identityDocumentName: true,
      identityDocumentMimeType: true,
      crpVerificationStatus: true,
      crpRejectionReason: true,
      crpAiCheckStatus: true,
      crpAiCheckSummary: true,
      crpAiCheck1Model: true,
      crpAiCheck2Status: true,
      crpAiCheck2Summary: true,
      crpAiCheck2Model: true,
      crpAiConsensusStatus: true,
      cfpCheckStatus: true,
      cfpNameMatches: true,
      cfpDocumentsChecked: true,
      cfpCheckedAt: true,
      cfpCheckedByUser: {
        select: {
          name: true,
          email: true,
        },
      },
      crpSubmittedAt: true,
      crpVerifiedAt: true,
      professionalCpf: true,
      stripeConnectOnboardingComplete: true,
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      user: {
        select: {
          name: true,
          email: true,
        },
      },
    },
    orderBy: [{ crpSubmittedAt: "desc" }, { updated_at: "desc" }],
    take: 100,
  });

  return rows.map((row) => {
    const resolvedStatus: CrpVerificationStatus =
      row.crpVerificationStatus === "VERIFIED" ||
      row.crpVerificationStatus === "REJECTED" ||
      row.crpVerificationStatus === "SUBMITTED"
        ? row.crpVerificationStatus
        : "SUBMITTED";

    const ai1Enabled = isCrpAi1Enabled();
    const ai2Enabled = isCrpAi2Enabled();
    const ai1Status = (row.crpAiCheckStatus as CrpAiCheckStatus | null) ?? null;
    const ai2Status = (row.crpAiCheck2Status as CrpAiFraudCheckStatus | null) ?? null;
    const bothAiChecksComplete = areBothCrpAiChecksComplete(ai1Status, ai2Status, {
      ai1Enabled,
      ai2Enabled,
    });
    const consensus =
      !ai1Enabled && !ai2Enabled
        ? "NO_AI"
        : ((row.crpAiConsensusStatus as CrpAiConsensusStatus | null) ??
          computeCrpAiConsensus(ai1Status, ai2Status, { ai1Enabled, ai2Enabled }));

    return {
      configId: row.id,
      userName: row.user.name?.trim() || "Sem nome",
      userEmail: row.user.email,
      clinicName: row.clinicName ?? null,
      crpCode: row.crpCode?.trim() || row.professionalRegistry?.trim() || "Não informado",
      hasCrpDocument: Boolean(row.crpDocumentName || row.crpDocumentMimeType),
      crpDocumentName: row.crpDocumentName ?? null,
      crpDocumentMimeType: row.crpDocumentMimeType ?? null,
      hasIdentityDocument: Boolean(row.identityDocumentName || row.identityDocumentMimeType),
      identityDocumentName: row.identityDocumentName ?? null,
      crpVerificationStatus: resolvedStatus,
      crpRejectionReason: row.crpRejectionReason ?? null,
      crpAiCheckStatus: ai1Status,
      crpAiCheckSummary: row.crpAiCheckSummary ?? null,
      crpAiCheck1Model: row.crpAiCheck1Model ?? null,
      crpAiCheck2Status: ai2Status,
      crpAiCheck2Summary: row.crpAiCheck2Summary ?? null,
      crpAiCheck2Model: row.crpAiCheck2Model ?? null,
      crpAiConsensusStatus: consensus,
      bothAiChecksComplete,
      cfpCheckStatus: (row.cfpCheckStatus as CfpCheckStatus | null) ?? null,
      cfpNameMatches: typeof row.cfpNameMatches === "boolean" ? row.cfpNameMatches : null,
      cfpDocumentsChecked:
        typeof row.cfpDocumentsChecked === "boolean" ? row.cfpDocumentsChecked : null,
      requiresDocumentsCheck: !ai1Enabled,
      cfpCheckedAtIso: row.cfpCheckedAt ? row.cfpCheckedAt.toISOString() : null,
      cfpCheckedByName: row.cfpCheckedByUser?.name?.trim() || null,
      cfpCheckedByEmail: row.cfpCheckedByUser?.email ?? null,
      crpSubmittedAtIso: row.crpSubmittedAt ? row.crpSubmittedAt.toISOString() : null,
      crpVerifiedAtIso: row.crpVerifiedAt ? row.crpVerifiedAt.toISOString() : null,
      stripeConnectOnboardingComplete: Boolean(row.stripeConnectOnboardingComplete),
      stripeConnectKycVerified: Boolean(
        row.stripeConnectOnboardingComplete &&
          row.stripeConnectChargesEnabled &&
          row.stripeConnectPayoutsEnabled,
      ),
      hasProfessionalCpf: Boolean(row.professionalCpf && row.professionalCpf.trim().length === 11),
    };
  });
}

/**
 * Records the admin's manual lookup result on https://cadastro.cfp.org.br/
 * (status, whether the full name matches, who checked, and when).
 */
export async function recordCfpManualCheckAction(
  input: CfpManualCheckInput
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
    return {
      success: false,
      message: "Acesso restrito a administradores.",
    };
  }

  const parsed = cfpManualCheckSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados da conferência no CFP.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const existing = await prisma.clinicScheduleConfig.findUnique({
      where: { id: parsed.data.configId },
      select: {
        id: true,
        crpAiCheckStatus: true,
        crpAiCheck2Status: true,
      },
    });

    if (!existing) {
      return { success: false, message: "Solicitação de CRP não encontrada." };
    }

    const ai1Enabled = isCrpAi1Enabled();
    const ai2Enabled = isCrpAi2Enabled();
    if (
      !areBothCrpAiChecksComplete(existing.crpAiCheckStatus, existing.crpAiCheck2Status, {
        ai1Enabled,
        ai2Enabled,
      })
    ) {
      return {
        success: false,
        message:
          ai1Enabled && ai2Enabled
            ? "As duas validações por IA (Gemini e Claude) precisam terminar antes de registrar a conferência do CFP."
            : ai1Enabled
              ? "A validação por IA 1 (Gemini) precisa terminar antes de registrar a conferência do CFP."
              : "A validação por IA 2 (Claude) precisa terminar antes de registrar a conferência do CFP.",
      };
    }

    const checkedAt = new Date();
    await prisma.clinicScheduleConfig.update({
      where: { id: existing.id },
      data: {
        cfpCheckStatus: parsed.data.cfpCheckStatus,
        cfpNameMatches: parsed.data.cfpNameMatches,
        cfpDocumentsChecked: parsed.data.cfpDocumentsChecked,
        cfpCheckedAt: checkedAt,
        cfpCheckedByUserId: admin.userId,
      },
    });

    revalidatePath("/admin");
    revalidatePath("/admin/crp");

    return {
      success: true,
      message: "Conferência manual do CFP registrada com sucesso.",
      data: {
        cfpCheckStatus: parsed.data.cfpCheckStatus,
        cfpNameMatches: parsed.data.cfpNameMatches,
        cfpDocumentsChecked: parsed.data.cfpDocumentsChecked,
        cfpCheckedAtIso: checkedAt.toISOString(),
      },
    };
  } catch (error) {
    logSafeError("recordCfpManualCheckAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível registrar a conferência no CFP agora."
      ),
    };
  }
}

/**
 * Reruns the sequential dual-AI validation (IA 1 Gemini -> IA 2 Claude) for a submission
 * whose AI checks failed, timed out, or were skipped.
 */
export async function rerunCrpAiValidationAction(
  configId: string
): Promise<ActionResult<{ consensus: CrpAiConsensusStatus; bothAiChecksComplete: boolean }>> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return {
      success: false,
      message: "Acesso restrito a administradores.",
    };
  }

  if (!configId || typeof configId !== "string") {
    return { success: false, message: "Solicitação de CRP inválida." };
  }

  try {
    const existing = await prisma.clinicScheduleConfig.findUnique({
      where: { id: configId },
      select: {
        id: true,
        userId: true,
        crpCode: true,
        crpDocumentData: true,
        crpDocumentMimeType: true,
        identityDocumentData: true,
        identityDocumentMimeType: true,
        user: {
          select: { name: true },
        },
      },
    });

    if (!existing) {
      return { success: false, message: "Solicitação de CRP não encontrada." };
    }

    if (!existing.crpCode || !existing.crpDocumentData || !existing.crpDocumentMimeType) {
      return {
        success: false,
        message: "Este registro não possui código e anexo de CRP válidos para reexecutar as IAs.",
      };
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const dualCheck = await Promise.race([
      runDualCrpDocumentAiCheck({
        userId: existing.userId,
        crpDocumentDataUrl: existing.crpDocumentData,
        crpMimeType: existing.crpDocumentMimeType as CrpDocumentMimeType,
        identityDocumentDataUrl: existing.identityDocumentData,
        identityMimeType: (existing.identityDocumentMimeType as CrpDocumentMimeType | null) ?? null,
        submittedCrpCode: existing.crpCode,
        accountName: existing.user?.name ?? null,
      }),
      new Promise<null>((resolve) => {
        timeoutId = setTimeout(() => resolve(null), 25_000);
      }),
    ]).finally(() => {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    });

    if (!dualCheck) {
      await prisma.clinicScheduleConfig.update({
        where: { id: existing.id },
        data: { crpAiConsensusStatus: "FAILED" },
      });
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
      return {
        success: false,
        message: "A reexecução das IAs excedeu o tempo limite (25 s). Tente novamente.",
      };
    }

    await prisma.clinicScheduleConfig.update({
      where: { id: existing.id },
      data: {
        crpAiCheckStatus: dualCheck.ai1.status,
        crpAiCheckSummary: dualCheck.ai1.summary,
        crpAiCheck1Model: dualCheck.ai1.model ?? null,
        crpAiCheck2Status: dualCheck.ai2.status,
        crpAiCheck2Summary: dualCheck.ai2.summary,
        crpAiCheck2Model: dualCheck.ai2.model ?? null,
        crpAiConsensusStatus: dualCheck.consensus,
      },
    });

    revalidatePath("/admin");
    revalidatePath("/admin/crp");

    const ai1Enabled = isCrpAi1Enabled();
    const ai2Enabled = isCrpAi2Enabled();
    const bothComplete = areBothCrpAiChecksComplete(dualCheck.ai1.status, dualCheck.ai2.status, {
      ai1Enabled,
      ai2Enabled,
    });
    return {
      success: bothComplete,
      message: bothComplete
        ? !ai1Enabled && !ai2Enabled
          ? "Ambas as IAs estão desativadas. Envio liberado para conferência manual no Admin."
          : ai1Enabled && ai2Enabled
            ? "Validação concluída pelas duas IAs (Gemini e Claude). Envio liberado para a fila de decisão."
            : "Validação concluída pela IA habilitada. Envio liberado para a fila de decisão."
        : "A validação por IA não foi concluída. Verifique as chaves/status e tente novamente.",
      data: {
        consensus: dualCheck.consensus,
        bothAiChecksComplete: bothComplete,
      },
    };
  } catch (error) {
    logSafeError("rerunCrpAiValidationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível reexecutar a validação das IAs agora."
      ),
    };
  }
}

/**
 * Approves (`VERIFIED`) or rejects (`REJECTED`) a psychologist's CRP submission.
 * Server-side enforcement:
 * - Approving requires BOTH AIs complete + manual CFP status `ACTIVE` + `cfpNameMatches === true`.
 * - Rejecting requires BOTH AIs complete + rejection reason (>= 5 chars).
 */
export async function reviewCrpVerificationAction(
  input: CrpReviewDecisionInput
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return {
      success: false,
      message: "Acesso restrito a administradores.",
    };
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
    const existing = await prisma.clinicScheduleConfig.findUnique({
      where: { id: parsed.data.configId },
      select: {
        id: true,
        bookingSlug: true,
        crpCode: true,
        crpDocumentData: true,
        crpAiCheckStatus: true,
        crpAiCheck2Status: true,
        cfpCheckStatus: true,
        cfpNameMatches: true,
        cfpDocumentsChecked: true,
      },
    });

    if (!existing) {
      return { success: false, message: "Solicitação de CRP não encontrada." };
    }

    const ai1Enabled = isCrpAi1Enabled();
    const ai2Enabled = isCrpAi2Enabled();
    const isApproved = parsed.data.decision === "VERIFIED";
    if (isApproved) {
      const approvalGuard = canApproveCrpOnServer({
        crpCode: existing.crpCode,
        crpAiCheckStatus: existing.crpAiCheckStatus,
        crpAiCheck2Status: existing.crpAiCheck2Status,
        cfpCheckStatus: existing.cfpCheckStatus,
        cfpNameMatches: existing.cfpNameMatches,
        cfpDocumentsChecked: existing.cfpDocumentsChecked,
        ai1Enabled,
        ai2Enabled,
      });
      if (!approvalGuard.allowed) {
        return {
          success: false,
          message: approvalGuard.reason,
        };
      }
    } else {
      const rejectGuard = canRejectCrpOnServer({
        crpAiCheckStatus: existing.crpAiCheckStatus,
        crpAiCheck2Status: existing.crpAiCheck2Status,
        ai1Enabled,
        ai2Enabled,
      });
      if (!rejectGuard.allowed) {
        return {
          success: false,
          message: rejectGuard.reason,
        };
      }
    }

    await prisma.clinicScheduleConfig.update({
      where: { id: existing.id },
      data: {
        crpVerificationStatus: parsed.data.decision,
        crpVerifiedAt: isApproved ? new Date() : null,
        crpRejectionReason: isApproved ? null : parsed.data.rejectionReason ?? null,
        ...(isApproved ? {} : { directoryListed: false }),
      },
    });

    revalidatePath("/admin");
    revalidatePath("/admin/crp");
    revalidatePath("/divulgacao");
    revalidatePath("/psicologos");
    if (existing.bookingSlug) {
      revalidatePath(`/agendar/${existing.bookingSlug}`);
    }

    return {
      success: true,
      message: isApproved
        ? "CRP aprovado! O psicólogo já pode publicar o perfil na Vitrine."
        : "CRP recusado e perfil removido da Vitrine até novo envio.",
    };
  } catch (error) {
    logSafeError("reviewCrpVerificationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível concluir a revisão do CRP agora."
      ),
    };
  }
}
