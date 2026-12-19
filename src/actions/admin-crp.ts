"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdminSessionContext } from "@/lib/professional-access.server";
import {
  crpReviewDecisionSchema,
  type CrpAiCheckStatus,
  type CrpReviewDecisionInput,
  type CrpVerificationStatus,
} from "@/lib/crp-validation";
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
  crpSubmittedAtIso: string | null;
  crpVerifiedAtIso: string | null;
  stripeConnectOnboardingComplete: boolean;
  stripeConnectKycVerified: boolean;
  hasProfessionalCpf: boolean;
}

/**
 * Fetches all psychologist CRP verification submissions for the admin review queue.
 * Fails closed and returns `null` if the caller is not an authenticated admin in `ADMIN_EMAILS`.
 * Never returns raw document bytes (`crpDocumentData`).
 *
 * @returns Ordered list of {@link AdminCrpSubmissionDTO} records, or `null` when unauthorized.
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
      crpAiCheckStatus: (row.crpAiCheckStatus as CrpAiCheckStatus | null) ?? null,
      crpAiCheckSummary: row.crpAiCheckSummary ?? null,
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
 * Approves (`VERIFIED`) or rejects (`REJECTED`) a psychologist's CRP submission.
 * Restricted strictly to authenticated admins listed in `ADMIN_EMAILS`.
 *
 * @param input - Target `configId`, decision (`VERIFIED` or `REJECTED`), and required reason on rejection.
 * @returns {@link ActionResult} with a PT-BR confirmation or error message.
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
      select: { id: true, bookingSlug: true, crpCode: true, crpDocumentData: true },
    });

    if (!existing) {
      return { success: false, message: "Solicitação de CRP não encontrada." };
    }

    if (parsed.data.decision === "VERIFIED" && !existing.crpCode) {
      return {
        success: false,
        message: "Não é possível aprovar um cadastro sem código de CRP informado.",
      };
    }

    const isApproved = parsed.data.decision === "VERIFIED";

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
