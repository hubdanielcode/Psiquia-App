"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { isProSubscription } from "@/lib/billing";
import { formatDateDDMMYY } from "@/lib/date-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { getAppBaseUrl } from "@/lib/stripe";
import {
  DEFAULT_COMMISSION_PERCENT,
  DIRECTORY_MODALITIES,
  directoryProfileSchema,
  type DirectoryModality,
  type DirectoryProfessionalCardDTO,
  type DirectoryProfileInput,
} from "@/lib/directory-utils";
import type { ActionResult } from "@/actions/auth";

export interface DirectorySearchFilters {
  q?: string;
  specialty?: string;
  approach?: string;
  modality?: string;
  state?: string;
  maxPriceReais?: number;
}

/**
 * Fetches publicly listed, bookable professionals for `/psicologos`.
 * Never exposes private fields (userId, CPF, email, phone, Pix keys).
 */
export async function getPublicDirectoryProfessionals(
  filters: DirectorySearchFilters = {}
): Promise<DirectoryProfessionalCardDTO[]> {
  const where: Prisma.ClinicScheduleConfigWhereInput = {
    directoryListed: true,
    bookingEnabled: true,
    acceptingNewPatients: true,
    bookingSlug: { not: null },
  };

  const cleanSpecialty = filters.specialty?.trim();
  if (cleanSpecialty && cleanSpecialty !== "ALL") {
    where.specialties = { has: cleanSpecialty };
  }

  const cleanApproach = filters.approach?.trim();
  if (cleanApproach && cleanApproach !== "ALL") {
    where.approach = cleanApproach;
  }

  const cleanModality = filters.modality?.trim().toUpperCase();
  if (
    cleanModality &&
    cleanModality !== "ALL" &&
    (DIRECTORY_MODALITIES as readonly string[]).includes(cleanModality)
  ) {
    if (cleanModality === "ONLINE") {
      where.modality = { in: ["ONLINE", "AMBOS"] };
    } else if (cleanModality === "PRESENCIAL") {
      where.modality = { in: ["PRESENCIAL", "AMBOS"] };
    } else {
      where.modality = "AMBOS";
    }
  }

  const cleanState = filters.state?.trim().toUpperCase();
  if (cleanState && cleanState !== "ALL" && cleanState.length === 2) {
    where.state = cleanState;
  }

  if (
    typeof filters.maxPriceReais === "number" &&
    Number.isFinite(filters.maxPriceReais) &&
    filters.maxPriceReais > 0
  ) {
    where.defaultBookingPriceCents = {
      lte: Math.round(filters.maxPriceReais * 100),
    };
  }

  const cleanQ = filters.q?.trim();
  if (cleanQ && cleanQ.length >= 1) {
    where.OR = [
      { clinicName: { contains: cleanQ, mode: "insensitive" } },
      { professionalTitle: { contains: cleanQ, mode: "insensitive" } },
      { bookingDescription: { contains: cleanQ, mode: "insensitive" } },
      { city: { contains: cleanQ, mode: "insensitive" } },
      { approach: { contains: cleanQ, mode: "insensitive" } },
      { professionalRegistry: { contains: cleanQ, mode: "insensitive" } },
      { user: { name: { contains: cleanQ, mode: "insensitive" } } },
    ];
  }

  const rows = await prisma.clinicScheduleConfig.findMany({
    where,
    include: {
      user: {
        select: {
          name: true,
          image: true,
        },
      },
    },
    orderBy: [{ updated_at: "desc" }],
    take: 60,
  });

  return rows
    .filter((row): row is typeof row & { bookingSlug: string } => Boolean(row.bookingSlug))
    .map((row) => ({
      slug: row.bookingSlug,
      displayName: row.clinicName?.trim() || row.user.name?.trim() || "Psicólogo(a)",
      avatarUrl: row.user.image ?? null,
      professionalTitle: row.professionalTitle ?? null,
      professionalRegistry: row.professionalRegistry ?? null,
      bookingDescription: row.bookingDescription ?? null,
      specialties: row.specialties ?? [],
      approach: row.approach ?? null,
      modality: ((DIRECTORY_MODALITIES as readonly string[]).includes(row.modality)
        ? row.modality
        : "ONLINE") as DirectoryModality,
      city: row.city ?? null,
      state: row.state ?? null,
      slotDurationMinutes: row.slotDurationMinutes,
      defaultBookingPriceCents: row.defaultBookingPriceCents ?? null,
      acceptingNewPatients: row.acceptingNewPatients,
    }));
}

export interface AcquisitionLeadDTO {
  id: string;
  patientName: string;
  appointmentDateFormatted: string;
  source: string;
  sessionPriceCents: number;
  commissionPercent: number;
  commissionCents: number;
  status: string;
  createdAtIso: string;
}

export interface MarketingDashboardDTO {
  isPro: boolean;
  appBaseUrl: string;
  bookingEnabled: boolean;
  bookingSlug: string | null;
  professionalRegistry: string | null;
  defaultBookingPriceCents: number | null;
  directoryListed: boolean;
  commissionOptIn: boolean;
  acceptingNewPatients: boolean;
  specialties: string[];
  approach: string;
  modality: DirectoryModality;
  city: string;
  state: string;
  profileViews: number;
  commissionPercent: number;
  summary: {
    totalLeads: number;
    bookedCount: number;
    completedCount: number;
    totalRevenueCents: number;
    pendingCommissionCents: number;
    paidCommissionCents: number;
  };
  leads: AcquisitionLeadDTO[];
}

