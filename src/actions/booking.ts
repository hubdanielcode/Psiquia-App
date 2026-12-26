"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/shared/database";
import { requireProfessionalActionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import type { BookingAndFiscalProfileDTO } from "@/shared/contracts/booking.dto";
import {
  checkDistributedRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
} from "@/shared/security/rate-limit";
import { pixSettingsSchema } from "@/modules/billing/domain/pix-brcode";
import { normalizeBookingSlug } from "@/modules/booking/domain/booking-utils";
import { bookingAndFiscalProfileSchema, publicBookingRequestSchema } from "@/modules/booking/presentation/schemas/booking.schema";
import { isValidFullName } from "@/shared/validation/masks-and-regex";
import {
  getBookingAndFiscalProfileForUser,
  getEmptyBookingProfile,
  updateBookingAndFiscalProfileForUser,
} from "@/modules/booking/application/booking-profile.application";
import {
  createPublicBookingForUser,
  getPublicBookingPageBySlug,
  recordPublicProfileViewBySlug,
  type PublicBookingConfirmationDTO,
  type PublicBookingPageDTO,
} from "@/modules/booking/application/public-booking.application";

export type {
  BookingAndFiscalProfileDTO,
  PublicBookingConfirmationDTO,
  PublicBookingPageDTO,
};

/**
 * Reads the signed-in professional's booking and fiscal profile for the settings page.
 */
export async function getBookingAndFiscalProfileForCurrentUser(): Promise<BookingAndFiscalProfileDTO> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return getEmptyBookingProfile();
  }
  return getBookingAndFiscalProfileForUser(userId);
}

/**
 * Saves the professional's booking and fiscal profile after validation.
 */
export async function updateBookingAndFiscalProfileAction(
  input: BookingAndFiscalProfileDTO,
): Promise<ActionResult<BookingAndFiscalProfileDTO>> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = bookingAndFiscalProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados informados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const parsedPix = pixSettingsSchema.safeParse({
    pixKey: input.pixKey ?? null,
    pixReceiverName: input.pixReceiverName ?? null,
    pixCity: input.pixCity ?? null,
  });
  if (!parsedPix.success) {
    return {
      success: false,
      message:
        parsedPix.error.issues[0]?.message ?? "Revise os dados da chave Pix.",
      fieldErrors: parsedPix.error.flatten().fieldErrors,
    };
  }

  try {
    const result = await updateBookingAndFiscalProfileForUser({
      userId: profCheck.userId,
      isAdmin: profCheck.isAdmin,
      data: parsed.data,
      pix: parsedPix.data,
      pixFieldsProvided: {
        pixKey: input.pixKey !== undefined,
        pixReceiverName: input.pixReceiverName !== undefined,
        pixCity: input.pixCity !== undefined,
      },
    });

    if (result.success) {
      revalidatePath("/painel");
      revalidatePath("/fiscal");
      if (result.data?.bookingSlug) {
        revalidatePath(`/agendar/${result.data.bookingSlug}`);
      }
    }
    return result;
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : null;
    if (code === "P2002") {
      return {
        success: false,
        message: "Esse link personalizado já está em uso. Escolha outro nome.",
        fieldErrors: { bookingSlug: ["Esse link já está em uso."] },
      };
    }

    logSafeError("updateBookingAndFiscalProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar suas configurações agora.",
      ),
    };
  }
}

/**
 * Loads the public booking page for a slug, with rate limiting and available slots.
 */
export async function getPublicBookingPageData(
  rawSlug: string,
): Promise<PublicBookingPageDTO | null> {
  const slug = normalizeBookingSlug(rawSlug);
  if (!slug) return null;

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(
    `public-booking-page:${ip}:${slug}`,
    {
      limit: 60,
      windowMs: 15 * 60_000,
    },
  );
  if (!rate.allowed) return null;

  return getPublicBookingPageBySlug(slug);
}

/**
 * Increments the public profile view counter as best-effort analytics.
 */
export async function recordPublicProfileView(slug: string): Promise<void> {
  const normalized = normalizeBookingSlug(slug);
  if (!normalized) return;

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(
    `public-profile-view:${ip}:${normalized}`,
    {
      limit: 30,
      windowMs: 60 * 60_000,
    },
  );
  if (!rate.allowed) return;

  await recordPublicProfileViewBySlug(normalized);
}

/**
 * Creates a booking from the public page, with rate limiting, slot checks, and lead capture.
 */
export async function createPublicBookingAction(input: {
  slug: string;
  name?: string;
  phone: string;
  cpf?: string | null;
  dateFormatted: string;
  hour: number;
  minute?: number;
  notes?: string | null;
  source?: string | null;
}): Promise<ActionResult<PublicBookingConfirmationDTO>> {
  const session = await auth();
  const bookingUserId = session?.user?.id;
  if (!bookingUserId) {
    return {
      success: false,
      message: "Faça login ou crie sua conta gratuita para confirmar o agendamento.",
    };
  }

  const bookingUser = await prisma.user.findUnique({
    where: { id: bookingUserId },
    select: { id: true, name: true, email: true },
  });

  const verifiedFullName = bookingUser?.name?.trim() ?? "";
  if (!bookingUser || !isValidFullName(verifiedFullName)) {
    return {
      success: false,
      message:
        "Complete seu nome e sobrenome válidos no seu perfil antes de agendar a consulta.",
    };
  }

  // Always enforce the authenticated user's registered full name (ignore client-supplied name).
  const parsed = publicBookingRequestSchema.safeParse({
    ...input,
    name: verifiedFullName,
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revise seus dados para confirmar o agendamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(
    `public-booking:${ip}:${parsed.data.slug}`,
    {
      limit: 10,
      windowMs: 15 * 60_000,
    },
  );
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    const { result, revalidatePaths } = await createPublicBookingForUser({
      bookingUserId,
      bookingUserEmail: bookingUser.email,
      verifiedFullName,
      data: {
        ...parsed.data,
        source: input.source,
      },
    });
    for (const p of revalidatePaths) {
      revalidatePath(p);
    }
    return result;
  } catch (error) {
    logSafeError("createPublicBookingAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível concluir o agendamento agora. Tente novamente em instantes.",
      ),
    };
  }
}
