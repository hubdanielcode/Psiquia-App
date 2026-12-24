"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/auth";
import {
  getCurrentUserAccessContext,
  requireCrpSubmissionActionContext,
  requireProfessionalActionContext,
} from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import { checkRateLimit, getClientIpFromHeaders } from "@/shared/security/rate-limit";
import {
  directoryProfileSchema,
  type DirectoryProfessionalCardDTO,
  type DirectoryProfileInput,
} from "@/modules/directory/domain/directory-utils";
import {
  crpSubmissionSchema,
  type CrpSubmissionInput,
} from "@/modules/directory/domain/crp-validation";
import {
  searchPublicDirectoryProfessionals,
  type DirectorySearchFilters,
} from "@/modules/directory/application/directory-search.application";
import {
  buildEmptyMarketingDashboard,
  getMarketingDashboardForUser,
  type AcquisitionLeadDTO,
  type MarketingDashboardDTO,
} from "@/modules/directory/application/marketing-dashboard.application";
import { updateDirectoryProfileForUser } from "@/modules/directory/application/directory-profile.application";
import {
  submitCrpVerificationForUser,
  type CrpVerificationResultDTO,
} from "@/modules/directory/application/crp-submission.application";

export type {
  AcquisitionLeadDTO,
  CrpVerificationResultDTO,
  DirectorySearchFilters,
  MarketingDashboardDTO,
};

/**
 * Fetches publicly listed, bookable professionals for `/psicologos`.
 * Never exposes private fields (`userId`, CPF, email, phone, or Pix keys).
 *
 * @returns Sanitized cards (or an empty array when rate-limited).
 */
export async function getPublicDirectoryProfessionals(
  filters: DirectorySearchFilters = {},
): Promise<DirectoryProfessionalCardDTO[]> {
  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = checkRateLimit(`public-directory:${ip}`, {
    limit: 60,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return [];
  }

  return searchPublicDirectoryProfessionals(filters);
}

/**
 * Builds the marketing dashboard data for the signed-in professional, including leads and commission totals.
 *
 * @returns The dashboard data, or an empty dashboard when there is no session.
 */
export async function getMarketingDashboardForCurrentUser(): Promise<MarketingDashboardDTO> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return buildEmptyMarketingDashboard();

  const access = await getCurrentUserAccessContext();
  return getMarketingDashboardForUser({
    userId,
    isAdmin: Boolean(access?.isAdmin),
  });
}

/**
 * Saves the professional's public directory profile after validation.
 *
 * @param input - The directory fields submitted by the settings form.
 * @returns A PT-BR success or failure message.
 */
export async function updateDirectoryProfileAction(
  input: DirectoryProfileInput,
): Promise<ActionResult> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = directoryProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revise os dados do perfil no diretório.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const { result, bookingSlug } = await updateDirectoryProfileForUser({
      userId: profCheck.userId,
      isAdmin: profCheck.isAdmin,
      data: parsed.data,
    });

    if (result.success) {
      revalidatePath("/divulgacao");
      revalidatePath("/psicologos");
      if (bookingSlug) {
        revalidatePath(`/agendar/${bookingSlug}`);
      }
    }
    return result;
  } catch (error) {
    logSafeError("updateDirectoryProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seu perfil no diretório agora.",
      ),
    };
  }
}

/**
 * Saves and validates the authenticated psychologist's CRP registration code and official documents
 * (JPG, PNG, WebP, or PDF up to 2 MB), unlocking publication on the public `/psicologos` directory.
 *
 * @param input - CRP code and optional base64 document payloads + filenames.
 * @returns The normalized CRP metadata, or a PT-BR validation/error message.
 */
export async function submitCrpVerificationAction(
  input: CrpSubmissionInput,
): Promise<ActionResult<CrpVerificationResultDTO>> {
  const profCheck = await requireCrpSubmissionActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  const rate = checkRateLimit(`crp-submit:${userId}`, {
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message:
        "Muitas tentativas de envio do CRP em sequência. Aguarde alguns minutos e tente novamente.",
    };
  }

  const parsed = crpSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise o código de CRP informado.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const { result, bookingSlug } = await submitCrpVerificationForUser({
      userId,
      isRejectedResubmission: profCheck.isRejectedResubmission,
      data: parsed.data,
    });

    if (result.success) {
      revalidatePath("/divulgacao");
      revalidatePath("/psicologos");
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
      revalidatePath("/perfil");
      revalidatePath("/fiscal");
      revalidatePath("/crp-em-analise");
      if (bookingSlug) {
        revalidatePath(`/agendar/${bookingSlug}`);
      }
    }
    return result;
  } catch (error) {
    logSafeError("submitCrpVerificationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível enviar os dados do seu CRP agora. Tente novamente em instantes.",
      ),
    };
  }
}
