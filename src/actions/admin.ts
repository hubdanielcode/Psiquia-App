"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import { getAdminCrpQueueForCurrentUser, type AdminCrpSubmissionDTO } from "@/actions/admin-crp";
import { requireAdminSessionContext } from "@/lib/professional-access.server";
import {
  adminRevokeSessionSchema,
  adminSubscriptionOverrideSchema,
  adminToggleDirectorySchema,
  adminUpdateLeadStatusSchema,
  adminUpdateUserRoleSchema,
  type AdminRevokeSessionInput,
  type AdminSubscriptionOverrideInput,
  type AdminToggleDirectoryInput,
  type AdminUpdateLeadStatusInput,
  type AdminUpdateUserRoleInput,
} from "@/lib/admin-validations";
import { formatCrpRegistryLabel, normalizeCrpCode } from "@/lib/crp-validation";
import type { PlatformAnalyticsInput } from "@/lib/analytics-utils";
import { resolveUsdToBrlRate } from "@/lib/ai-pricing";
import { isProSubscription, resolveActivePlan } from "@/lib/billing";
import {
  hasValidProfessionalCrp,
  isAdminAccount,
  normalizeAccountRole,
  type AccountRole,
} from "@/lib/professional-access";
import { addDaysUTC3 } from "@/lib/date-utils";
import type { LeadStatus } from "@/lib/directory-utils";
import { isStripeConnectReady } from "@/lib/stripe-connect-utils";
import { resolveNextDirectoryListedAt } from "@/lib/vitrine-commission";
import { isServerGeminiConfigured } from "@/lib/gemini-env";
import { isServerAnthropicConfigured } from "@/lib/anthropic-env";
import { isWhatsAppCloudConfigured } from "@/lib/whatsapp-cloud";
import { isDistributedRateLimitConfigured } from "@/lib/rate-limit";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import { approvePlanRefundRequest } from "@/lib/plan-refunds.server";
import type { ActionResult } from "@/actions/auth";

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

async function requireAdminSession(): Promise<{ userId: string; email: string } | null> {
  return requireAdminSessionContext();
}

/**
 * Loads all data required for the `/admin` Hub in parallel.
 * Strictly fail-closed: returns `null` when caller is not an authenticated admin in `ADMIN_EMAILS`.
 */
export async function getAdminHubDataForCurrentUser(): Promise<AdminHubDataDTO | null> {
  const admin = await requireAdminSession();
  if (!admin) return null;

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
            scheduleConfig: {
              select: { crpCode: true },
            },
          },
        },
      },
    }),
    prisma.whatsAppReminderLog.findMany({
      where: { created_at: { gte: thirtyDaysAgo } },
      select: {
        status: true,
        direction: true,
      },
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
    getAdminCrpQueueForCurrentUser(),
  ]);

  // Gracefully query AiUsageLog so /admin never crashes even if table has 0 rows or migration is pending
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
    logSafeError("getAdminHubDataForCurrentUser.aiUsageLog", error);
  }

  // Per-user AI spend lookup for the Users table
  const userAiSummary = new Map<string, { requests: number; costUsdMicros: number }>();
  for (const log of aiUsageLogsRaw) {
    if (!log.userId) continue;
    const prev = userAiSummary.get(log.userId) ?? { requests: 0, costUsdMicros: 0 };
    prev.requests += 1;
    prev.costUsdMicros += log.estimatedCostUsdMicros;
    userAiSummary.set(log.userId, prev);
  }

  const users: AdminUserRowDTO[] = usersRaw.map((u) => {
    const sub = u.subscription;
    const isAdmin = isAdminAccount({ role: u.role, isAdmin: isAdminEmail(u.email) });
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
      currentPeriodEndIso: sub?.currentPeriodEnd ? sub.currentPeriodEnd.toISOString() : null,
      crpCode: u.scheduleConfig?.crpCode ?? null,
      crpVerificationStatus: u.scheduleConfig?.crpVerificationStatus ?? "UNSUBMITTED",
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
    googleCalendarConnectedCount: googleIntegrationsRaw.filter((g) => g.syncEnabled).length,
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
    currentAdminId: admin.userId,
    defaultUsdToBrlRate: resolveUsdToBrlRate(process.env.USD_TO_BRL_RATE),
    analyticsInput,
    crpQueue: crpQueue ?? [],
    refundQueue,
    users,
    leads,
    systemHealth,
  };
}

/**
 * Grants or revokes a manual Admin Pro override for a user.
 * Protects active Stripe-managed subscriptions from accidental overwrite.
 */
