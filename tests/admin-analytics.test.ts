import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateTokenCostUsdMicros,
  DEFAULT_USD_TO_BRL_RATE,
  formatBrlFromMicros,
  formatCompactTokens,
  formatUsdFromMicros,
  getGeminiModelRate,
  resolveUsdToBrlRate,
  usdMicrosToBrlCents,
} from "@/modules/assistant/domain/ai-pricing";
import { computePlatformAnalytics, type PlatformAnalyticsInput } from "@/modules/admin/application/analytics";
import {
  adminRevokeSessionSchema,
  adminSubscriptionOverrideSchema,
  adminUpdateLeadStatusSchema,
  adminUpdateUserRoleSchema,
  buildAdminLeadsCsv,
  sanitizeAdminCsvCell,
} from "@/modules/admin/presentation/schemas/admin.schema";
import { buildUTC3Date } from "@/shared/datetime/date-utils";

describe("ai-pricing", () => {
  it("calculates exact micro-dollar cost for gemini-4-hydrogen including thinking and cached tokens", () => {
    // 100k input (20k cached => 80k billable @ $0.30/1M + 20k @ $0.075/1M)
    // + 10k output + 5k thinking (15k @ $2.50/1M)
    // = 24,000 + 1,500 + 37,500 = 63,000 micros ($0.063)
    const micros = calculateTokenCostUsdMicros({
      model: "gemini-4-hydrogen",
      inputTokens: 100_000,
      cachedTokens: 20_000,
      outputTokens: 10_000,
      thoughtTokens: 5_000,
    });
    assert.equal(micros, 63_000);
  });

  it("uses lower pricing tier for gemini-3.5-flash-lite", () => {
    const micros = calculateTokenCostUsdMicros({
      model: "gemini-3.5-flash-lite",
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    // $0.10 + $0.40 = $0.50 = 500,000 micros
    assert.equal(micros, 500_000);
  });

  it("falls back safely on unknown model names and converts USD micros to BRL cents", () => {
    const rate = getGeminiModelRate("models/custom-experimental-model");
    assert.equal(rate.inputUsdPer1M, 0.3);
    assert.equal(usdMicrosToBrlCents(1_000_000, 5.5), 550);
    assert.equal(resolveUsdToBrlRate("6,10"), 6.1);
    assert.equal(resolveUsdToBrlRate("invalid"), DEFAULT_USD_TO_BRL_RATE);
    assert.match(formatUsdFromMicros(50_000), /^US\$\s0,0500$/);
    assert.match(formatBrlFromMicros(1_000_000, 5.0), /^R\$\s5,00$/);
    assert.equal(formatCompactTokens(1_500_000), "1,5 mi");
  });
});

describe("computePlatformAnalytics", () => {
  it("computes MRR from Stripe-paid Pro only (excluding cortesia), ARR, token cost, and net margin", () => {
    const now = buildUTC3Date(2026, 11, 13, 12, 0); // 13/12/2026 12:00 UTC-3

    const input: PlatformAnalyticsInput = {
      users: [
        {
          id: "u-pro-monthly",
          name: "Dra. Ana",
          email: "ana@example.com",
          createdAt: buildUTC3Date(2026, 10, 5, 10, 0),
          subscription: {
            plan: "PRO",
            status: "ACTIVE",
            interval: "monthly",
            stripeSubscriptionId: "sub_paid_monthly_1",
            currentPeriodEnd: buildUTC3Date(2027, 0, 5, 10, 0),
          },
        },
        {
          id: "u-pro-yearly",
          name: "Dr. Bruno",
          email: "bruno@example.com",
          createdAt: buildUTC3Date(2026, 11, 1, 10, 0),
          subscription: {
            plan: "PRO",
            status: "ACTIVE",
            interval: "yearly",
            stripeSubscriptionId: "sub_paid_yearly_1",
            currentPeriodEnd: buildUTC3Date(2027, 11, 1, 10, 0),
          },
        },
        {
          id: "u-pro-comped",
          name: "Cortesia VIP",
          email: "vip@example.com",
          createdAt: buildUTC3Date(2026, 11, 2, 10, 0),
          subscription: {
            plan: "PRO",
            status: "ACTIVE",
            interval: "yearly",
            stripeSubscriptionId: null,
            currentPeriodEnd: buildUTC3Date(2027, 11, 2, 10, 0),
          },
        },
        {
          id: "u-free",
          name: "Carla",
          email: "carla@example.com",
          createdAt: buildUTC3Date(2026, 11, 10, 10, 0),
          subscription: null,
        },
      ],
      totalAppointmentsCount: 42,
      clinicConfigs: [
        { directoryListed: true, bookingEnabled: true, crpVerificationStatus: "VERIFIED" },
        { directoryListed: false, bookingEnabled: true, crpVerificationStatus: "SUBMITTED" },
      ],
      leads: [
        {
          status: "PAID",
          commissionCents: 4000,
          sessionPriceCents: 20000,
          createdAt: buildUTC3Date(2026, 11, 10, 9, 0),
        },
        {
          status: "INVOICED",
          commissionCents: 3000,
          sessionPriceCents: 15000,
          createdAt: buildUTC3Date(2026, 11, 11, 9, 0),
        },
      ],
      whatsappLogs: [
        { status: "DELIVERED", direction: "OUTBOUND" },
        { status: "FAILED", direction: "OUTBOUND" },
      ],
      aiUsageLogs: [
        {
          userId: "u-pro-monthly",
          feature: "COPILOT",
          model: "gemini-4-hydrogen",
          inputTokens: 100_000,
          outputTokens: 20_000,
          thoughtTokens: 5_000,
          cachedTokens: 0,
          totalTokens: 125_000,
          estimatedCostUsdMicros: 1_000_000, // $1.00 => R$ 5,00 at rate 5.0
          latencyMs: 1200,
          success: true,
          createdAt: buildUTC3Date(2026, 11, 12, 15, 0),
        },
        {
          userId: "u-pro-yearly",
          feature: "CRP_CHECK",
          model: "gemini-3.5-flash-lite",
          inputTokens: 50_000,
          outputTokens: 2_000,
          thoughtTokens: 0,
          cachedTokens: 0,
          totalTokens: 52_000,
          estimatedCostUsdMicros: 200_000, // $0.20 => R$ 1,00 at rate 5.0
          latencyMs: 800,
          success: true,
          createdAt: buildUTC3Date(2026, 11, 12, 16, 0),
        },
      ],
    };

    const result = computePlatformAnalytics(input, "30d", 5.0, now);

    // MRR = 3990 (Pro monthly) + Math.round(38280 / 12) = 3990 + 3190 = 7180 (comped Pro excluded!)
    assert.equal(result.kpis.totalUsers, 4);
    assert.equal(result.kpis.paidProUsers, 2);
    assert.equal(result.kpis.compedProUsers, 1);
    assert.equal(result.kpis.proUsers, 3);
    assert.equal(result.kpis.estimatedMrrCents, 7180);
    assert.equal(result.kpis.paidCommissionsCents, 4000);
    assert.equal(result.kpis.pendingCommissionsCents, 3000);

    // Total 30d revenue = 7180 (MRR) + 4000 (paid commission in 30d) = 11180 cents (R$ 111,80)
    assert.equal(result.kpis.totalPeriodRevenueCents, 11180);

    // Total AI cost = 1,200,000 micros * 5.0 = R$ 6,00 = 600 cents
    assert.equal(result.kpis.totalAiCostUsdMicros, 1_200_000);
    assert.equal(result.kpis.totalAiCostBrlCents, 600);
    assert.equal(result.kpis.estimatedNetMarginCents, 11180 - 600);
    assert.equal(result.kpis.avgLatencyMs, 1000);
    assert.equal(result.kpis.whatsappDeliveryRatePercent, 50);
  });

  it("differentiates Pro and Ultra subscribers across KPIs, growth series, and plan breakdown", () => {
    const now = buildUTC3Date(2026, 11, 13, 12, 0); // Dez/26

    const input: PlatformAnalyticsInput = {
      users: [
        {
          id: "u-pro-paid",
          name: "Dra. Pro",
          email: "pro@example.com",
          createdAt: buildUTC3Date(2026, 11, 1, 10, 0),
          subscription: {
            plan: "PRO",
            status: "ACTIVE",
            interval: "monthly",
            stripeSubscriptionId: "sub_pro_1",
            currentPeriodEnd: buildUTC3Date(2027, 0, 1, 10, 0),
          },
        },
        {
          id: "u-pro-comped",
          name: "Pro Cortesia",
          email: "procortesia@example.com",
          createdAt: buildUTC3Date(2026, 11, 2, 10, 0),
          subscription: {
            plan: "PRO",
            status: "ACTIVE",
            interval: "yearly",
            stripeSubscriptionId: null,
            currentPeriodEnd: buildUTC3Date(2027, 11, 2, 10, 0),
          },
        },
        {
          id: "u-ultra-paid",
          name: "Dr. Ultra",
          email: "ultra@example.com",
          createdAt: buildUTC3Date(2026, 11, 3, 10, 0),
          subscription: {
            plan: "ULTRA",
            status: "ACTIVE",
            interval: "monthly",
            stripeSubscriptionId: "sub_ultra_1",
            currentPeriodEnd: buildUTC3Date(2027, 0, 3, 10, 0),
          },
        },
        {
          id: "u-ultra-comped",
          name: "Ultra Cortesia",
          email: "ultracortesia@example.com",
          createdAt: buildUTC3Date(2026, 11, 4, 10, 0),
          subscription: {
            plan: "ULTRA",
            status: "ACTIVE",
            interval: "yearly",
            stripeSubscriptionId: null,
            currentPeriodEnd: buildUTC3Date(2027, 11, 4, 10, 0),
          },
        },
        {
          id: "u-free",
          name: "Gratuito",
          email: "free@example.com",
          createdAt: buildUTC3Date(2026, 11, 5, 10, 0),
          subscription: null,
        },
      ],
      totalAppointmentsCount: 10,
      clinicConfigs: [],
      leads: [],
      whatsappLogs: [],
      aiUsageLogs: [
        {
          userId: "u-ultra-paid",
          feature: "COPILOT",
          model: "gemini-4-hydrogen",
          inputTokens: 10_000,
          outputTokens: 2_000,
          thoughtTokens: 0,
          cachedTokens: 0,
          totalTokens: 12_000,
          estimatedCostUsdMicros: 200_000, // $0.20 => R$ 1,00 = 100 cents at rate 5.0
          latencyMs: 900,
          success: true,
          createdAt: buildUTC3Date(2026, 11, 12, 15, 0),
        },
      ],
    };

    const result = computePlatformAnalytics(input, "30d", 5.0, now);

    assert.equal(result.kpis.totalUsers, 5);
    assert.equal(result.kpis.proUsers, 2);
    assert.equal(result.kpis.paidProUsers, 1);
    assert.equal(result.kpis.compedProUsers, 1);
    assert.equal(result.kpis.ultraUsers, 2);
    assert.equal(result.kpis.paidUltraUsers, 1);
    assert.equal(result.kpis.compedUltraUsers, 1);
    assert.equal(result.kpis.paidSubscribers, 2);
    assert.equal(result.kpis.compedSubscribers, 2);
    assert.equal(result.kpis.activeSubscribers, 4);
    assert.equal(result.kpis.freeUsers, 1);
    // MRR = 3990 (Pro monthly) + 6990 (Ultra monthly) = 10980
    assert.equal(result.kpis.estimatedMrrCents, 10980);
    // AI cost = 100 cents / 2 Ultra users = 50 cents
    assert.equal(result.kpis.costPerUltraUserBrlCents, 50);

    const decPoint = result.growthSeries.find((p) => p.bucket === "2026-12");
    assert.ok(decPoint);
    assert.equal(decPoint.newUsers, 5);
    assert.equal(decPoint.proUsers, 2);
    assert.equal(decPoint.ultraUsers, 2);

    const breakdownByKey = Object.fromEntries(result.planBreakdown.map((p) => [p.key, p.value]));
    assert.deepEqual(breakdownByKey, {
      FREE: 1,
      PRO_MONTHLY: 1,
      PRO_COMPED: 1,
      ULTRA_MONTHLY: 1,
      ULTRA_COMPED: 1,
    });
  });
});

describe("admin-validations", () => {
  it("validates subscription override, session revocation, and lead status schemas", () => {
    const validUuid = "11111111-1111-4111-8111-111111111111";
    assert.equal(
      adminSubscriptionOverrideSchema.safeParse({
        userId: validUuid,
        action: "GRANT_PRO",
        durationDays: 90,
      }).success,
      true
    );
    assert.equal(
      adminSubscriptionOverrideSchema.safeParse({
        userId: validUuid,
        action: "GRANT_ULTRA",
        durationDays: 365,
      }).success,
      true
    );
    assert.equal(
      adminUpdateUserRoleSchema.safeParse({
        userId: validUuid,
        role: "PROFESSIONAL",
        crpCode: "06/123456",
      }).success,
      true
    );
    assert.equal(
      adminUpdateUserRoleSchema.safeParse({
        userId: validUuid,
        role: "PATIENT",
      }).success,
      true
    );
    assert.equal(
      adminRevokeSessionSchema.safeParse({ userId: "not-a-uuid" }).success,
      false
    );
    assert.equal(
      adminUpdateLeadStatusSchema.safeParse({ leadId: validUuid, status: "PAID" }).success,
      true
    );
    assert.equal(
      adminUpdateLeadStatusSchema.safeParse({ leadId: validUuid, status: "UNKNOWN" }).success,
      false
    );
  });

  it("neutralizes CSV formula injection prefixes and emits UTF-8 BOM semicolon CSV", () => {
    assert.equal(sanitizeAdminCsvCell("=CMD|' /C calc'!A0"), `"'=CMD|' /C calc'!A0"`);
    assert.equal(sanitizeAdminCsvCell("+1234"), `"'+1234"`);
    const csv = buildAdminLeadsCsv([
      {
        id: "lead-1",
        createdAt: buildUTC3Date(2026, 11, 13, 10, 0),
        clinicianName: "=SUM(A1:A2)",
        clinicianEmail: "psi@example.com",
        crpCode: "06/123456",
        source: "MARKETPLACE",
        sessionPriceCents: 20000,
        commissionPercent: 20,
        commissionCents: 4000,
        status: "PAID",
      },
    ]);
    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes(`"'=SUM(A1:A2)"`));
    assert.ok(csv.includes(`"13/12/26"`));
    assert.ok(csv.includes(`"40,00"`));
  });
});
