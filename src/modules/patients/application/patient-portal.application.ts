import { prisma } from "@/shared/database/prisma";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { isAdminAccount, normalizeAccountRole } from "@/modules/authentication/domain/professional-access";
import { formatCrpRegistryLabel, type CrpDocumentMimeType } from "@/modules/directory/domain/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/modules/directory/infrastructure/crp-ai-check";
import { isCrpAi1Enabled } from "@/shared/config/ai/gemini";
import { isCrpAi2Enabled } from "@/shared/config/ai/anthropic";
import type { ClinicalDocumentType } from "@/modules/clinical/domain/clinical-documents";
import type { AppointmentReviewDTO } from "@/modules/reviews/domain/reviews";
import { logSafeError } from "@/shared/observability/log-safe-error";
import type { ActionResult } from "@/shared/contracts/action-result";

const CRP_AI_TIMEOUT_MS = 25_000;

export interface PatientPortalAppointmentDTO {
  id: string;
  date: string;
  durationMinutes: number;
  confirmationStatus: string;
  professionalName: string;
  professionalRegistry: string | null;
  bookingSlug: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  existingReview: AppointmentReviewDTO | null;
}

export interface PatientPortalDocumentDTO {
  id: string;
  documentCode: string;
  documentType: ClinicalDocumentType;
  title: string;
  sessionDate: string;
  issuedAt: string;
  professionalName: string;
  professionalRegistry: string | null;
}

export async function getPatientPortalAppointmentsForUser(
  userId: string
): Promise<PatientPortalAppointmentDTO[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (!user) return [];

  const rows = await prisma.appointment.findMany({
    where: {
      OR: [
        { bookedByUserId: userId },
        {
          patient: {
            email: { equals: user.email, mode: "insensitive" },
          },
        },
      ],
    },
    include: {
      user: {
        select: {
          name: true,
          email: true,
          scheduleConfig: {
            select: {
              clinicName: true,
              crpCode: true,
              professionalRegistry: true,
              bookingSlug: true,
            },
          },
        },
      },
      review: {
        select: {
          id: true,
          rating: true,
          comment: true,
          sessionOccurred: true,
          updated_at: true,
        },
      },
    },
    orderBy: { date: "desc" },
    take: 50,
  });

  return rows.map((row) => {
    const cfg = row.user.scheduleConfig;
    const registry = cfg?.crpCode
      ? formatCrpRegistryLabel(cfg.crpCode)
      : cfg?.professionalRegistry ?? null;

    return {
      id: row.id,
      date: row.date.toISOString(),
      durationMinutes: row.durationMinutes,
      confirmationStatus: row.confirmationStatus,
      professionalName: cfg?.clinicName || row.user.name || row.user.email || "Psicólogo(a)",
      professionalRegistry: registry,
      bookingSlug: cfg?.bookingSlug ?? null,
      meetLink: row.meetLink ?? null,
      whatsappCallLink: row.whatsappCallLink ?? null,
      existingReview: row.review
        ? {
            id: row.review.id,
            rating: row.review.rating,
            comment: row.review.comment,
            sessionOccurred: row.review.sessionOccurred,
            updatedAt: row.review.updated_at.toISOString(),
          }
        : null,
    };
  });
}

export async function getPatientPortalDocumentsForUser(
  userId: string
): Promise<PatientPortalDocumentDTO[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (!user) return [];

  const rows = await prisma.clinicalDocument.findMany({
    where: {
      status: "SENT",
      OR: [
        { patient: { email: { equals: user.email, mode: "insensitive" } } },
        { appointment: { bookedByUserId: userId } },
      ],
    },
    include: {
      user: {
        select: {
          name: true,
          email: true,
          scheduleConfig: {
            select: {
              clinicName: true,
              crpCode: true,
              professionalRegistry: true,
            },
          },
        },
      },
    },
    orderBy: [{ issuedAt: "desc" }, { created_at: "desc" }],
    take: 50,
  });

  return rows.map((row) => {
    const cfg = row.user.scheduleConfig;
    const registry = cfg?.crpCode
      ? formatCrpRegistryLabel(cfg.crpCode)
      : cfg?.professionalRegistry ?? null;

    return {
      id: row.id,
      documentCode: row.documentCode,
      documentType: row.documentType as ClinicalDocumentType,
      title: row.title,
      sessionDate: row.sessionDate.toISOString(),
      issuedAt: row.issuedAt.toISOString(),
      professionalName: cfg?.clinicName || row.user.name || row.user.email || "Psicólogo(a)",
      professionalRegistry: registry,
    };
  });
}

export interface ActivateProfessionalAccountInput {
  userId: string;
  normalizedCrp: string;
  cleanedCpf: string;
  crpDocumentData: string;
  crpDocumentName: string | null;
  crpDocumentMimeType: CrpDocumentMimeType;
  identityDocumentData: string;
  identityDocumentName: string | null;
  identityDocumentMimeType: CrpDocumentMimeType;
}

