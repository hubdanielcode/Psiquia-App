"use server";

import { logSafeError } from "@/lib/log-safe-error";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  getCurrentUserAccessContext,
  requireCrpSubmissionActionContext,
  requireProfessionalActionContext,
} from "@/lib/professional-access.server";
import { isAdminEmail, parseAdminEmails } from "@/lib/admin-auth";
import { isAdminAccount } from "@/lib/professional-access";
import type { Prisma } from "@/generated/prisma/client";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
  isProSubscription,
  isUltraSubscription,
} from "@/lib/billing";
import { formatDateDDMMYY } from "@/lib/date-utils";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { getAppBaseUrl } from "@/lib/stripe";
import { checkRateLimit, getClientIpFromHeaders } from "@/lib/rate-limit";
import {
  DEFAULT_COMMISSION_PERCENT,
  DIRECTORY_MODALITIES,
  directoryProfileSchema,
  isPublicDirectoryEntryEligible,
  type DirectoryModality,
  type DirectoryProfessionalCardDTO,
  type DirectoryProfileInput,
} from "@/lib/directory-utils";
import {
  canPublishToDirectory,
  crpSubmissionSchema,
  formatCrpRegistryLabel,
  sanitizeCrpDocumentFileName,
  validateCrpDocumentDataUrl,
  type CrpDocumentMimeType,
  type CrpSubmissionInput,
  type CrpVerificationStatus,
} from "@/lib/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/lib/crp-ai-check";
import { isCrpAi1Enabled } from "@/lib/gemini-env";
import { isCrpAi2Enabled } from "@/lib/anthropic-env";
import { isStripeConnectReady } from "@/lib/stripe-connect-utils";
import { resolveNextDirectoryListedAt } from "@/lib/vitrine-commission";
import type { ActionResult } from "@/actions/auth";

export interface DirectorySearchFilters {
  q?: string;
  specialty?: string;
  approach?: string;
  modality?: string;
  state?: string;
  city?: string;
  maxPriceReais?: number;
}

/**
 * Fetches publicly listed, bookable professionals for `/psicologos`.
 * Never exposes private fields (`userId`, CPF, email, phone, or Pix keys).
 *
 * @param filters - Optional specialty, modality, state, search query, and maximum price filters.
 * @returns Array of sanitized {@link DirectoryProfessionalCardDTO} cards (or empty array if rate-limited).
 */