export async function adminUpdateUserSubscriptionAction(
  input: AdminSubscriptionOverrideInput
): Promise<ActionResult> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminSubscriptionOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }

  try {
    const existing = await prisma.subscription.findUnique({
      where: { userId: parsed.data.userId },
    });

    if (
      existing?.stripeSubscriptionId &&
      isProSubscription(existing) &&
      parsed.data.action === "REVOKE_PRO"
    ) {
      return {
        success: false,
        message:
          "Este usuário possui assinatura ativa gerenciada pelo Stripe. Cancele pelo painel do Stripe para evitar divergência de cobrança.",
      };
    }

    if (parsed.data.action === "GRANT_PRO" || parsed.data.action === "GRANT_ULTRA") {
      const targetPlan = parsed.data.action === "GRANT_ULTRA" ? "ULTRA" : "PRO";
      const periodEnd = addDaysUTC3(new Date(), parsed.data.durationDays);
      await prisma.subscription.upsert({
        where: { userId: parsed.data.userId },
        create: {
          userId: parsed.data.userId,
          stripeCustomerId: `admin_override_${parsed.data.userId}`,
          plan: targetPlan,
          interval: parsed.data.durationDays >= 365 ? "yearly" : "monthly",
          status: "ACTIVE",
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
        update: {
          plan: targetPlan,
          interval: parsed.data.durationDays >= 365 ? "yearly" : "monthly",
          status: "ACTIVE",
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
        },
      });
    } else if (existing) {
      await prisma.subscription.update({
        where: { userId: parsed.data.userId },
        data: {
          plan: "FREE",
          status: "CANCELED",
          currentPeriodEnd: new Date(),
          cancelAtPeriodEnd: false,
        },
      });
    }

    revalidatePath("/admin");
    revalidatePath("/painel");
    revalidatePath("/planos");
    revalidatePath("/integracoes");

    return {
      success: true,
      message:
        parsed.data.action === "GRANT_ULTRA"
          ? `Acesso Psiquia Ultra (cortesia) concedido por ${parsed.data.durationDays} dias.`
          : parsed.data.action === "GRANT_PRO"
            ? `Acesso Psiquia Pro (cortesia) concedido por ${parsed.data.durationDays} dias.`
            : "Acesso cortesia revogado com sucesso.",
    };
  } catch (error) {
    logSafeError("adminUpdateUserSubscriptionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar a assinatura agora."),
    };
  }
}

/**
 * Switches a user's account role between `PATIENT` and `PROFESSIONAL` from `/admin`.
 * When promoting to `PROFESSIONAL`, ensures a valid Brazilian CRP code is present so
 * `canAccessProfessionalWorkspace` unlocks immediately.
 */
