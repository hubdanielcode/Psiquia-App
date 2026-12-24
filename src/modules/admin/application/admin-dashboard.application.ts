import "server-only";
import { prisma } from "@/shared/database";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { logSafeError } from "@/shared/errors";
import type { AdminCrpSubmissionDTO } from "@/shared/contracts/admin-crp.dto";
import type { PlatformAnalyticsInput } from "@/modules/admin/application/analytics";
import { resolveUsdToBrlRate } from "@/modules/assistant/domain/ai-pricing";
import { resolveActivePlan } from "@/modules/billing/domain/billing";
import {
  hasValidProfessionalCrp,
  isAdminAccount,
  normalizeAccountRole,
  type AccountRole,
} from "@/modules/authentication/domain/professional-access";
import { addDaysUTC3 } from "@/shared/datetime/date-utils";
import type { LeadStatus } from "@/modules/directory/domain/directory-utils";
import { isServerGeminiConfigured } from "@/shared/config/ai/gemini";
import { isServerAnthropicConfigured } from "@/shared/config/ai/anthropic";
import { isWhatsAppCloudConfigured } from "@/modules/integrations/infrastructure/whatsapp-cloud";
import { isDistributedRateLimitConfigured } from "@/shared/security/rate-limit";
import { listAdminCrpSubmissions } from "./crp-queue.application";

export interface AdminUserRowDTO {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  createdAtIso: string;
  plan: string;
  subscriptionStatus: string;
  interval: string | null;
  isPro: boolean;
  isUltra: boolean;
  isStripeManaged: boolean;
  currentPeriodEndIso: string | null;
  crpCode: string | null;
  crpVerificationStatus: string;
  directoryListed: boolean;
  bookingSlug: string | null;
  appointmentsCount: number;
  patientsCount: number;
  aiRequestsCount: number;
  aiCostUsdMicros: number;
}

export interface AdminLeadRowDTO {
  id: string;
  createdAtIso: string;
  clinicianId: string;
  clinicianName: string;
  clinicianEmail: string;
  crpCode: string | null;
  source: string;
  sessionPriceCents: number;
  commissionPercent: number;
  commissionCents: number;
  status: LeadStatus;
}

export interface AdminSystemHealthDTO {
  envChecks: Array<{
    key: string;
    label: string;
    configured: boolean;
    category: "core" | "ai" | "payments" | "integrations";
  }>;
  whatsappRecentFailures: Array<{
    id: string;
    createdAtIso: string;
    phoneE164: string;
    errorMessage: string | null;
    userEmail: string;
  }>;
  googleCalendarConnectedCount: number;
  googleCalendarSyncErrors: Array<{
    id: string;
    googleAccountEmail: string;
    userEmail: string;
    lastSyncedAtIso: string | null;
    lastSyncError: string | null;
  }>;
}

export interface AdminRefundRowDTO {
  id: string;
  userId: string | null;
  userEmailSnapshot: string | null;
  userNameSnapshot: string | null;
  crpRegion: string | null;
  crpNumber: string | null;
  crpNormalized: string | null;
  item: string;
  scope: string;
  paymentMethod: string;
  interval: string | null;
  amountCents: number;
  status: string;
  isRepeatedRefund: boolean;
  requestedAtIso: string;
  resolvedAtIso: string | null;
}

export interface AdminHubDataDTO {
  currentAdminId: string;
  defaultUsdToBrlRate: number;
  analyticsInput: PlatformAnalyticsInput;
  crpQueue: AdminCrpSubmissionDTO[];
  refundQueue: AdminRefundRowDTO[];
  users: AdminUserRowDTO[];
  leads: AdminLeadRowDTO[];
  systemHealth: AdminSystemHealthDTO;
}

/**
 * Loads all data required for the `/admin` Hub in parallel.
 * Caller MUST have verified administrator authorization before invoking.
 */
