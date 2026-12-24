import "server-only";
import type { z } from "zod";
import { prisma } from "@/shared/database";
import { logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  formatCrpRegistryLabel,
  sanitizeCrpDocumentFileName,
  validateCrpDocumentDataUrl,
  type CrpDocumentMimeType,
  type CrpVerificationStatus,
  type crpSubmissionSchema,
} from "@/modules/directory/domain/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/modules/directory/infrastructure/crp-ai-check";
import { isCrpAi1Enabled } from "@/shared/config/ai/gemini";
import { isCrpAi2Enabled } from "@/shared/config/ai/anthropic";

export type ValidatedCrpSubmission = z.output<typeof crpSubmissionSchema>;

export interface CrpVerificationResultDTO {
  crpCode: string;
  crpDocumentName: string | null;
  crpVerificationStatus: CrpVerificationStatus;
  crpSubmittedAtIso: string;
}

/**
 * Saves and validates a psychologist's CRP registration code and official documents, then runs
 * the dual-AI pre-check under a 25 s cap. The submission is ALWAYS persisted before the AI runs
 * so serverless timeouts can never drop uploaded documents.
 */
export async function submitCrpVerificationForUser(params: {
  userId: string;
  isRejectedResubmission: boolean;
  data: ValidatedCrpSubmission;
}): Promise<{
  result: ActionResult<CrpVerificationResultDTO>;
  bookingSlug: string | null;
}> {
  const { userId, isRejectedResubmission, data } = params;

  const [existing, user] = await Promise.all([
    prisma.clinicScheduleConfig.findUnique({
      where: { userId },
      select: {
        bookingSlug: true,
        crpVerificationStatus: true,
        crpDocumentData: true,
        crpDocumentName: true,
        crpDocumentMimeType: true,
        identityDocumentData: true,
        identityDocumentName: true,
        identityDocumentMimeType: true,
      },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    }),
  ]);

  const hasNewDocument = Boolean(data.documentDataUrl?.trim());
  const hasNewIdentityDocument = Boolean(data.identityDocumentDataUrl?.trim());
  const isRejectedStatus =
    isRejectedResubmission ||
    existing?.crpVerificationStatus?.trim().toUpperCase() === "REJECTED";

  if (isRejectedStatus && !hasNewDocument && !hasNewIdentityDocument) {
    const reason =
      "Anexe pelo menos um novo arquivo (Carteira do CRP ou Documento de Identidade RG/CNH) para reenviar para análise.";
    return {
      result: {
        success: false,
        message: reason,
        fieldErrors: { documentDataUrl: [reason] },
      },
      bookingSlug: null,
    };
  }

  let nextDocumentData = existing?.crpDocumentData ?? null;
  let nextDocumentName = existing?.crpDocumentName ?? null;
  let nextDocumentMimeType = existing?.crpDocumentMimeType ?? null;

  if (hasNewDocument) {
    const docCheck = validateCrpDocumentDataUrl(data.documentDataUrl);
    if (!docCheck.valid) {
      return {
        result: {
          success: false,
          message: docCheck.reason,
          fieldErrors: { documentDataUrl: [docCheck.reason] },
        },
        bookingSlug: null,
      };
    }
    nextDocumentData = data.documentDataUrl!.trim();
    nextDocumentName =
      sanitizeCrpDocumentFileName(data.documentName) ?? "documento-crp";
    nextDocumentMimeType = docCheck.mimeType;
  }

  let nextIdentityDocumentData = existing?.identityDocumentData ?? null;
  let nextIdentityDocumentName = existing?.identityDocumentName ?? null;
  let nextIdentityDocumentMimeType = existing?.identityDocumentMimeType ?? null;

  if (hasNewIdentityDocument) {
    const idDocCheck = validateCrpDocumentDataUrl(data.identityDocumentDataUrl);
    if (!idDocCheck.valid) {
      const idReason = idDocCheck.reason.replace(/do CRP/gi, "de identidade");
      return {
        result: {
          success: false,
          message: idReason,
          fieldErrors: { identityDocumentDataUrl: [idReason] },
        },
        bookingSlug: null,
      };
    }
    nextIdentityDocumentData = data.identityDocumentDataUrl!.trim();
    nextIdentityDocumentName =
      sanitizeCrpDocumentFileName(data.identityDocumentName) ??
      "carteira-identidade";
    nextIdentityDocumentMimeType = idDocCheck.mimeType;
  }

  if (!nextDocumentData || !nextDocumentMimeType) {
    const reason =
      "Anexe a foto ou PDF da sua Carteira de Identidade Profissional (CRP) para validar seu registro.";
    return {
      result: {
        success: false,
        message: reason,
        fieldErrors: { documentDataUrl: [reason] },
      },
      bookingSlug: null,
    };
  }

  const submittedAt = new Date();
  const formattedRegistry = formatCrpRegistryLabel(data.crpCode);

  const ai1Enabled = isCrpAi1Enabled();
  const ai2Enabled = isCrpAi2Enabled();
  const submissionFields = {
    crpCode: data.crpCode,
    professionalRegistry: formattedRegistry,
    crpDocumentData: nextDocumentData,
    crpDocumentName: nextDocumentName,
    crpDocumentMimeType: nextDocumentMimeType,
    identityDocumentData: nextIdentityDocumentData,
    identityDocumentName: nextIdentityDocumentName,
    identityDocumentMimeType: nextIdentityDocumentMimeType,
    crpVerificationStatus: "SUBMITTED",
    crpRejectionReason: null,
    crpAiCheckStatus: ai1Enabled ? "SKIPPED" : "DISABLED",
    crpAiCheckSummary: ai1Enabled
      ? "Validação por IA 1 (Gemini) em processamento ou aguardando reexecução."
      : "IA 1 desativada temporariamente (CRP_AI1_ENABLED=false). Conferência manual dos documentos e do CFP obrigatória.",
    crpAiCheck1Model: null,
    crpAiCheck2Status: ai2Enabled ? "SKIPPED" : "DISABLED",
    crpAiCheck2Summary: ai2Enabled
      ? "Perícia por IA 2 (Claude) em processamento ou aguardando reexecução."
      : "IA 2 desativada temporariamente (CRP_AI2_ENABLED=false). Conferência manual no CFP continua obrigatória.",
    crpAiCheck2Model: null,
    crpAiConsensusStatus: !ai1Enabled && !ai2Enabled ? "NO_AI" : "PENDING",
    cfpCheckStatus: null,
    cfpNameMatches: null,
    cfpDocumentsChecked: null,
    cfpCheckedAt: null,
    cfpCheckedByUserId: null,
    crpSubmittedAt: submittedAt,
    crpVerifiedAt: null,
    directoryListed: false,
  };

  // 1. Persist the CRP submission FIRST so the document is guaranteed to reach /admin even if AI pre-check times out.
  const updated = await prisma.clinicScheduleConfig.upsert({
    where: { userId },
    create: { userId, ...submissionFields },
    update: submissionFields,
    select: {
      id: true,
      bookingSlug: true,
    },
  });

  // 2. Run sequential dual-AI validation (when at least one AI is enabled) with a 25s cap so serverless timeouts never lose the uploaded documents.
  if (ai1Enabled || ai2Enabled) {
    let aiTimeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const dualCheck = await Promise.race([
        runDualCrpDocumentAiCheck({
          userId,
          crpDocumentDataUrl: nextDocumentData,
          crpMimeType: nextDocumentMimeType as CrpDocumentMimeType,
          identityDocumentDataUrl: nextIdentityDocumentData,
          identityMimeType:
            (nextIdentityDocumentMimeType as CrpDocumentMimeType | null) ?? null,
          submittedCrpCode: data.crpCode,
          accountName: user?.name ?? null,
        }),
        new Promise<null>((resolve) => {
          aiTimeoutId = setTimeout(() => resolve(null), 25_000);
        }),
      ]);

      if (dualCheck) {
        await prisma.clinicScheduleConfig.update({
          where: { id: updated.id },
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
      } else {
        await prisma.clinicScheduleConfig.update({
          where: { id: updated.id },
          data: {
            crpAiConsensusStatus: "FAILED",
          },
        });
      }
    } catch (aiError) {
      logSafeError("submitCrpVerification.aiPreCheck", aiError);
    } finally {
      if (aiTimeoutId !== undefined) {
        clearTimeout(aiTimeoutId);
      }
    }
  }

  return {
    result: {
      success: true,
      message:
        "CRP enviado para análise! Assim que nossa equipe confirmar seu registro no CFP, você poderá publicar seu perfil na Vitrine de Psicólogos.",
      data: {
        crpCode: data.crpCode,
        crpDocumentName: nextDocumentName,
        crpVerificationStatus: "SUBMITTED",
        crpSubmittedAtIso: submittedAt.toISOString(),
      },
    },
    bookingSlug: updated.bookingSlug ?? null,
  };
}