export async function adminUpdateUserRoleAction(
  input: AdminUpdateUserRoleInput
): Promise<ActionResult<{ role: AccountRole; crpCode: string | null }>> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminUpdateUserRoleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }

  try {
    const targetUser = await prisma.user.findUnique({
      where: { id: parsed.data.userId },
      select: {
        id: true,
        scheduleConfig: {
          select: {
            crpCode: true,
            professionalRegistry: true,
            crpVerificationStatus: true,
          },
        },
      },
    });

    if (!targetUser) {
      return { success: false, message: "Usuário não encontrado." };
    }

    if (parsed.data.role === "ADMIN") {
      await prisma.user.update({
        where: { id: parsed.data.userId },
        data: { role: "ADMIN" },
      });

      revalidatePath("/admin");
      revalidatePath("/painel");
      revalidatePath("/perfil");
      revalidatePath("/pacientes");
      revalidatePath("/fiscal");
      revalidatePath("/integracoes");
      revalidatePath("/divulgacao");

      return {
        success: true,
        message: "Perfil atualizado para Admin (acesso total + Ultra, sem exigir CRP).",
        data: { role: "ADMIN", crpCode: targetUser.scheduleConfig?.crpCode ?? null },
      };
    }

    if (parsed.data.role === "PROFESSIONAL") {
      const providedCrp = parsed.data.crpCode ? normalizeCrpCode(parsed.data.crpCode) : null;
      if (parsed.data.crpCode && parsed.data.crpCode.trim().length > 0 && !providedCrp) {
        return {
          success: false,
          message: "Informe um CRP válido no formato XX/NNNNN (ex.: 06/123456).",
        };
      }

      const existingValid = hasValidProfessionalCrp(targetUser.scheduleConfig);
      const effectiveCrp = providedCrp ?? targetUser.scheduleConfig?.crpCode ?? null;

      if (
        providedCrp &&
        targetUser.scheduleConfig?.crpVerificationStatus === "VERIFIED" &&
        targetUser.scheduleConfig?.crpCode &&
        providedCrp !== targetUser.scheduleConfig.crpCode
      ) {
        return {
          success: false,
          message:
            "Não é possível alterar o código de CRP de uma conta já verificada por aqui. O novo CRP precisa passar pelas duas validações de IA e conferência no CFP.",
        };
      }

      if (!providedCrp && !existingValid) {
        return {
          success: false,
          message: "Para definir o perfil como Psicólogo, informe um CRP válido (ex.: 06/123456).",
        };
      }

      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: parsed.data.userId },
          data: { role: "PROFESSIONAL" },
        });
        if (providedCrp) {
          const registryLabel = formatCrpRegistryLabel(providedCrp);
          await tx.clinicScheduleConfig.upsert({
            where: { userId: parsed.data.userId },
            create: {
              userId: parsed.data.userId,
              crpCode: providedCrp,
              professionalRegistry: registryLabel,
            },
            update: {
              crpCode: providedCrp,
              professionalRegistry: registryLabel,
            },
          });
        }
      });

      revalidatePath("/admin");
      revalidatePath("/painel");
      revalidatePath("/consultas");
      revalidatePath("/perfil");
      revalidatePath("/psicologos");

      return {
        success: true,
        message: "Perfil atualizado para Psicólogo com sucesso.",
        data: { role: "PROFESSIONAL", crpCode: effectiveCrp },
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: parsed.data.userId },
        data: { role: "PATIENT" },
      });
      if (targetUser.scheduleConfig) {
        await tx.clinicScheduleConfig.update({
          where: { userId: parsed.data.userId },
          data: { directoryListed: false },
        });
      }
    });

    revalidatePath("/admin");
    revalidatePath("/painel");
    revalidatePath("/consultas");
    revalidatePath("/perfil");
    revalidatePath("/psicologos");

    return {
      success: true,
      message: "Perfil atualizado para Paciente com sucesso.",
      data: { role: "PATIENT", crpCode: targetUser.scheduleConfig?.crpCode ?? null },
    };
  } catch (error) {
    logSafeError("adminUpdateUserRoleAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível alterar o perfil do usuário agora."),
    };
  }
}

/**
 * Increments a user's `sessionVersion` to immediately invalidate active JWT sessions.
 */
export async function adminRevokeUserSessionsAction(
  input: AdminRevokeSessionInput
): Promise<ActionResult> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminRevokeSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Identificador de usuário inválido." };
  }

  if (parsed.data.userId === admin.userId) {
    return {
      success: false,
      message: "Você não pode revogar a própria sessão pelo painel admin.",
    };
  }

  try {
    await prisma.user.update({
      where: { id: parsed.data.userId },
      data: { sessionVersion: { increment: 1 } },
    });

    revalidatePath("/admin");
    return {
      success: true,
      message: "Sessões ativas do usuário revogadas com sucesso.",
    };
  } catch (error) {
    logSafeError("adminRevokeUserSessionsAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível revogar as sessões agora."),
    };
  }
}

/**
 * Toggles a clinician's public Vitrine listing visibility.
 */
