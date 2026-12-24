import {
  BILLING_PLANS,
  isProSubscription,
  isUltraSubscription,
  resolveActivePlan,
} from "@/modules/billing/domain/billing";
import {
  DEFAULT_USD_TO_BRL_RATE,
  formatAiFeatureLabel,
  getGeminiModelRate,
  resolveUsdToBrlRate,
  usdMicrosToBrlCents,
} from "@/modules/assistant/domain/ai-pricing";
import {
  addDaysUTC3,
  buildUTC3Date,
  formatDateISOKeyUTC3,
  getUTC3Parts,
} from "@/shared/datetime/date-utils";
import type { LeadStatus } from "@/modules/directory/domain/directory-utils";

/**
 * Pure, browser-safe UTC-3 Platform Revenue, AI Token Spend, and Unit Economics
 * calculators for the Psiquia Admin Hub (`/admin`).
 */

export type AnalyticsRange = "7d" | "30d" | "90d" | "6m" | "all";

export const ANALYTICS_RANGE_OPTIONS: ReadonlyArray<{
  value: AnalyticsRange;
  label: string;
}> = [
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
  { value: "90d", label: "90 dias" },
  { value: "6m", label: "6 meses" },
  { value: "all", label: "Tudo" },
];

export interface AnalyticsCategoryPoint {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface PlatformGrowthPoint {
  bucket: string;
  label: string;
  newUsers: number;
  proUsers: number;
  ultraUsers: number;
}

export interface PlatformRevenueVsCostPoint {
  bucket: string;
  label: string;
  revenueBRL: number;
  aiCostBRL: number;
  netMarginBRL: number;
}

export interface PlatformTokenUsagePoint {
  bucket: string;
  label: string;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  costBRL: number;
  requests: number;
}

export interface PlatformAnalyticsUserInput {
  id: string;
  name: string | null;
  email: string;
  createdAt: Date | string;
  subscription: {
    plan: string;
    status: string;
    interval: string | null;
    stripeSubscriptionId?: string | null;
    currentPeriodEnd: Date | string | null;
  } | null;
}

export interface PlatformAiUsageLogInput {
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
  createdAt: Date | string;
}

export interface PlatformAnalyticsInput {
  users: PlatformAnalyticsUserInput[];
  totalAppointmentsCount: number;
  clinicConfigs: Array<{
    directoryListed: boolean;
    bookingEnabled: boolean;
    crpVerificationStatus: string;
  }>;
  leads: Array<{
    status: string;
    commissionCents: number;
    sessionPriceCents: number;
    createdAt: Date | string;
  }>;
  whatsappLogs: Array<{
    status: string;
    direction: string;
  }>;
  aiUsageLogs: PlatformAiUsageLogInput[];
}

export interface PlatformAnalyticsResult {
  range: AnalyticsRange;
  usdToBrlRate: number;
  kpis: {
    // Users & Subscriptions
    totalUsers: number;
    proUsers: number;
    paidProUsers: number;
    compedProUsers: number;
    ultraUsers: number;
    paidUltraUsers: number;
    compedUltraUsers: number;
    paidSubscribers: number;
    compedSubscribers: number;
    activeSubscribers: number;
    freeUsers: number;
    conversionRatePercent: number;
    // App Revenue
    estimatedMrrCents: number;
    estimatedArrCents: number;
    paidCommissionsCents: number;
    pendingCommissionsCents: number;
    totalPeriodRevenueCents: number;
    // AI Token Spend & Unit Economics
    totalAiRequests: number;
    successfulAiRequests: number;
    failedAiRequests: number;
    avgLatencyMs: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalThoughtTokens: number;
    totalCachedTokens: number;
    totalTokens: number;
    totalAiCostUsdMicros: number;
    totalAiCostBrlCents: number;
    avgCostPerRequestUsdMicros: number;
    costPerProUserBrlCents: number;
    costPerUltraUserBrlCents: number;
    aiCostToRevenuePercent: number;
    estimatedNetMarginCents: number;
    estimatedNetMarginPercent: number;
    // Operations
    totalAppointments: number;
    activeDirectoryProfiles: number;
    pendingCrpCount: number;
    verifiedCrpCount: number;
    totalLeads: number;
    whatsappDeliveryRatePercent: number;
    whatsappFailedCount: number;
  };
  revenueVsCostSeries: PlatformRevenueVsCostPoint[];
  tokenUsageSeries: PlatformTokenUsagePoint[];
  growthSeries: PlatformGrowthPoint[];
  planBreakdown: AnalyticsCategoryPoint[];
  costByModel: AnalyticsCategoryPoint[];
  usageByFeature: AnalyticsCategoryPoint[];
  crpFunnel: AnalyticsCategoryPoint[];
  whatsappHealthBreakdown: AnalyticsCategoryPoint[];
  leadStatusBreakdown: AnalyticsCategoryPoint[];
}

const MONTH_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

const MODEL_COLORS = ["#005EFF", "#0D9488", "#6366F1", "#F59E0B", "#EC4899"] as const;

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * Returns the inclusive UTC-3 start instant for the given analytics range,
 * or `null` when `range === "all"`.
 */
export function getAnalyticsRangeStartUTC3(
  range: AnalyticsRange,
  now: Date = new Date()
): Date | null {
  if (range === "all") return null;
  const parts = getUTC3Parts(now);
  const todayStart = buildUTC3Date(parts.year, parts.monthIndex, parts.day, 0, 0);

  switch (range) {
    case "7d":
      return addDaysUTC3(todayStart, -6);
    case "30d":
      return addDaysUTC3(todayStart, -29);
    case "90d":
      return addDaysUTC3(todayStart, -89);
    case "6m": {
      const targetMonthDate = new Date(Date.UTC(parts.year, parts.monthIndex - 5, 1));
      return buildUTC3Date(
        targetMonthDate.getUTCFullYear(),
        targetMonthDate.getUTCMonth(),
        1,
        0,
        0
      );
    }
  }
}

function monthBucketKeyUTC3(date: Date): { key: string; label: string } {
  const { year, monthIndex } = getUTC3Parts(date);
  const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const label = `${MONTH_SHORT_PT[monthIndex]}/${String(year % 100).padStart(2, "0")}`;
  return { key, label };
}

function dayBucketKeyUTC3(date: Date): { key: string; label: string } {
  const { day, monthIndex } = getUTC3Parts(date);
  const key = formatDateISOKeyUTC3(date);
  const label = `${String(day).padStart(2, "0")}/${String(monthIndex + 1).padStart(2, "0")}`;
  return { key, label };
}

function buildLastNMonthBuckets(count: number, now: Date): Array<{ key: string; label: string }> {
  const parts = getUTC3Parts(now);
  const buckets: Array<{ key: string; label: string }> = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(parts.year, parts.monthIndex - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    buckets.push({
      key: `${y}-${String(m + 1).padStart(2, "0")}`,
      label: `${MONTH_SHORT_PT[m]}/${String(y % 100).padStart(2, "0")}`,
    });
  }
  return buckets;
}

function buildLastNDayBuckets(count: number, now: Date): Array<{ key: string; label: string }> {
  const parts = getUTC3Parts(now);
  const todayNoon = buildUTC3Date(parts.year, parts.monthIndex, parts.day, 12, 0);
  const buckets: Array<{ key: string; label: string }> = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = addDaysUTC3(todayNoon, -i);
    buckets.push(dayBucketKeyUTC3(d));
  }
  return buckets;
}

