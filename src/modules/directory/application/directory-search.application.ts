import "server-only";
import { prisma } from "@/shared/database";
import { logSafeError } from "@/shared/errors";
import { isAdminEmail, parseAdminEmails } from "@/modules/admin/domain/admin-auth";
import { isAdminAccount } from "@/modules/authentication/domain/professional-access";
import type { Prisma } from "@/prisma/generated/prisma/client";
import { isProSubscription, isUltraSubscription } from "@/modules/billing/domain/billing";
import {
  DIRECTORY_MODALITIES,
  isPublicDirectoryEntryEligible,
  type DirectoryModality,
  type DirectoryProfessionalCardDTO,
} from "@/modules/directory/domain/directory-utils";
import { formatCrpRegistryLabel } from "@/modules/directory/domain/crp-validation";
import { isStripeConnectReady } from "@/modules/billing/domain/stripe-connect-utils";
import { VITRINE_COMMISSION_TERMS_VERSION } from "@/modules/directory/domain/vitrine-commission";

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
 * The caller is responsible for applying the public rate limit.
 */
export async function searchPublicDirectoryProfessionals(
  filters: DirectorySearchFilters = {},
): Promise<DirectoryProfessionalCardDTO[]> {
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
                ? [
                    {
                      email: {
                        in: adminEmailsList,
                        mode: "insensitive" as const,
                      },
                    },
                  ]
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
    commissionTermsVersion: VITRINE_COMMISSION_TERMS_VERSION,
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
  const ratingStatsMap = new Map<
    string,
    { averageRating: number | null; reviewCount: number }
  >();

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
      logSafeError("searchPublicDirectoryProfessionals.reviews", error);
    }
  }

  return validRows.map((row) => {
    const ratingStats = ratingStatsMap.get(row.userId);
    return {
      slug: row.bookingSlug,
      displayName:
        row.clinicName?.trim() || row.user.name?.trim() || "Psicólogo(a)",
      avatarUrl: row.user.image ?? null,
      professionalTitle: row.professionalTitle ?? null,
      professionalRegistry: row.crpCode
        ? formatCrpRegistryLabel(row.crpCode)
        : row.professionalRegistry?.trim() || null,
      bookingDescription: row.bookingDescription ?? null,
      specialties: row.specialties ?? [],
      approach: row.approach ?? null,
      modality: ((DIRECTORY_MODALITIES as readonly string[]).includes(
        row.modality,
      )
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