export async function adminToggleDirectoryListingAction(
  input: AdminToggleDirectoryInput
): Promise<ActionResult> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminToggleDirectorySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Dados inválidos." };
  }

  try {
    const config = await prisma.clinicScheduleConfig.findUnique({
      where: { userId: parsed.data.userId },
      select: {
        id: true,
        bookingEnabled: true,
        bookingSlug: true,
        directoryListedAt: true,
        commissionOptIn: true,
        stripeConnectAccountId: true,
        stripeConnectChargesEnabled: true,
        stripeConnectPayoutsEnabled: true,
        crpCode: true,
        professionalRegistry: true,
        crpVerificationStatus: true,
        user: {
          select: {
            role: true,
            email: true,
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
    });

    if (!config) {
      return {
        success: false,
        message: "Este usuário ainda não possui configuração de consultório.",
      };
    }

    if (parsed.data.directoryListed) {
      const ownerIsAdmin = isAdminAccount({
        role: config.user.role,
        isAdmin: isAdminEmail(config.user.email),
      });

      if (!ownerIsAdmin && config.crpVerificationStatus !== "VERIFIED") {
        return {
          success: false,
          message: "Aprove o CRP antes de publicar este profissional na Vitrine.",
        };
      }

      if (!ownerIsAdmin && !hasValidProfessionalCrp(config)) {
        return {
          success: false,
          message: "Cadastre um código de CRP válido antes de publicar este profissional na Vitrine.",
        };
      }

      if (!ownerIsAdmin && !isProSubscription(config.user.subscription)) {
        return {
          success: false,
          message: "Este profissional está no Plano Gratuito. Conceda um plano Psiquia Pro ou Ultra antes de publicar na Vitrine.",
        };
      }

      if (!config.commissionOptIn) {
        return {
          success: false,
          message: "Este profissional precisa aceitar os termos de comissão da Vitrine antes de ser publicado.",
        };
      }

      if (!isStripeConnectReady(config)) {
        return {
          success: false,
          message: "Este profissional precisa concluir o Stripe Connect (cobranças e repasses ativos) antes de aparecer na Vitrine.",
        };
      }

      if (!config.bookingEnabled || !config.bookingSlug) {
        return {
          success: false,
          message: "Este profissional precisa ativar a agenda online (/agendar/...) antes de aparecer na Vitrine.",
        };
      }
    }

    const nextDirectoryListedAt = resolveNextDirectoryListedAt(
      config.directoryListedAt,
      parsed.data.directoryListed
    );

    await prisma.clinicScheduleConfig.update({
      where: { id: config.id },
      data: {
        directoryListed: parsed.data.directoryListed,
        ...(parsed.data.directoryListed && !config.directoryListedAt
          ? { directoryListedAt: nextDirectoryListedAt }
          : {}),
      },
    });

    revalidatePath("/admin");
    revalidatePath("/psicologos");
    revalidatePath("/divulgacao");
    if (config.bookingSlug) {
      revalidatePath(`/agendar/${config.bookingSlug}`);
    }

    return {
      success: true,
      message: parsed.data.directoryListed
        ? "Perfil reativado na Vitrine pública."
        : "Perfil pausado e removido da Vitrine pública.",
    };
  } catch (error) {
    logSafeError("adminToggleDirectoryListingAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar a Vitrine agora."),
    };
  }
}

/**
 * Updates an `AcquisitionLead` settlement status (`BOOKED`, `COMPLETED`, `INVOICED`, `PAID`, `NO_SHOW_WAIVED`).
 */
export async function adminUpdateLeadStatusAction(
  input: AdminUpdateLeadStatusInput
): Promise<ActionResult> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminUpdateLeadStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Status inválido.",
    };
  }

  try {
    await prisma.acquisitionLead.update({
      where: { id: parsed.data.leadId },
      data: { status: parsed.data.status },
    });

    revalidatePath("/admin");
    revalidatePath("/divulgacao");

    return {
      success: true,
      message: "Status da comissão atualizado.",
    };
  } catch (error) {
    logSafeError("adminUpdateLeadStatusAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível atualizar o status da comissão."),
    };
  }
}

/**
 * Approves a pending 7-day plan refund request and executes the refund via Stripe API
 * (idempotent, never double-refunding).
 */
export async function adminApprovePlanRefundAction(refundRecordId: string): Promise<ActionResult> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  if (!refundRecordId?.trim()) {
    return { success: false, message: "Identificador do pedido de reembolso inválido." };
  }

  try {
    const res = await approvePlanRefundRequest(refundRecordId.trim(), admin.userId);
    if (!res.ok) {
      return { success: false, message: res.message };
    }
    revalidatePath("/admin");
    revalidatePath("/planos");
    revalidatePath("/painel");
    return { success: true, message: res.message };
  } catch (error) {
    logSafeError("adminApprovePlanRefundAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível aprovar e estornar o pedido na Stripe agora."),
    };
  }
}

/**
 * Marks a pending plan refund request as REJECTED without calling Stripe.
 */
export async function adminRejectPlanRefundAction(refundRecordId: string, notes?: string): Promise<ActionResult> {
  const admin = await requireAdminSession();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  if (!refundRecordId?.trim()) {
    return { success: false, message: "Identificador do pedido de reembolso inválido." };
  }

  try {
    const updated = await prisma.planRefundRecord.updateMany({
      where: { id: refundRecordId.trim(), status: "PENDING" },
      data: {
        status: "REJECTED",
        resolvedAt: new Date(),
        resolvedByUserId: admin.userId,
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
      },
    });
    if (updated.count === 0) {
      return { success: false, message: "Pedido de reembolso não encontrado ou já resolvido." };
    }
    revalidatePath("/admin");
    revalidatePath("/planos");
    return { success: true, message: "Pedido de reembolso marcado como recusado." };
  } catch (error) {
    logSafeError("adminRejectPlanRefundAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível recusar o pedido de reembolso agora."),
    };
  }
}