export async function getPublicDirectoryProfessionals(
  filters: DirectorySearchFilters = {}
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

  const adminEmailsList = [...parseAdminEmails(process.env.ADMIN_EMAILS)];
  const andClauses: Prisma.ClinicScheduleConfigWhereInput[] = [
    {
      OR: [
        {
          OR: [
            { crpCode: { not: null } },
            { professionalRegistry: { not: null } },
          ],
          crpVerificationStatus: "VERIFIED",
          user: {
            subscription: {
              status: { in: ["ACTIVE", "TRIALING"] },
            },
          },
        },
        {
          user: {
            OR: [
              { role: "ADMIN" },
              ...(adminEmailsList.length > 0
                ? [{ email: { in: adminEmailsList, mode: "insensitive" as const } }]
                : []),
            ],
          },
        },
      ],
    },
  ];

  const where: Prisma.ClinicScheduleConfigWhereInput = {
    directoryListed: true,
    commissionOptIn: true,
    stripeConnectAccountId: { not: null },
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
    bookingEnabled: true,
    acceptingNewPatients: true,
    bookingSlug: { not: null },
    AND: andClauses,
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

  const cleanCity = filters.city?.trim();
  if (cleanCity && cleanCity.toUpperCase() !== "ALL") {
    where.city = { equals: cleanCity, mode: "insensitive" };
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
    andClauses.push({
      OR: [
        { clinicName: { contains: cleanQ, mode: "insensitive" } },
        { professionalTitle: { contains: cleanQ, mode: "insensitive" } },
        { bookingDescription: { contains: cleanQ, mode: "insensitive" } },
        { city: { contains: cleanQ, mode: "insensitive" } },
        { approach: { contains: cleanQ, mode: "insensitive" } },
        { professionalRegistry: { contains: cleanQ, mode: "insensitive" } },
        { crpCode: { contains: cleanQ, mode: "insensitive" } },
        { user: { name: { contains: cleanQ, mode: "insensitive" } } },
      ],
    });
  }

  const rows = await prisma.clinicScheduleConfig.findMany({
    where,
    select: {
      userId: true,
      directoryListed: true,
      commissionOptIn: true,
      stripeConnectAccountId: true,
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      bookingEnabled: true,
      bookingSlug: true,
      clinicName: true,
      professionalTitle: true,
      professionalRegistry: true,
      crpCode: true,
      crpVerificationStatus: true,
      bookingDescription: true,
      specialties: true,
      approach: true,
      modality: true,
      city: true,
      state: true,
      slotDurationMinutes: true,
      defaultBookingPriceCents: true,
      acceptingNewPatients: true,
      user: {
        select: {
          name: true,
          email: true,
          role: true,
          image: true,
          subscription: {
            select: {
              plan: true,
              status: true,
              currentPeriodEnd: true,
            },
          },
        },
      },
    },
    orderBy: [{ updated_at: "desc" }],
    take: 60,
  });

  const validRows = rows
    .filter((row): row is typeof row & { bookingSlug: string } => {
      const ownerIsAdmin = isAdminAccount({
        role: row.user.role,
        isAdmin: isAdminEmail(row.user.email),
      });
      return isPublicDirectoryEntryEligible({
        directoryListed: row.directoryListed,
        commissionOptIn: Boolean(row.commissionOptIn),
        stripeConnectReady: isStripeConnectReady(row),
        bookingEnabled: row.bookingEnabled,
        acceptingNewPatients: row.acceptingNewPatients,
        bookingSlug: row.bookingSlug,
        crpVerificationStatus: row.crpVerificationStatus,
        crpCode: row.crpCode,
        professionalRegistry: row.professionalRegistry,
        isOwnerAdmin: ownerIsAdmin,
        hasActiveProSubscription: isProSubscription(row.user.subscription),
      });
    })
    .sort((a, b) => {
      const aUltra =
        isAdminAccount({ role: a.user.role, isAdmin: isAdminEmail(a.user.email) }) ||
        isUltraSubscription(a.user.subscription)
          ? 1
          : 0;
      const bUltra =
        isAdminAccount({ role: b.user.role, isAdmin: isAdminEmail(b.user.email) }) ||
        isUltraSubscription(b.user.subscription)
          ? 1
          : 0;
      return bUltra - aUltra;
    });

  const userIds = validRows.map((row) => row.userId);
  const ratingStatsMap = new Map<string, { averageRating: number | null; reviewCount: number }>();

  if (userIds.length > 0) {
    try {
      const grouped = await prisma.professionalReview.groupBy({
        by: ["professionalUserId"],
        where: { professionalUserId: { in: userIds } },
        _avg: { rating: true },
        _count: { rating: true },
      });
      for (const item of grouped) {
        const avg =
          typeof item._avg.rating === "number"
            ? Math.round(item._avg.rating * 10) / 10
            : null;
        ratingStatsMap.set(item.professionalUserId, {
          averageRating: avg,
          reviewCount: item._count.rating,
        });
      }
    } catch (error) {
      logSafeError("getPublicDirectoryProfessionals.reviews", error);
    }
  }

  return validRows.map((row) => {
    const ratingStats = ratingStatsMap.get(row.userId);
    return {
      slug: row.bookingSlug,
      displayName: row.clinicName?.trim() || row.user.name?.trim() || "Psicólogo(a)",
      avatarUrl: row.user.image ?? null,
      professionalTitle: row.professionalTitle ?? null,
      professionalRegistry: row.crpCode
        ? formatCrpRegistryLabel(row.crpCode)
        : row.professionalRegistry?.trim() || null,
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
      averageRating: ratingStats?.averageRating ?? null,
      reviewCount: ratingStats?.reviewCount ?? 0,
    };
  });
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
  isUltra: boolean;
  appBaseUrl: string;
  bookingEnabled: boolean;
  bookingSlug: string | null;
  professionalRegistry: string | null;
  crpCode: string | null;
  hasCrpDocument: boolean;
  crpDocumentName: string | null;
  crpVerificationStatus: CrpVerificationStatus;
  crpRejectionReason: string | null;
  crpSubmittedAtIso: string | null;
  defaultBookingPriceCents: number | null;
  directoryListed: boolean;
  commissionOptIn: boolean;
  stripeConnectAccountId: string | null;
  stripeConnectOnboardingComplete: boolean;
  stripeConnectChargesEnabled: boolean;
  stripeConnectPayoutsEnabled: boolean;
  stripeConnectReady: boolean;
  stripeConfigured: boolean;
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

/**
 * Builds the marketing dashboard data for the signed-in professional, including leads and commission totals.
 *
 * @returns The dashboard data, or an empty dashboard when there is no session.
 */
export async function getMarketingDashboardForCurrentUser(): Promise<MarketingDashboardDTO> {
  const session = await auth();
  const userId = session?.user?.id;
  const appBaseUrl = getAppBaseUrl();

  const empty: MarketingDashboardDTO = {
    isPro: false,
    isUltra: false,
    appBaseUrl,
    bookingEnabled: false,
    bookingSlug: null,
    professionalRegistry: null,
    crpCode: null,
    hasCrpDocument: false,
    crpDocumentName: null,
    crpVerificationStatus: "UNSUBMITTED",
    crpRejectionReason: null,
    crpSubmittedAtIso: null,
    defaultBookingPriceCents: null,
    directoryListed: false,
    commissionOptIn: false,
    stripeConnectAccountId: null,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    stripeConnectReady: false,
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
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

  const crpVerificationStatus = (
    config?.crpVerificationStatus === "SUBMITTED" ||
    config?.crpVerificationStatus === "VERIFIED" ||
    config?.crpVerificationStatus === "REJECTED"
      ? config.crpVerificationStatus
      : "UNSUBMITTED"
  ) as CrpVerificationStatus;

  const access = await getCurrentUserAccessContext();
  const isUltra = Boolean(access?.isAdmin) || isUltraSubscription(subscription);
  return {
    isPro: Boolean(access?.isAdmin) || isProSubscription(subscription),
    isUltra,
    appBaseUrl,
    bookingEnabled: config?.bookingEnabled ?? false,
    bookingSlug: config?.bookingSlug ?? null,
    professionalRegistry: config?.professionalRegistry ?? null,
    crpCode: config?.crpCode ?? null,
    hasCrpDocument: Boolean(config?.crpDocumentData),
    crpDocumentName: config?.crpDocumentName ?? null,
    crpVerificationStatus,
    crpRejectionReason: config?.crpRejectionReason ?? null,
    crpSubmittedAtIso: config?.crpSubmittedAt ? config.crpSubmittedAt.toISOString() : null,
    defaultBookingPriceCents: config?.defaultBookingPriceCents ?? null,
    directoryListed: config?.directoryListed ?? false,
    commissionOptIn: config?.commissionOptIn ?? false,
    stripeConnectAccountId: config?.stripeConnectAccountId ?? null,
    stripeConnectOnboardingComplete: Boolean(config?.stripeConnectOnboardingComplete),
    stripeConnectChargesEnabled: Boolean(config?.stripeConnectChargesEnabled),
    stripeConnectPayoutsEnabled: Boolean(config?.stripeConnectPayoutsEnabled),
    stripeConnectReady: isStripeConnectReady(config),
    stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    acceptingNewPatients: config?.acceptingNewPatients ?? true,
    specialties: config?.specialties ?? [],
    approach: config?.approach ?? "",
    modality,
    city: config?.city ?? "",
    state: config?.state ?? "",
    profileViews: config?.profileViews ?? 0,
    commissionPercent: isUltra ? ULTRA_MARKETPLACE_COMMISSION_PERCENT : getMarketplaceCommissionPercent(subscription),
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

/**
 * Saves the professional's public directory profile after validation.
 *
 * @param input - The directory fields submitted by the settings form.
 * @returns A PT-BR success or failure message.
 */
export async function updateDirectoryProfileAction(
  input: DirectoryProfileInput
): Promise<ActionResult> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }
  const userId = profCheck.userId;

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
      select: {
        bookingSlug: true,
        bookingEnabled: true,
        directoryListedAt: true,
        commissionOptIn: true,
        crpCode: true,
        crpDocumentData: true,
        crpVerificationStatus: true,
        stripeConnectAccountId: true,
        stripeConnectChargesEnabled: true,
        stripeConnectPayoutsEnabled: true,
        user: {
          select: {
            subscription: {
              select: { plan: true, status: true, currentPeriodEnd: true },
            },
          },
        },
      },
    });

    if (parsed.data.directoryListed) {
      if (!parsed.data.commissionOptIn) {
        return {
          success: false,
          message:
            "Para publicar seu perfil na Vitrine de Psicólogos, é obrigatório aceitar os termos de comissão da Vitrine.",
        };
      }

      if (!isStripeConnectReady(existing)) {
        return {
          success: false,
          message:
            "Conecte e conclua sua conta bancária (Stripe Connect) antes de publicar na Vitrine.",
        };
      }
    }

    if (parsed.data.directoryListed) {
      if (profCheck.isAdmin) {
        if (!existing?.bookingEnabled || !existing?.bookingSlug) {
          return {
            success: false,
            message:
              "Ative seu link de agendamento online em Fiscal & Link antes de publicar na Vitrine.",
          };
        }
      } else {
        const eligibility = canPublishToDirectory({
          bookingEnabled: Boolean(existing?.bookingEnabled),
          bookingSlug: existing?.bookingSlug ?? null,
          crpCode: existing?.crpCode ?? null,
          hasCrpDocument: Boolean(existing?.crpDocumentData),
          crpVerificationStatus: existing?.crpVerificationStatus ?? "UNSUBMITTED",
        });

        if (!eligibility.allowed) {
          return {
            success: false,
            message: eligibility.reason,
          };
        }
      }
    }

    const nextDirectoryListedAt = resolveNextDirectoryListedAt(
      existing?.directoryListedAt,
      parsed.data.directoryListed
    );

    const isNewCommissionAcceptance =
      parsed.data.commissionOptIn && !existing?.commissionOptIn;
    let acceptanceAudit:
      | { commissionAcceptedPercent: number; commissionAcceptedAt: Date }
      | undefined;

    if (isNewCommissionAcceptance) {
      const subscription = profCheck.isAdmin
        ? null
        : existing
          ? (existing.user?.subscription ?? null)
          : await prisma.subscription.findUnique({
              where: { userId },
              select: { plan: true, status: true, currentPeriodEnd: true },
            });
      const effectiveCommissionPercent = profCheck.isAdmin
        ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
        : getMarketplaceCommissionPercent(subscription);
      acceptanceAudit = {
        commissionAcceptedPercent: effectiveCommissionPercent,
        commissionAcceptedAt: new Date(),
      };
    }

    const updated = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        directoryListed: parsed.data.directoryListed,
        directoryListedAt: nextDirectoryListedAt,
        commissionOptIn: parsed.data.commissionOptIn,
        ...(acceptanceAudit ?? {}),
        acceptingNewPatients: parsed.data.acceptingNewPatients,
        specialties: parsed.data.specialties,
        approach: parsed.data.approach || null,
        modality: parsed.data.modality,
        city: parsed.data.city || null,
        state: parsed.data.state || null,
      },
      update: {
        directoryListed: parsed.data.directoryListed,
        ...(parsed.data.directoryListed && !existing?.directoryListedAt
          ? { directoryListedAt: nextDirectoryListedAt }
          : {}),
        commissionOptIn: parsed.data.commissionOptIn,
        ...(acceptanceAudit ?? {}),
        acceptingNewPatients: parsed.data.acceptingNewPatients,
        specialties: parsed.data.specialties,
        approach: parsed.data.approach || null,
        modality: parsed.data.modality,
        city: parsed.data.city || null,
        state: parsed.data.state || null,
      },
      select: { bookingSlug: true },
    });

    revalidatePath("/divulgacao");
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
    logSafeError("updateDirectoryProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seu perfil no diretório agora."
      ),
    };
  }
}