export async function activateProfessionalAccountForUser(
  input: ActivateProfessionalAccountInput
): Promise<ActionResult<{ crpCode: string; crpVerificationStatus: "SUBMITTED" }>> {
  const { userId, normalizedCrp, cleanedCpf } = input;
  const submittedAt = new Date();

  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      email: true,
      scheduleConfig: {
        select: { crpVerificationStatus: true },
      },
    },
  });
  if (!currentUser) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  if (isAdminAccount({ role: currentUser.role, isAdmin: isAdminEmail(currentUser.email) })) {
    return {
      success: false,
      message: "Contas de administrador já possuem acesso profissional completo.",
    };
  }

  const currentRole = normalizeAccountRole(currentUser.role);
  const currentCrpStatus =
    currentUser.scheduleConfig?.crpVerificationStatus?.trim().toUpperCase() ?? "UNSUBMITTED";
  if (currentRole === "PROFESSIONAL" && currentCrpStatus !== "UNSUBMITTED") {
    if (currentCrpStatus === "VERIFIED") {
      return {
        success: false,
        message: "Sua conta profissional já está verificada.",
      };
    }
    if (currentCrpStatus === "SUBMITTED") {
      return {
        success: false,
        message: "Seus documentos de CRP já estão em análise.",
      };
    }
    return {
      success: false,
      message: "Seu CRP foi recusado. Reenvie seus documentos na tela de análise do CRP.",
    };
  }

  const registryLabel = formatCrpRegistryLabel(normalizedCrp);

  const crpFields = {
    crpCode: normalizedCrp,
    professionalRegistry: registryLabel,
    professionalCpf: cleanedCpf,
    crpDocumentData: input.crpDocumentData,
    crpDocumentName: input.crpDocumentName,
    crpDocumentMimeType: input.crpDocumentMimeType,
    identityDocumentData: input.identityDocumentData,
    identityDocumentName: input.identityDocumentName,
    identityDocumentMimeType: input.identityDocumentMimeType,
    crpVerificationStatus: "SUBMITTED",
    crpRejectionReason: null,
    crpAiCheckStatus: isCrpAi1Enabled() ? "SKIPPED" : "DISABLED",
    crpAiCheckSummary: isCrpAi1Enabled()
      ? "Validação por IA 1 (Gemini) em processamento ou aguardando reexecução."
      : "IA 1 desativada temporariamente (CRP_AI1_ENABLED=false). Conferência manual dos documentos e do CFP obrigatória.",
    crpAiCheck1Model: null,
    crpAiCheck2Status: isCrpAi2Enabled() ? "SKIPPED" : "DISABLED",
    crpAiCheck2Summary: isCrpAi2Enabled()
      ? "Perícia por IA 2 (Claude) em processamento ou aguardando reexecução."
      : "IA 2 desativada temporariamente (CRP_AI2_ENABLED=false). Conferência manual no CFP continua obrigatória.",
    crpAiCheck2Model: null,
    crpAiConsensusStatus: !isCrpAi1Enabled() && !isCrpAi2Enabled() ? "NO_AI" : "PENDING",
    cfpCheckStatus: null,
    cfpNameMatches: null,
    cfpDocumentsChecked: null,
    cfpCheckedAt: null,
    cfpCheckedByUserId: null,
    crpSubmittedAt: submittedAt,
    crpVerifiedAt: null,
    directoryListed: false,
  };

  const [updatedUser, savedConfig] = await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { role: "PROFESSIONAL" },
      select: { id: true, name: true },
    }),
    prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        ...crpFields,
      },
      update: crpFields,
      select: { id: true },
    }),
  ]);

  if (savedConfig?.id && (isCrpAi1Enabled() || isCrpAi2Enabled())) {
    let aiTimeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const dualCheck = await Promise.race([
        runDualCrpDocumentAiCheck({
          userId,
          crpDocumentDataUrl: input.crpDocumentData,
          crpMimeType: input.crpDocumentMimeType,
          identityDocumentDataUrl: input.identityDocumentData,
          identityMimeType: input.identityDocumentMimeType,
          submittedCrpCode: normalizedCrp,
          accountName: updatedUser?.name ?? null,
        }),
        new Promise<null>((resolve) => {
          aiTimeoutId = setTimeout(() => resolve(null), CRP_AI_TIMEOUT_MS);
        }),
      ]);
      if (dualCheck) {
        await prisma.clinicScheduleConfig.update({
          where: { id: savedConfig.id },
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
          where: { id: savedConfig.id },
          data: {
            crpAiConsensusStatus: "FAILED",
          },
        });
      }
    } catch (aiError) {
      logSafeError("activateProfessionalAccountAction.crpAiPreCheck", aiError);
    } finally {
      if (aiTimeoutId !== undefined) {
        clearTimeout(aiTimeoutId);
      }
    }
  }

  return {
    success: true,
    message: "Documentos enviados para análise! Você será avisado assim que seu CRP for aprovado.",
    data: { crpCode: normalizedCrp, crpVerificationStatus: "SUBMITTED" },
  };
}