export async function getMarketingDashboardForCurrentUser(): Promise<MarketingDashboardDTO> {
  const session = await auth();
  const userId = session?.user?.id;
  const appBaseUrl = getAppBaseUrl();

  const empty: MarketingDashboardDTO = {
    isPro: false,
    appBaseUrl,
    bookingEnabled: false,
    bookingSlug: null,
    professionalRegistry: null,
    defaultBookingPriceCents: null,
    directoryListed: false,
    commissionOptIn: false,
    acceptingNewPatients: true,
    specialties: [],
    approach: "",
    modality: "ONLINE",
    city: "",
    state: "",
    profileViews: 0,
    commissionPercent: DEFAULT_COMMISSION_PERCENT,
    summary: {
      totalLeads: 0,
      bookedCount: 0,
      completedCount: 0,
      totalRevenueCents: 0,
      pendingCommissionCents: 0,
      paidCommissionCents: 0,
    },
    leads: [],
  };

  if (!userId) return empty;

  const [subscription, config, leadRows] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.acquisitionLead.findMany({
      where: { userId },
      include: {
        appointment: {
          select: { name: true, date: true },
        },
        patient: {
          select: { name: true },
        },
      },
      orderBy: { created_at: "desc" },
      take: 100,
    }),
  ]);

  let bookedCount = 0;
  let completedCount = 0;
  let totalRevenueCents = 0;
  let pendingCommissionCents = 0;
  let paidCommissionCents = 0;

  const leads: AcquisitionLeadDTO[] = leadRows.map((row) => {
    if (row.status === "BOOKED") {
      bookedCount += 1;
    } else if (row.status === "COMPLETED" || row.status === "INVOICED") {
      completedCount += 1;
      totalRevenueCents += row.sessionPriceCents;
      pendingCommissionCents += row.commissionCents;
    } else if (row.status === "PAID") {
      completedCount += 1;
      totalRevenueCents += row.sessionPriceCents;
      paidCommissionCents += row.commissionCents;
    }

    return {
      id: row.id,
      patientName: row.patient?.name || row.appointment?.name || "Paciente",
      appointmentDateFormatted: row.appointment?.date
        ? formatDateDDMMYY(row.appointment.date)
        : formatDateDDMMYY(row.created_at),
      source: row.source,
      sessionPriceCents: row.sessionPriceCents,
      commissionPercent: row.commissionPercent,
      commissionCents: row.commissionCents,
      status: row.status,
      createdAtIso: row.created_at.toISOString(),
    };
  });

  const modality = ((DIRECTORY_MODALITIES as readonly string[]).includes(
    config?.modality ?? ""
  )
    ? config?.modality
    : "ONLINE") as DirectoryModality;

  return {
    isPro: isProSubscription(subscription),
    appBaseUrl,
    bookingEnabled: config?.bookingEnabled ?? false,
    bookingSlug: config?.bookingSlug ?? null,
    professionalRegistry: config?.professionalRegistry ?? null,
    defaultBookingPriceCents: config?.defaultBookingPriceCents ?? null,
    directoryListed: config?.directoryListed ?? false,
    commissionOptIn: config?.commissionOptIn ?? false,
    acceptingNewPatients: config?.acceptingNewPatients ?? true,
    specialties: config?.specialties ?? [],
    approach: config?.approach ?? "",
    modality,
    city: config?.city ?? "",
    state: config?.state ?? "",
    profileViews: config?.profileViews ?? 0,
    commissionPercent: DEFAULT_COMMISSION_PERCENT,
    summary: {
      totalLeads: leads.length,
      bookedCount,
      completedCount,
      totalRevenueCents,
      pendingCommissionCents,
      paidCommissionCents,
    },
    leads,
  };
}

export async function updateDirectoryProfileAction(
  input: DirectoryProfileInput
): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = directoryProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados do perfil no diretório.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const existing = await prisma.clinicScheduleConfig.findUnique({
      where: { userId },
      select: { bookingSlug: true, bookingEnabled: true },
    });

    if (parsed.data.directoryListed && (!existing?.bookingEnabled || !existing?.bookingSlug)) {
      return {
        success: false,
        message:
          "Ative primeiro sua agenda online em Recibos e Link Público antes de publicar seu perfil na Vitrine.",
      };
    }

    const updated = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        directoryListed: parsed.data.directoryListed,
        commissionOptIn: parsed.data.commissionOptIn,
        acceptingNewPatients: parsed.data.acceptingNewPatients,
        specialties: parsed.data.specialties,
        approach: parsed.data.approach || null,
        modality: parsed.data.modality,
        city: parsed.data.city || null,
        state: parsed.data.state || null,
      },
      update: {
        directoryListed: parsed.data.directoryListed,
        commissionOptIn: parsed.data.commissionOptIn,
        acceptingNewPatients: parsed.data.acceptingNewPatients,
        specialties: parsed.data.specialties,
        approach: parsed.data.approach || null,
        modality: parsed.data.modality,
        city: parsed.data.city || null,
        state: parsed.data.state || null,
      },
      select: { bookingSlug: true },
    });

    revalidatePath("/marketing");
    revalidatePath("/psicologos");
    if (updated.bookingSlug) {
      revalidatePath(`/agendar/${updated.bookingSlug}`);
    }

    return {
      success: true,
      message: parsed.data.directoryListed
        ? "Perfil salvo e publicado na Vitrine de Psicólogos!"
        : "Suas preferências de divulgação foram salvas.",
    };
  } catch (error) {
    console.error("updateDirectoryProfileAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seu perfil no diretório agora."
      ),
    };
  }
}