function roundPercent1(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function isPaidStripeProSubscription(
  sub: PlatformAnalyticsUserInput["subscription"],
  now: Date
): boolean {
  return isProSubscription(sub, now) && Boolean(sub?.stripeSubscriptionId);
}

function getMonthlySubscriptionRevenueCents(
  sub: PlatformAnalyticsUserInput["subscription"],
  now: Date
): number {
  if (!isPaidStripeProSubscription(sub, now)) return 0;
  const planConfig = isUltraSubscription(sub, now) ? BILLING_PLANS.ULTRA : BILLING_PLANS.PRO;
  if (sub?.interval === "yearly") {
    return Math.round(planConfig.yearly.amountCents / 12);
  }
  return planConfig.monthly.amountCents;
}

/**
 * Computes platform-wide SaaS revenue, Gemini token spend, token-to-revenue burn rate,
 * net margin, and operational funnels for `/admin`.
 */
export function computePlatformAnalytics(
  input: PlatformAnalyticsInput,
  range: AnalyticsRange = "30d",
  rawUsdToBrlRate: number = DEFAULT_USD_TO_BRL_RATE,
  now: Date = new Date()
): PlatformAnalyticsResult {
  const usdToBrlRate = resolveUsdToBrlRate(rawUsdToBrlRate);
  const rangeStart = getAnalyticsRangeStartUTC3(range, now);

  // 1. Users, Subscriptions & MRR/ARR (strictly Stripe-paid subscriptions for MRR!)
  const totalUsers = input.users.length;
  let proMonthlyCount = 0;
  let proYearlyCount = 0;
  let compedProUsers = 0;
  let ultraMonthlyCount = 0;
  let ultraYearlyCount = 0;
  let compedUltraUsers = 0;
  let pastDueOrCanceledCount = 0;
  let freeUsers = 0;
  let estimatedMrrCents = 0;

  for (const user of input.users) {
    const sub = user.subscription;
    const activePlan = resolveActivePlan(sub, now);
    if (activePlan === "ULTRA") {
      if (!sub?.stripeSubscriptionId) {
        compedUltraUsers += 1;
      } else {
        estimatedMrrCents += getMonthlySubscriptionRevenueCents(sub, now);
        if (sub.interval === "yearly") {
          ultraYearlyCount += 1;
        } else {
          ultraMonthlyCount += 1;
        }
      }
    } else if (activePlan === "PRO") {
      if (!sub?.stripeSubscriptionId) {
        compedProUsers += 1;
      } else {
        estimatedMrrCents += getMonthlySubscriptionRevenueCents(sub, now);
        if (sub.interval === "yearly") {
          proYearlyCount += 1;
        } else {
          proMonthlyCount += 1;
        }
      }
    } else {
      freeUsers += 1;
      if (sub && (sub.status === "PAST_DUE" || sub.status === "CANCELED" || sub.status === "UNPAID")) {
        pastDueOrCanceledCount += 1;
      }
    }
  }

  const paidProUsers = proMonthlyCount + proYearlyCount;
  const proUsers = paidProUsers + compedProUsers;
  const paidUltraUsers = ultraMonthlyCount + ultraYearlyCount;
  const ultraUsers = paidUltraUsers + compedUltraUsers;
  const paidSubscribers = paidProUsers + paidUltraUsers;
  const compedSubscribers = compedProUsers + compedUltraUsers;
  const activeSubscribers = proUsers + ultraUsers;
  const estimatedArrCents = estimatedMrrCents * 12;
  const conversionRatePercent = roundPercent1(paidSubscribers, totalUsers);

  // 2. Growth series: last 6 months in UTC-3
  const sixMonthBuckets = buildLastNMonthBuckets(6, now);
  const growthMap = new Map<string, PlatformGrowthPoint>(
    sixMonthBuckets.map((b) => [
      b.key,
      { bucket: b.key, label: b.label, newUsers: 0, proUsers: 0, ultraUsers: 0 },
    ])
  );

  for (const user of input.users) {
    const created = toDate(user.createdAt);
    const { key } = monthBucketKeyUTC3(created);
    const point = growthMap.get(key);
    if (point) {
      point.newUsers += 1;
      const activePlan = resolveActivePlan(user.subscription, now);
      if (activePlan === "ULTRA") {
        point.ultraUsers += 1;
      } else if (activePlan === "PRO") {
        point.proUsers += 1;
      }
    }
  }

  // 3. CRP Funnel & Directory
  let activeDirectoryProfiles = 0;
  let crpUnsubmitted = 0;
  let crpSubmitted = 0;
  let crpVerified = 0;
  let crpRejected = 0;

  for (const cfg of input.clinicConfigs) {
    if (cfg.directoryListed && cfg.bookingEnabled && cfg.crpVerificationStatus === "VERIFIED") {
      activeDirectoryProfiles += 1;
    }
    switch (cfg.crpVerificationStatus) {
      case "SUBMITTED":
        crpSubmitted += 1;
        break;
      case "VERIFIED":
        crpVerified += 1;
        break;
      case "REJECTED":
        crpRejected += 1;
        break;
      default:
        crpUnsubmitted += 1;
        break;
    }
  }

  // 4. Marketplace Commissions & Leads
  const leadCounts: Record<LeadStatus, number> = {
    BOOKED: 0,
    COMPLETED: 0,
    INVOICED: 0,
    PAID: 0,
    NO_SHOW_WAIVED: 0,
  };
  let pendingCommissionsCents = 0;
  let paidCommissionsCents = 0;
  let periodPaidCommissionsCents = 0;

  for (const lead of input.leads) {
    const status = (lead.status as LeadStatus) in leadCounts ? (lead.status as LeadStatus) : "BOOKED";
    leadCounts[status] += 1;
    if (status === "PAID") {
      paidCommissionsCents += lead.commissionCents;
      if (!rangeStart || toDate(lead.createdAt).getTime() >= rangeStart.getTime()) {
        periodPaidCommissionsCents += lead.commissionCents;
      }
    } else if (status === "BOOKED" || status === "COMPLETED" || status === "INVOICED") {
      pendingCommissionsCents += lead.commissionCents;
    }
  }

  // 5. WhatsApp Delivery Health
  const outboundLogs = input.whatsappLogs.filter((log) => log.direction === "OUTBOUND");
  let waDeliveredOrRead = 0;
  let waSent = 0;
  let waFailed = 0;
  let waQueued = 0;

  for (const log of outboundLogs) {
    if (log.status === "DELIVERED" || log.status === "READ" || log.status === "REPLIED") {
      waDeliveredOrRead += 1;
    } else if (log.status === "SENT") {
      waSent += 1;
    } else if (log.status === "FAILED") {
      waFailed += 1;
    } else {
      waQueued += 1;
    }
  }

  const whatsappDeliveryRatePercent = roundPercent1(waDeliveredOrRead + waSent, outboundLogs.length);

  // 6. AI Token Usage & Cost (filtered by selected range)
  const filteredAiLogs = rangeStart
    ? input.aiUsageLogs.filter((log) => toDate(log.createdAt).getTime() >= rangeStart.getTime())
    : input.aiUsageLogs;

  let totalAiRequests = 0;
  let successfulAiRequests = 0;
  let failedAiRequests = 0;
  let latencySum = 0;
  let latencyCount = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalThoughtTokens = 0;
  let totalCachedTokens = 0;
  let totalTokens = 0;
  let totalAiCostUsdMicros = 0;

  const modelCostMap = new Map<string, number>();
  const featureTokenMap = new Map<string, number>();

  const useDailyTokenBuckets = range === "7d" || range === "30d";
  const tokenBuckets = useDailyTokenBuckets
    ? buildLastNDayBuckets(range === "7d" ? 7 : 30, now)
    : buildLastNMonthBuckets(range === "90d" ? 3 : 6, now);

  const tokenSeriesMap = new Map<string, PlatformTokenUsagePoint>(
    tokenBuckets.map((b) => [
      b.key,
      {
        bucket: b.key,
        label: b.label,
        inputTokens: 0,
        outputTokens: 0,
        thoughtTokens: 0,
        totalTokens: 0,
        costBRL: 0,
        requests: 0,
      },
    ])
  );

  for (const log of filteredAiLogs) {
    totalAiRequests += 1;
    if (log.success) {
      successfulAiRequests += 1;
    } else {
      failedAiRequests += 1;
    }
    if (typeof log.latencyMs === "number" && log.latencyMs > 0) {
      latencySum += log.latencyMs;
      latencyCount += 1;
    }

    totalInputTokens += log.inputTokens;
    totalOutputTokens += log.outputTokens;
    totalThoughtTokens += log.thoughtTokens;
    totalCachedTokens += log.cachedTokens;
    totalTokens += log.totalTokens;
    totalAiCostUsdMicros += log.estimatedCostUsdMicros;

    modelCostMap.set(
      log.model,
      (modelCostMap.get(log.model) ?? 0) + log.estimatedCostUsdMicros
    );
    featureTokenMap.set(
      log.feature,
      (featureTokenMap.get(log.feature) ?? 0) + log.totalTokens
    );

    const d = toDate(log.createdAt);
    const { key, label } = useDailyTokenBuckets ? dayBucketKeyUTC3(d) : monthBucketKeyUTC3(d);
    let point = tokenSeriesMap.get(key);
    if (!point && range === "all") {
      point = {
        bucket: key,
        label,
        inputTokens: 0,
        outputTokens: 0,
        thoughtTokens: 0,
        totalTokens: 0,
        costBRL: 0,
        requests: 0,
      };
      tokenSeriesMap.set(key, point);
    }
    if (point) {
      point.inputTokens += log.inputTokens;
      point.outputTokens += log.outputTokens;
      point.thoughtTokens += log.thoughtTokens;
      point.totalTokens += log.totalTokens;
      point.requests += 1;
      const logCostBrl = (log.estimatedCostUsdMicros / 1_000_000) * usdToBrlRate;
      point.costBRL = Number((point.costBRL + logCostBrl).toFixed(4));
    }
  }

  const totalAiCostBrlCents = usdMicrosToBrlCents(totalAiCostUsdMicros, usdToBrlRate);
  const avgLatencyMs = latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0;
  const avgCostPerRequestUsdMicros =
    totalAiRequests > 0 ? Math.round(totalAiCostUsdMicros / totalAiRequests) : 0;
  const costPerProUserBrlCents =
    activeSubscribers > 0 ? Math.round(totalAiCostBrlCents / activeSubscribers) : 0;
  const costPerUltraUserBrlCents =
    ultraUsers > 0 ? Math.round(totalAiCostBrlCents / ultraUsers) : 0;

  // Prorate MRR to match selected range for apples-to-apples AI cost % of revenue
  const periodMonthsFactor =
    range === "7d" ? 7 / 30 : range === "30d" ? 1 : range === "90d" ? 3 : range === "6m" ? 6 : 1;
  const periodSubscriptionRevenueCents = Math.round(estimatedMrrCents * periodMonthsFactor);
  const totalPeriodRevenueCents = periodSubscriptionRevenueCents + periodPaidCommissionsCents;
  const aiCostToRevenuePercent = roundPercent1(totalAiCostBrlCents, totalPeriodRevenueCents);
  const estimatedNetMarginCents = totalPeriodRevenueCents - totalAiCostBrlCents;
  const estimatedNetMarginPercent =
    totalPeriodRevenueCents > 0
      ? roundPercent1(estimatedNetMarginCents, totalPeriodRevenueCents)
      : 0;

  // 7. Revenue vs AI Cost 6-month series (UTC-3)
  const monthlyAiCostMicros = new Map<string, number>();
  for (const log of input.aiUsageLogs) {
    const { key } = monthBucketKeyUTC3(toDate(log.createdAt));
    monthlyAiCostMicros.set(key, (monthlyAiCostMicros.get(key) ?? 0) + log.estimatedCostUsdMicros);
  }

  const monthlyCommissionsCents = new Map<string, number>();
  for (const lead of input.leads) {
    if (lead.status === "PAID") {
      const { key } = monthBucketKeyUTC3(toDate(lead.createdAt));
      monthlyCommissionsCents.set(
        key,
        (monthlyCommissionsCents.get(key) ?? 0) + lead.commissionCents
      );
    }
  }

  const revenueVsCostSeries: PlatformRevenueVsCostPoint[] = sixMonthBuckets.map((b) => {
    // Active Pro users who existed by the end of bucket month (approximate MRR curve)
    const [yStr, mStr] = b.key.split("-");
    const bucketEndMs = buildUTC3Date(Number(yStr), Number(mStr), 1, 0, 0).getTime();
    let bucketMrrCents = 0;
    for (const user of input.users) {
      if (toDate(user.createdAt).getTime() < bucketEndMs) {
        bucketMrrCents += getMonthlySubscriptionRevenueCents(user.subscription, now);
      }
    }
    const totalRevCents = bucketMrrCents + (monthlyCommissionsCents.get(b.key) ?? 0);
    const costBrlCents = usdMicrosToBrlCents(monthlyAiCostMicros.get(b.key) ?? 0, usdToBrlRate);
    const revenueBRL = Number((totalRevCents / 100).toFixed(2));
    const aiCostBRL = Number((costBrlCents / 100).toFixed(2));
    const netMarginBRL = Number(((totalRevCents - costBrlCents) / 100).toFixed(2));
    return {
      bucket: b.key,
      label: b.label,
      revenueBRL,
      aiCostBRL,
      netMarginBRL,
    };
  });

  // 8. Cost by Model & Usage by Feature
  const costByModel: AnalyticsCategoryPoint[] = Array.from(modelCostMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([model, costMicros], idx) => ({
      key: model,
      label: getGeminiModelRate(model).label,
      value: Number((((costMicros / 1_000_000) * usdToBrlRate)).toFixed(4)),
      color: MODEL_COLORS[idx % MODEL_COLORS.length],
    }))
    .filter((item) => item.value > 0);

  const usageByFeature: AnalyticsCategoryPoint[] = Array.from(featureTokenMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([feature, tokens], idx) => ({
      key: feature,
      label: formatAiFeatureLabel(feature),
      value: tokens,
      color: idx === 0 ? "#005EFF" : "#0D9488",
    }))
    .filter((item) => item.value > 0);

  return {
    range,
    usdToBrlRate,
    kpis: {
      totalUsers,
      proUsers,
      paidProUsers,
      compedProUsers,
      ultraUsers,
      paidUltraUsers,
      compedUltraUsers,
      paidSubscribers,
      compedSubscribers,
      activeSubscribers,
      freeUsers,
      conversionRatePercent,
      estimatedMrrCents,
      estimatedArrCents,
      paidCommissionsCents,
      pendingCommissionsCents,
      totalPeriodRevenueCents,
      totalAiRequests,
      successfulAiRequests,
      failedAiRequests,
      avgLatencyMs,
      totalInputTokens,
      totalOutputTokens,
      totalThoughtTokens,
      totalCachedTokens,
      totalTokens,
      totalAiCostUsdMicros,
      totalAiCostBrlCents,
      avgCostPerRequestUsdMicros,
      costPerProUserBrlCents,
      costPerUltraUserBrlCents,
      aiCostToRevenuePercent,
      estimatedNetMarginCents,
      estimatedNetMarginPercent,
      totalAppointments: input.totalAppointmentsCount,
      activeDirectoryProfiles,
      pendingCrpCount: crpSubmitted,
      verifiedCrpCount: crpVerified,
      totalLeads: input.leads.length,
      whatsappDeliveryRatePercent,
      whatsappFailedCount: waFailed,
    },
    revenueVsCostSeries,
    tokenUsageSeries: Array.from(tokenSeriesMap.values()).sort((a, b) =>
      a.bucket.localeCompare(b.bucket)
    ),
    growthSeries: Array.from(growthMap.values()),
    planBreakdown: [
      { key: "FREE", label: "Plano Gratuito", value: Math.max(0, freeUsers - pastDueOrCanceledCount), color: "#94A3B8" },
      { key: "PRO_MONTHLY", label: "Pro Mensal (Pago)", value: proMonthlyCount, color: "#005EFF" },
      { key: "PRO_YEARLY", label: "Pro Anual (Pago)", value: proYearlyCount, color: "#0D9488" },
      { key: "PRO_COMPED", label: "Pro Cortesia", value: compedProUsers, color: "#38BDF8" },
      { key: "ULTRA_MONTHLY", label: "Ultra Mensal (Pago)", value: ultraMonthlyCount, color: "#6366F1" },
      { key: "ULTRA_YEARLY", label: "Ultra Anual (Pago)", value: ultraYearlyCount, color: "#7C3AED" },
      { key: "ULTRA_COMPED", label: "Ultra Cortesia", value: compedUltraUsers, color: "#A855F7" },
      { key: "CHURNED", label: "Cancelado / Pendente", value: pastDueOrCanceledCount, color: "#F59E0B" },
    ].filter((item) => item.value > 0),
    costByModel,
    usageByFeature,
    crpFunnel: [
      { key: "VERIFIED", label: "Verificados", value: crpVerified, color: "#0D9488" },
      { key: "SUBMITTED", label: "Pendentes", value: crpSubmitted, color: "#005EFF" },
      { key: "REJECTED", label: "Recusados", value: crpRejected, color: "#C62828" },
      { key: "UNSUBMITTED", label: "Não enviado", value: crpUnsubmitted, color: "#CBD5E1" },
    ],
    whatsappHealthBreakdown: [
      { key: "DELIVERED", label: "Entregue / Lido", value: waDeliveredOrRead, color: "#0D9488" },
      { key: "SENT", label: "Enviado", value: waSent, color: "#005EFF" },
      { key: "QUEUED", label: "Na fila", value: waQueued, color: "#F59E0B" },
      { key: "FAILED", label: "Falhou", value: waFailed, color: "#C62828" },
    ].filter((item) => item.value > 0),
    leadStatusBreakdown: [
      { key: "BOOKED", label: "Agendado", value: leadCounts.BOOKED, color: "#6366F1" },
      { key: "COMPLETED", label: "Realizado", value: leadCounts.COMPLETED, color: "#005EFF" },
      { key: "INVOICED", label: "Faturado", value: leadCounts.INVOICED, color: "#F59E0B" },
      { key: "PAID", label: "Pago", value: leadCounts.PAID, color: "#0D9488" },
      { key: "NO_SHOW_WAIVED", label: "Isento", value: leadCounts.NO_SHOW_WAIVED, color: "#94A3B8" },
    ].filter((item) => item.value > 0),
  };
}
