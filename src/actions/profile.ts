"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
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
  isPro: boolean;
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
      subscription: true,
      scheduleConfig: {
        select: {
          bookingEnabled: true,
          bookingSlug: true,
          directoryListed: true,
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

  return {
    id: user.id,
    name: user.name ?? "",
    email: user.email,
    image: user.image ?? null,
    isPro: isProSubscription(user.subscription),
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

    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/psicologos");
    revalidatePath("/marketing");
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
    console.error("updateProfileAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seu perfil agora."
      ),
    };
  }
}

export async function updateProfessionalProfileAction(
  input: ProfessionalProfileUpdateInput
): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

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

    revalidatePath("/profile");
    revalidatePath("/psicologos");
    revalidatePath("/marketing");
    revalidatePath("/fiscal");
    if (updated.bookingSlug) {
      revalidatePath(`/agendar/${updated.bookingSlug}`);
    }

    return {
      success: true,
      message: "Dados profissionais atualizados com sucesso!",
    };
  } catch (error) {
    console.error("updateProfessionalProfileAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seus dados profissionais agora."
      ),
    };
  }
}
