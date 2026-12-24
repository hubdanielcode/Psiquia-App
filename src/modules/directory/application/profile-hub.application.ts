import { prisma } from "@/shared/database/prisma";
import { isProSubscription, isUltraSubscription } from "@/modules/billing/domain/billing";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import {
  canAccessProfessionalWorkspace,
  explainProfessionalWorkspaceDenial,
  isAdminAccount,
  type ProfessionalWorkspaceDenial,
} from "@/modules/authentication/domain/professional-access";
import { DIRECTORY_MODALITIES, type DirectoryModality } from "@/modules/directory/domain/directory-utils";
import type {
  ProfessionalProfileUpdateInput,
  ProfileUpdateInput,
} from "@/modules/directory/domain/profile-utils";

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

export async function getProfileHubForUser(userId: string): Promise<ProfileHubDTO | null> {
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

export async function updateUserProfileRecord(
  userId: string,
  data: ProfileUpdateInput
): Promise<{ name: string; image: string | null; bookingSlug: string | null }> {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      name: data.name,
      image: data.image,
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

  return {
    name: updated.name ?? data.name,
    image: updated.image ?? null,
    bookingSlug: updated.scheduleConfig?.bookingSlug ?? null,
  };
}

export async function updateProfessionalProfileRecord(
  userId: string,
  input: ProfessionalProfileUpdateInput
): Promise<{ bookingSlug: string | null }> {
  const data = {
    professionalTitle: input.professionalTitle || null,
    professionalRegistry: input.professionalRegistry || null,
    defaultBookingPriceCents: input.defaultBookingPriceCents ?? null,
    modality: input.modality,
    approach: input.approach || null,
    city: input.city || null,
    state: input.state || null,
    bookingDescription: input.bookingDescription || null,
    specialties: input.specialties,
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

  return { bookingSlug: updated.bookingSlug ?? null };
}
