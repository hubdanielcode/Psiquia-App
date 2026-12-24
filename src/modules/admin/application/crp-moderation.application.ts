import "server-only";
import { prisma } from "@/shared/database";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  areBothCrpAiChecksComplete,
  canApproveCrpOnServer,
  canRejectCrpOnServer,
  type CfpCheckStatus,
  type CfpManualCheckParsed,
  type CrpAiConsensusStatus,
  type CrpDocumentMimeType,
  type CrpReviewDecisionInput,
} from "@/modules/directory/domain/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/modules/directory/infrastructure/crp-ai-check";
import { isCrpAi1Enabled } from "@/shared/config/ai/gemini";
import { isCrpAi2Enabled } from "@/shared/config/ai/anthropic";

export async function recordCfpManualCheck(
  adminUserId: string,
  data: CfpManualCheckParsed,
): Promise<
  ActionResult<{
    cfpCheckStatus: CfpCheckStatus;
    cfpNameMatches: boolean;
    cfpDocumentsChecked: boolean;
    cfpCheckedAtIso: string;
  }>
> {
  const existing = await prisma.clinicScheduleConfig.findUnique({
    where: { id: data.configId },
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
    !areBothCrpAiChecksComplete(
      existing.crpAiCheckStatus,
      existing.crpAiCheck2Status,
      { ai1Enabled, ai2Enabled },
    )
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
      cfpCheckStatus: data.cfpCheckStatus,
      cfpNameMatches: data.cfpNameMatches,
      cfpDocumentsChecked: data.cfpDocumentsChecked,
      cfpCheckedAt: checkedAt,
      cfpCheckedByUserId: adminUserId,
    },
  });

  return {
    success: true,
    message: "Conferência manual do CFP registrada com sucesso.",
    data: {
      cfpCheckStatus: data.cfpCheckStatus,
      cfpNameMatches: data.cfpNameMatches,
      cfpDocumentsChecked: data.cfpDocumentsChecked,
      cfpCheckedAtIso: checkedAt.toISOString(),
    },
  };
}

export async function rerunCrpAiValidation(
  configId: string,
): Promise<{
  result: ActionResult<{
    consensus: CrpAiConsensusStatus;
    bothAiChecksComplete: boolean;
  }>;
  shouldRevalidate: boolean;
}> {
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
      user: { select: { name: true } },
    },
  });

  if (!existing) {
    return {
      result: { success: false, message: "Solicitação de CRP não encontrada." },
      shouldRevalidate: false,
    };
  }

  if (
    !existing.crpCode ||
    !existing.crpDocumentData ||
    !existing.crpDocumentMimeType
  ) {
    return {
      result: {
        success: false,
        message:
          "Este registro não possui código e anexo de CRP válidos para reexecutar as IAs.",
      },
      shouldRevalidate: false,
    };
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const dualCheck = await Promise.race([
    runDualCrpDocumentAiCheck({
      userId: existing.userId,
      crpDocumentDataUrl: existing.crpDocumentData,
      crpMimeType: existing.crpDocumentMimeType as CrpDocumentMimeType,
      identityDocumentDataUrl: existing.identityDocumentData,
      identityMimeType:
        (existing.identityDocumentMimeType as CrpDocumentMimeType | null) ??
        null,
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
    return {
      result: {
        success: false,
        message:
          "A reexecução das IAs excedeu o tempo limite (25 s). Tente novamente.",
      },
      shouldRevalidate: true,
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

  const ai1Enabled = isCrpAi1Enabled();
  const ai2Enabled = isCrpAi2Enabled();
  const bothComplete = areBothCrpAiChecksComplete(
    dualCheck.ai1.status,
    dualCheck.ai2.status,
    { ai1Enabled, ai2Enabled },
  );

  return {
    result: {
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
    },
    shouldRevalidate: true,
  };
}

export async function reviewCrpVerification(
  data: CrpReviewDecisionInput,
): Promise<{
  result: ActionResult;
  bookingSlug: string | null;
}> {
  const existing = await prisma.clinicScheduleConfig.findUnique({
    where: { id: data.configId },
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
    return {
      result: { success: false, message: "Solicitação de CRP não encontrada." },
      bookingSlug: null,
    };
  }

  const ai1Enabled = isCrpAi1Enabled();
  const ai2Enabled = isCrpAi2Enabled();
  const isApproved = data.decision === "VERIFIED";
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
        result: { success: false, message: approvalGuard.reason },
        bookingSlug: null,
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
        result: { success: false, message: rejectGuard.reason },
        bookingSlug: null,
      };
    }
  }

  await prisma.clinicScheduleConfig.update({
    where: { id: existing.id },
    data: {
      crpVerificationStatus: data.decision,
      crpVerifiedAt: isApproved ? new Date() : null,
      crpRejectionReason: isApproved ? null : data.rejectionReason ?? null,
      ...(isApproved ? {} : { directoryListed: false }),
    },
  });

  return {
    result: {
      success: true,
      message: isApproved
        ? "CRP aprovado! O psicólogo já pode publicar o perfil na Vitrine."
        : "CRP recusado e perfil removido da Vitrine até novo envio.",
    },
    bookingSlug: existing.bookingSlug ?? null,
  };
}