export interface CrpVerificationResultDTO {
  crpCode: string;
  crpDocumentName: string | null;
  crpVerificationStatus: CrpVerificationStatus;
  crpSubmittedAtIso: string;
}

/**
 * Saves and validates the authenticated psychologist's CRP registration code and official CRP document
 * (JPG, PNG, WebP, or PDF up to 2 MB), unlocking publication on the public `/psicologos` directory.
 *
 * @param input - CRP code and optional base64 document payload + filename.
 * @returns {@link ActionResult} containing the normalized CRP metadata, or a PT-BR validation/error message.
 */
export async function submitCrpVerificationAction(
  input: CrpSubmissionInput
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
      message: "Muitas tentativas de envio do CRP em sequência. Aguarde alguns minutos e tente novamente.",
    };
  }

  const parsed = crpSubmissionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise o código de CRP informado.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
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

    const hasNewDocument = Boolean(parsed.data.documentDataUrl?.trim());
    const hasNewIdentityDocument = Boolean(parsed.data.identityDocumentDataUrl?.trim());
    const isRejectedStatus =
      profCheck.isRejectedResubmission ||
      existing?.crpVerificationStatus?.trim().toUpperCase() === "REJECTED";

    if (isRejectedStatus && !hasNewDocument && !hasNewIdentityDocument) {
      const reason =
        "Anexe pelo menos um novo arquivo (Carteira do CRP ou Documento de Identidade RG/CNH) para reenviar para análise.";
      return {
        success: false,
        message: reason,
        fieldErrors: { documentDataUrl: [reason] },
      };
    }

    let nextDocumentData = existing?.crpDocumentData ?? null;
    let nextDocumentName = existing?.crpDocumentName ?? null;
    let nextDocumentMimeType = existing?.crpDocumentMimeType ?? null;

    if (hasNewDocument) {
      const docCheck = validateCrpDocumentDataUrl(parsed.data.documentDataUrl);
      if (!docCheck.valid) {
        return {
          success: false,
          message: docCheck.reason,
          fieldErrors: { documentDataUrl: [docCheck.reason] },
        };
      }
      nextDocumentData = parsed.data.documentDataUrl!.trim();
      nextDocumentName =
        sanitizeCrpDocumentFileName(parsed.data.documentName) ?? "documento-crp";
      nextDocumentMimeType = docCheck.mimeType;
    }

    let nextIdentityDocumentData = existing?.identityDocumentData ?? null;
    let nextIdentityDocumentName = existing?.identityDocumentName ?? null;
    let nextIdentityDocumentMimeType = existing?.identityDocumentMimeType ?? null;

    if (hasNewIdentityDocument) {
      const idDocCheck = validateCrpDocumentDataUrl(parsed.data.identityDocumentDataUrl);
      if (!idDocCheck.valid) {
        const idReason = idDocCheck.reason.replace(/do CRP/gi, "de identidade");
        return {
          success: false,
          message: idReason,
          fieldErrors: { identityDocumentDataUrl: [idReason] },
        };
      }
      nextIdentityDocumentData = parsed.data.identityDocumentDataUrl!.trim();
      nextIdentityDocumentName =
        sanitizeCrpDocumentFileName(parsed.data.identityDocumentName) ?? "carteira-identidade";
      nextIdentityDocumentMimeType = idDocCheck.mimeType;
    }

    if (!nextDocumentData || !nextDocumentMimeType) {
      const reason =
        "Anexe a foto ou PDF da sua Carteira de Identidade Profissional (CRP) para validar seu registro.";
      return {
        success: false,
        message: reason,
        fieldErrors: { documentDataUrl: [reason] },
      };
    }

    const submittedAt = new Date();
    const formattedRegistry = formatCrpRegistryLabel(parsed.data.crpCode);

    // 1. Persist the CRP submission FIRST so the document is guaranteed to reach /admin even if AI pre-check times out.
    const updated = await prisma.clinicScheduleConfig.upsert({
      where: { userId },
      create: {
        userId,
        crpCode: parsed.data.crpCode,
        professionalRegistry: formattedRegistry,
        crpDocumentData: nextDocumentData,
        crpDocumentName: nextDocumentName,
        crpDocumentMimeType: nextDocumentMimeType,
        identityDocumentData: nextIdentityDocumentData,
        identityDocumentName: nextIdentityDocumentName,
        identityDocumentMimeType: nextIdentityDocumentMimeType,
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
      },
      update: {
        crpCode: parsed.data.crpCode,
        professionalRegistry: formattedRegistry,
        crpDocumentData: nextDocumentData,
        crpDocumentName: nextDocumentName,
        crpDocumentMimeType: nextDocumentMimeType,
        identityDocumentData: nextIdentityDocumentData,
        identityDocumentName: nextIdentityDocumentName,
        identityDocumentMimeType: nextIdentityDocumentMimeType,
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
      },
      select: {
        id: true,
        bookingSlug: true,
      },
    });

    // 2. Run sequential dual-AI validation (when at least one AI is enabled) with a 25s cap so serverless timeouts never lose the uploaded documents.
    if (isCrpAi1Enabled() || isCrpAi2Enabled()) {
      let aiTimeoutId: ReturnType<typeof setTimeout> | undefined;
      try {
        const dualCheck = await Promise.race([
          runDualCrpDocumentAiCheck({
            userId,
            crpDocumentDataUrl: nextDocumentData,
            crpMimeType: nextDocumentMimeType as CrpDocumentMimeType,
            identityDocumentDataUrl: nextIdentityDocumentData,
            identityMimeType: (nextIdentityDocumentMimeType as CrpDocumentMimeType | null) ?? null,
            submittedCrpCode: parsed.data.crpCode,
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
        logSafeError("submitCrpVerificationAction.aiPreCheck", aiError);
      } finally {
        if (aiTimeoutId !== undefined) {
          clearTimeout(aiTimeoutId);
        }
      }
    }

    revalidatePath("/divulgacao");
    revalidatePath("/psicologos");
    revalidatePath("/admin");
    revalidatePath("/admin/crp");
    revalidatePath("/perfil");
    revalidatePath("/fiscal");
    revalidatePath("/crp-em-analise");
    if (updated.bookingSlug) {
      revalidatePath(`/agendar/${updated.bookingSlug}`);
    }

    return {
      success: true,
      message:
        "CRP enviado para análise! Assim que nossa equipe confirmar seu registro no CFP, você poderá publicar seu perfil na Vitrine de Psicólogos.",
      data: {
        crpCode: parsed.data.crpCode,
        crpDocumentName: nextDocumentName,
        crpVerificationStatus: "SUBMITTED",
        crpSubmittedAtIso: submittedAt.toISOString(),
      },
    };
  } catch (error) {
    logSafeError("submitCrpVerificationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível enviar os dados do seu CRP agora. Tente novamente em instantes."
      ),
    };
  }
}
