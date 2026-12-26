import "server-only";
import { prisma } from "@/shared/database";
import { getAppBaseUrl } from "@/shared/config/app-url";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
  isProSubscription,
  isUltraSubscription,
} from "@/modules/billing/domain/billing";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import {
  DEFAULT_COMMISSION_PERCENT,
  DIRECTORY_MODALITIES,
  type DirectoryModality,
} from "@/modules/directory/domain/directory-utils";
import type { CrpVerificationStatus } from "@/modules/directory/domain/crp-validation";
import { isStripeConnectReady } from "@/modules/billing/domain/stripe-connect-utils";
import { hasAcceptedLatestVitrineTerms } from "@/modules/directory/domain/vitrine-commission";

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
  hasAcceptedLatestVitrineTerms?: boolean;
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
 * Empty dashboard returned when there is no authenticated session.
 */
export function buildEmptyMarketingDashboard(): MarketingDashboardDTO {
  return {
    isPro: false,
    isUltra: false,
    appBaseUrl: getAppBaseUrl(),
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
    hasAcceptedLatestVitrineTerms: false,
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
}

/**
 * Builds the marketing dashboard data for a verified professional, including leads and commission totals.
 */
export async function getMarketingDashboardForUser(params: {
  userId: string;
  isAdmin: boolean;
}): Promise<MarketingDashboardDTO> {
  const { userId, isAdmin } = params;
  const appBaseUrl = getAppBaseUrl();

  const [subscription, config, leadRows] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    prisma.acquisitionLead.findMany({
      where: { userId },
      include: {
        appointment: { select: { name: true, date: true } },
        patient: { select: { name: true } },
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
    config?.modality ?? "",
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

  const isUltra = isAdmin || isUltraSubscription(subscription);
  return {
    isPro: isAdmin || isProSubscription(subscription),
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
    crpSubmittedAtIso: config?.crpSubmittedAt
      ? config.crpSubmittedAt.toISOString()
      : null,
    defaultBookingPriceCents: config?.defaultBookingPriceCents ?? null,
    directoryListed: config?.directoryListed ?? false,
    commissionOptIn: config?.commissionOptIn ?? false,
    hasAcceptedLatestVitrineTerms: hasAcceptedLatestVitrineTerms(
      (config as { commissionTermsVersion?: string | null } | null)?.commissionTermsVersion,
    ),
    stripeConnectAccountId: config?.stripeConnectAccountId ?? null,
    stripeConnectOnboardingComplete: Boolean(
      config?.stripeConnectOnboardingComplete,
    ),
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
    commissionPercent: isUltra
      ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
      : getMarketplaceCommissionPercent(subscription),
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
