"use server";

import { logSafeError } from "@/lib/log-safe-error";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription, isUltraSubscription } from "@/lib/billing";
import { isAdminEmail } from "@/lib/admin-auth";
import {
  canAccessProfessionalWorkspace,
  explainProfessionalWorkspaceDenial,
  isAdminAccount,
  type ProfessionalWorkspaceDenial,
} from "@/lib/professional-access";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import {
  DIRECTORY_MODALITIES,
  type DirectoryModality,
} from "@/lib/directory-utils";
import {
  professionalProfileUpdateSchema,
  profileUpdateSchema,
  type ProfessionalProfileUpdateInput,
  type ProfileUpdateInput,
} from "@/lib/profile-utils";
import type { ActionResult } from "@/actions/auth";

export interface ProfileHubDTO {
  id: string;
  name: string;
  email: string;
  image: string | null;
  isAdmin: boolean;
  canAccessProfessional: boolean;
  professionalDenial: ProfessionalWorkspaceDenial | null;
  isPro: boolean;
  isUltra: boolean;
  bookingEnabled: boolean;
  bookingSlug: string | null;
  directoryListed: boolean;
  professionalTitle: string;
  professionalRegistry: string | null;
  defaultBookingPriceCents: number | null;
  bookingDescription: string;
  modality: DirectoryModality;
  approach: string;
  city: string;
  state: string;
  specialties: string[];
  googleCalendarConnected: boolean;
  whatsappRemindersEnabled: boolean;
}

/**
 * Reads the signed-in professional's profile hub data.
 *
 * @returns The profile data, or `null` when there is no session or user.
 */
export async function getProfileForCurrentUser(): Promise<ProfileHubDTO | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      role: true,
      subscription: true,
      scheduleConfig: {
        select: {
          bookingEnabled: true,
          bookingSlug: true,
          directoryListed: true,
          crpCode: true,
          crpVerificationStatus: true,
          professionalTitle: true,
          professionalRegistry: true,
          defaultBookingPriceCents: true,
          bookingDescription: true,
          modality: true,
          approach: true,
          city: true,
          state: true,
          specialties: true,
          whatsappRemindersEnabled: true,
        },
      },
      googleCalendar: {
        select: {
          syncEnabled: true,
        },
      },
    },
  });

  if (!user) return null;

  const rawModality = user.scheduleConfig?.modality ?? "";
  const modality = (
    (DIRECTORY_MODALITIES as readonly string[]).includes(rawModality)
      ? rawModality
      : "ONLINE"
  ) as DirectoryModality;

  const isAdmin = isAdminAccount({ role: user.role, isAdmin: isAdminEmail(user.email) });
  const professionalAccessInput = {
    role: user.role,
    isAdmin,
    crpCode: user.scheduleConfig?.crpCode,
    professionalRegistry: user.scheduleConfig?.professionalRegistry,
    crpVerificationStatus: user.scheduleConfig?.crpVerificationStatus,
  };
  const canAccessProfessional = canAccessProfessionalWorkspace(professionalAccessInput);
  const professionalDenial = explainProfessionalWorkspaceDenial(professionalAccessInput);

  return {
    id: user.id,
    name: user.name ?? "",
    email: user.email,
    image: user.image ?? null,
    isAdmin,
    canAccessProfessional,
    professionalDenial,
    isPro: isAdmin || isProSubscription(user.subscription),
    isUltra: isAdmin || isUltraSubscription(user.subscription),
    bookingEnabled: Boolean(user.scheduleConfig?.bookingEnabled),
    bookingSlug: user.scheduleConfig?.bookingSlug ?? null,
    directoryListed: Boolean(user.scheduleConfig?.directoryListed),
    professionalTitle: user.scheduleConfig?.professionalTitle ?? "",
    professionalRegistry: user.scheduleConfig?.professionalRegistry ?? null,
    defaultBookingPriceCents: user.scheduleConfig?.defaultBookingPriceCents ?? null,
    bookingDescription: user.scheduleConfig?.bookingDescription ?? "",
    modality,
    approach: user.scheduleConfig?.approach ?? "",
    city: user.scheduleConfig?.city ?? "",
    state: user.scheduleConfig?.state ?? "",
    specialties: user.scheduleConfig?.specialties ?? [],
    googleCalendarConnected: Boolean(user.googleCalendar?.syncEnabled),
    whatsappRemindersEnabled: Boolean(user.scheduleConfig?.whatsappRemindersEnabled),
  };
}

/**
 * Updates the signed-in professional's display name and avatar.
 *
 * @param input - The validated name and avatar value.
 * @returns The saved name and avatar on success, or a PT-BR failure message.
 */
export async function updateProfileAction(
  input: ProfileUpdateInput
): Promise<ActionResult<{ name: string; image: string | null }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados do seu perfil.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        name: parsed.data.name,
        image: parsed.data.image,
      },
      select: {
        name: true,
        image: true,
        scheduleConfig: {
          select: {
            bookingSlug: true,
          },
        },
      },
    });

    revalidatePath("/perfil");
    revalidatePath("/painel");
    revalidatePath("/psicologos");
    revalidatePath("/divulgacao");
    if (updated.scheduleConfig?.bookingSlug) {
      revalidatePath(`/agendar/${updated.scheduleConfig.bookingSlug}`);
    }

    return {
      success: true,
      message: "Perfil atualizado com sucesso!",
      data: {
        name: updated.name ?? parsed.data.name,
        image: updated.image ?? null,
      },
    };
  } catch (error) {
    logSafeError("updateProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seu perfil agora."
      ),
    };
  }
}

/**
 * Updates the signed-in professional's public profile details.
 *
 * @param input - The validated professional fields, such as title, registry, and specialties.
 * @returns A PT-BR success or failure message.
 */
export async function updateProfessionalProfileAction(
  input: ProfessionalProfileUpdateInput
): Promise<ActionResult> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

  const parsed = professionalProfileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ??
        "Revise os dados profissionais informados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const data = {
      professionalTitle: parsed.data.professionalTitle || null,
      professionalRegistry: parsed.data.professionalRegistry || null,
      defaultBookingPriceCents: parsed.data.defaultBookingPriceCents ?? null,
      modality: parsed.data.modality,
      approach: parsed.data.approach || null,
      city: parsed.data.city || null,
      state: parsed.data.state || null,
      bookingDescription: parsed.data.bookingDescription || null,
      specialties: parsed.data.specialties,
    };

    const updated = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        ...data,
      },
      update: data,
      select: {
        bookingSlug: true,
      },
    });

    revalidatePath("/perfil");
    revalidatePath("/psicologos");
    revalidatePath("/divulgacao");
    revalidatePath("/fiscal");
    if (updated.bookingSlug) {
      revalidatePath(`/agendar/${updated.bookingSlug}`);
    }

    return {
      success: true,
      message: "Dados profissionais atualizados com sucesso!",
    };
  } catch (error) {
    logSafeError("updateProfessionalProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seus dados profissionais agora."
      ),
    };
  }
}