export async function getAdminHubData(
  currentAdminId: string,
): Promise<AdminHubDataDTO> {
  const now = new Date();
  const thirtyDaysAgo = addDaysUTC3(now, -30);
  const sixMonthsAgo = addDaysUTC3(now, -185);

  const [
    usersRaw,
    totalAppointmentsCount,
    clinicConfigsRaw,
    leadsRaw,
    whatsappLogsRaw,
    whatsappFailuresRaw,
    googleIntegrationsRaw,
    crpQueue,
  ] = await Promise.all([
    prisma.user.findMany({
      orderBy: { created_at: "desc" },
      take: 300,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        created_at: true,
        subscription: {
          select: {
            plan: true,
            status: true,
            interval: true,
            stripeSubscriptionId: true,
            currentPeriodEnd: true,
          },
        },
        scheduleConfig: {
          select: {
            crpCode: true,
            professionalRegistry: true,
            crpVerificationStatus: true,
            directoryListed: true,
            bookingSlug: true,
          },
        },
        _count: {
          select: {
            appointments: true,
            patients: true,
          },
        },
      },
    }),
    prisma.appointment.count(),
    prisma.clinicScheduleConfig.findMany({
      select: {
        directoryListed: true,
        bookingEnabled: true,
        crpVerificationStatus: true,
      },
    }),
    prisma.acquisitionLead.findMany({
      orderBy: { created_at: "desc" },
      take: 250,
      select: {
        id: true,
        created_at: true,
        source: true,
        sessionPriceCents: true,
        commissionPercent: true,
        commissionCents: true,
        status: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            scheduleConfig: { select: { crpCode: true } },
          },
        },
      },
    }),
    prisma.whatsAppReminderLog.findMany({
      where: { created_at: { gte: thirtyDaysAgo } },
      select: { status: true, direction: true },
      take: 1000,
    }),
    prisma.whatsAppReminderLog.findMany({
      where: { status: "FAILED" },
      orderBy: { created_at: "desc" },
      take: 15,
      select: {
        id: true,
        created_at: true,
        phoneE164: true,
        errorMessage: true,
        user: { select: { email: true } },
      },
    }),
    prisma.googleCalendarIntegration.findMany({
      select: {
        id: true,
        googleAccountEmail: true,
        syncEnabled: true,
        lastSyncedAt: true,
        lastSyncError: true,
        user: { select: { email: true } },
      },
    }),
    listAdminCrpSubmissions(),
  ]);

  let aiUsageLogsRaw: Array<{
    userId: string | null;
    feature: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    thoughtTokens: number;
    cachedTokens: number;
    totalTokens: number;
    estimatedCostUsdMicros: number;
    latencyMs: number | null;
    success: boolean;
    created_at: Date;
  }> = [];

  try {
    aiUsageLogsRaw = await prisma.aiUsageLog.findMany({
      where: { created_at: { gte: sixMonthsAgo } },
      orderBy: { created_at: "desc" },
      take: 5000,
      select: {
        userId: true,
        feature: true,
        model: true,
        inputTokens: true,
        outputTokens: true,
        thoughtTokens: true,
        cachedTokens: true,
        totalTokens: true,
        estimatedCostUsdMicros: true,
        latencyMs: true,
        success: true,
        created_at: true,
      },
    });
  } catch (error) {
    logSafeError("getAdminHubData.aiUsageLog", error);
  }

  const userAiSummary = new Map<
    string,
    { requests: number; costUsdMicros: number }
  >();
  for (const log of aiUsageLogsRaw) {
    if (!log.userId) continue;
    const prev = userAiSummary.get(log.userId) ?? {
      requests: 0,
      costUsdMicros: 0,
    };
    prev.requests += 1;
    prev.costUsdMicros += log.estimatedCostUsdMicros;
    userAiSummary.set(log.userId, prev);
  }

  const users: AdminUserRowDTO[] = usersRaw.map((u) => {
    const sub = u.subscription;
    const isAdmin = isAdminAccount({
      role: u.role,
      isAdmin: isAdminEmail(u.email),
    });
    const activePlan = isAdmin ? "ULTRA" : resolveActivePlan(sub, now);
    const isPro = activePlan !== "FREE";
    const isUltra = activePlan === "ULTRA";
    const isPsychologist =
      normalizeAccountRole(u.role) === "PROFESSIONAL" &&
      hasValidProfessionalCrp(u.scheduleConfig);
    const aiStats = userAiSummary.get(u.id);
    return {
      id: u.id,
      name: u.name?.trim() || "Sem nome",
      email: u.email,
      role: isAdmin ? "ADMIN" : isPsychologist ? "PROFESSIONAL" : "PATIENT",
      createdAtIso: u.created_at.toISOString(),
      plan: activePlan,
      subscriptionStatus: sub?.status ?? "INACTIVE",
      interval: sub?.interval ?? null,
      isPro,
      isUltra,
      isStripeManaged: Boolean(sub?.stripeSubscriptionId),
      currentPeriodEndIso: sub?.currentPeriodEnd
        ? sub.currentPeriodEnd.toISOString()
        : null,
      crpCode: u.scheduleConfig?.crpCode ?? null,
      crpVerificationStatus:
        u.scheduleConfig?.crpVerificationStatus ?? "UNSUBMITTED",
      directoryListed: Boolean(u.scheduleConfig?.directoryListed),
      bookingSlug: u.scheduleConfig?.bookingSlug ?? null,
      appointmentsCount: u._count.appointments,
      patientsCount: u._count.patients,
      aiRequestsCount: aiStats?.requests ?? 0,
      aiCostUsdMicros: aiStats?.costUsdMicros ?? 0,
    };
  });

  const leads: AdminLeadRowDTO[] = leadsRaw.map((l) => ({
    id: l.id,
    createdAtIso: l.created_at.toISOString(),
    clinicianId: l.user.id,
    clinicianName: l.user.name?.trim() || "Sem nome",
    clinicianEmail: l.user.email,
    crpCode: l.user.scheduleConfig?.crpCode ?? null,
    source: l.source,
    sessionPriceCents: l.sessionPriceCents,
    commissionPercent: l.commissionPercent,
    commissionCents: l.commissionCents,
    status: l.status as LeadStatus,
  }));

  const analyticsInput: PlatformAnalyticsInput = {
    users: usersRaw.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.created_at.toISOString(),
      subscription: u.subscription
        ? {
            plan: u.subscription.plan,
            status: u.subscription.status,
            interval: u.subscription.interval,
            stripeSubscriptionId: u.subscription.stripeSubscriptionId,
            currentPeriodEnd: u.subscription.currentPeriodEnd
              ? u.subscription.currentPeriodEnd.toISOString()
              : null,
          }
        : null,
    })),
    totalAppointmentsCount,
    clinicConfigs: clinicConfigsRaw,
    leads: leadsRaw.map((l) => ({
      status: l.status,
      commissionCents: l.commissionCents,
      sessionPriceCents: l.sessionPriceCents,
      createdAt: l.created_at.toISOString(),
    })),
    whatsappLogs: whatsappLogsRaw,
    aiUsageLogs: aiUsageLogsRaw.map((log) => ({
      userId: log.userId,
      feature: log.feature,
      model: log.model,
      inputTokens: log.inputTokens,
      outputTokens: log.outputTokens,
      thoughtTokens: log.thoughtTokens,
      cachedTokens: log.cachedTokens,
      totalTokens: log.totalTokens,
      estimatedCostUsdMicros: log.estimatedCostUsdMicros,
      latencyMs: log.latencyMs,
      success: log.success,
      createdAt: log.created_at.toISOString(),
    })),
  };

  // Boolean-only server readiness flags — NEVER expose secret values!
  const envChecks: AdminSystemHealthDTO["envChecks"] = [
    { key: "DATABASE_URL", label: "Banco de Dados (PostgreSQL)", configured: Boolean(process.env.DATABASE_URL), category: "core" },
    { key: "AUTH_SECRET", label: "Auth.js Secret", configured: Boolean(process.env.AUTH_SECRET), category: "core" },
    { key: "CLINICAL_NOTES_ENCRYPTION_KEY", label: "Chave AES-256-GCM (Prontuários)", configured: Boolean(process.env.CLINICAL_NOTES_ENCRYPTION_KEY), category: "core" },
    { key: "GEMINI_API_KEY", label: "Google Gemini AI (IA 1)", configured: isServerGeminiConfigured(), category: "ai" },
    { key: "ANTHROPIC_API_KEY", label: "Anthropic Claude AI (IA 2)", configured: isServerAnthropicConfigured(), category: "ai" },
    { key: "STRIPE_SECRET_KEY", label: "Stripe Pagamentos", configured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET), category: "payments" },
    { key: "WHATSAPP_CLOUD_ACCESS_TOKEN", label: "WhatsApp Cloud API (Meta)", configured: isWhatsAppCloudConfigured(), category: "integrations" },
    { key: "UPSTASH_REDIS_REST_URL", label: "Upstash Redis (Rate Limit Distribuído)", configured: isDistributedRateLimitConfigured(), category: "core" },
    { key: "GOOGLE_CLIENT_ID", label: "Google OAuth / Calendar", configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), category: "integrations" },
    { key: "RESEND_API_KEY", label: "Resend (E-mail Transacional)", configured: Boolean(process.env.RESEND_API_KEY), category: "integrations" },
    { key: "CRON_SECRET", label: "Cron Secret (Jobs Automáticos)", configured: Boolean(process.env.CRON_SECRET), category: "core" },
  ];

  const systemHealth: AdminSystemHealthDTO = {
    envChecks,
    whatsappRecentFailures: whatsappFailuresRaw.map((f) => ({
      id: f.id,
      createdAtIso: f.created_at.toISOString(),
      phoneE164: f.phoneE164,
      errorMessage: f.errorMessage,
      userEmail: f.user.email,
    })),
    googleCalendarConnectedCount: googleIntegrationsRaw.filter(
      (g) => g.syncEnabled,
    ).length,
    googleCalendarSyncErrors: googleIntegrationsRaw
      .filter((g) => Boolean(g.lastSyncError))
      .map((g) => ({
        id: g.id,
        googleAccountEmail: g.googleAccountEmail,
        userEmail: g.user.email,
        lastSyncedAtIso: g.lastSyncedAt ? g.lastSyncedAt.toISOString() : null,
        lastSyncError: g.lastSyncError,
      })),
  };

  let refundQueue: AdminRefundRowDTO[] = [];
  try {
    const rows = await prisma.planRefundRecord.findMany({
      orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
      take: 100,
    });
    refundQueue = rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      userEmailSnapshot: row.userEmailSnapshot,
      userNameSnapshot: row.userNameSnapshot,
      crpRegion: row.crpRegion,
      crpNumber: row.crpNumber,
      crpNormalized: row.crpNormalized,
      item: row.item,
      scope: row.scope,
      paymentMethod: row.paymentMethod,
      interval: row.interval,
      amountCents: row.amountCents,
      status: row.status,
      isRepeatedRefund: row.isRepeatedRefund,
      requestedAtIso: row.requestedAt.toISOString(),
      resolvedAtIso: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    }));
  } catch (err) {
    logSafeError("adminHub.planRefundRecords", err);
  }

  return {
    currentAdminId,
    defaultUsdToBrlRate: resolveUsdToBrlRate(process.env.USD_TO_BRL_RATE),
    analyticsInput,
    crpQueue: crpQueue ?? [],
    refundQueue,
    users,
    leads,
    systemHealth,
  };
}
