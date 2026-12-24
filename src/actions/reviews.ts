"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { checkRateLimit } from "@/shared/security/rate-limit";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  reviewInputSchema,
  type AppointmentReviewDTO,
  type ProfessionalReviewsSummaryDTO,
  type ReviewInput,
} from "@/modules/reviews/domain/reviews";
import {
  getPublicReviewsBySlug,
  upsertAppointmentReviewForUser,
} from "@/modules/reviews/application/reviews.application";

/**
 * Creates or updates a verified patient review (0-5 stars + optional comment) for a past appointment.
 * Enforces strict server-side checks:
 * 1. Authenticated user must be the patient linked to that appointment.
 * 2. Cannot review oneself.
 * 3. Only allowed after the scheduled appointment window has passed (whether it occurred or not).
 */
export async function upsertAppointmentReviewAction(
  input: ReviewInput,
): Promise<ActionResult<AppointmentReviewDTO>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return {
      success: false,
      message: "Sessão expirada. Faça login novamente para avaliar.",
    };
  }

  const rate = checkRateLimit(`review-submit:${userId}`, {
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message:
        "Muitas avaliações enviadas em sequência. Aguarde alguns minutos e tente novamente.",
    };
  }

  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ?? "Revise os dados da sua avaliação.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const { result, bookingSlug } = await upsertAppointmentReviewForUser(
      userId,
      parsed.data,
    );
    if (result.success) {
      revalidatePath("/consultas");
      revalidatePath("/psicologos");
      if (bookingSlug) {
        revalidatePath(`/agendar/${bookingSlug}`);
      }
    }
    return result;
  } catch (error) {
    logSafeError("upsertAppointmentReviewAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar sua avaliação agora.",
      ),
    };
  }
}

/**
 * Fetches verified public reviews and aggregated stats for a psychologist by their booking slug.
 */
export async function getPublicReviewsByBookingSlug(
  slug: string,
): Promise<ProfessionalReviewsSummaryDTO> {
  return getPublicReviewsBySlug(slug);
}
