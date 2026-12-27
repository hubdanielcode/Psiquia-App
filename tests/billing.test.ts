import test from "node:test";
import assert from "node:assert/strict";
import {
  BILLING_PLANS,
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  checkoutPlanSchema,
  formatPlanLabel,
  formatSubscriptionStatusLabel,
  getMarketplaceCommissionPercent,
  getRemainingFreeAppointments,
  isProSubscription,
  isUltraSubscription,
  normalizeStripeStatus,
  resolveActivePlan,
  resolveIntervalFromPriceId,
  resolvePlanAndIntervalFromPriceId,
} from "@/modules/billing/domain/billing";

test("checkoutPlanSchema accepts monthly and yearly and rejects invalid intervals", () => {
  const monthly = checkoutPlanSchema.safeParse({ interval: "monthly" });
  assert.equal(monthly.success, true);
  if (monthly.success) assert.equal(monthly.data.interval, "monthly");

  const yearly = checkoutPlanSchema.safeParse({ interval: "yearly" });
  assert.equal(yearly.success, true);
  if (yearly.success) assert.equal(yearly.data.interval, "yearly");

  for (const invalid of ["weekly", "MONTHLY", "", null, undefined, 123]) {
    const res = checkoutPlanSchema.safeParse({ interval: invalid });
    assert.equal(res.success, false, `Expected interval=${String(invalid)} to fail`);
  }
});

test("normalizeStripeStatus maps Stripe statuses to internal SubscriptionStatus", () => {
  assert.equal(normalizeStripeStatus("active"), "ACTIVE");
  assert.equal(normalizeStripeStatus("  TRIALING "), "TRIALING");
  assert.equal(normalizeStripeStatus("past_due"), "PAST_DUE");
  assert.equal(normalizeStripeStatus("canceled"), "CANCELED");
  assert.equal(normalizeStripeStatus("unpaid"), "UNPAID");
  assert.equal(normalizeStripeStatus("incomplete"), "INCOMPLETE");
  assert.equal(normalizeStripeStatus("incomplete_expired"), "CANCELED");
  assert.equal(normalizeStripeStatus("paused"), "INACTIVE");
  assert.equal(normalizeStripeStatus("unknown_status"), "INACTIVE");
  assert.equal(normalizeStripeStatus(""), "INACTIVE");
  assert.equal(normalizeStripeStatus(null), "INACTIVE");
  assert.equal(normalizeStripeStatus(undefined), "INACTIVE");
});

test("isProSubscription enforces active/trialing statuses and respects period end with 24h grace", () => {
  const now = new Date("2026-12-05T15:00:00.000Z");

  // Active & future period end (Date and ISO string) -> true
  assert.equal(isProSubscription({ status: "ACTIVE", currentPeriodEnd: new Date("2027-01-05T15:00:00.000Z") }, now), true);
  assert.equal(isProSubscription({ status: "  active ", currentPeriodEnd: "2027-01-05T15:00:00.000Z" }, now), true);

  // Trialing without period end or with unparseable period end -> true
  assert.equal(isProSubscription({ status: "TRIALING" }, now), true);
  assert.equal(isProSubscription({ status: " trialing ", currentPeriodEnd: "not-a-date" }, now), true);

  // Exact 24h boundary past currentPeriodEnd -> still true
  assert.equal(isProSubscription({ status: "ACTIVE", currentPeriodEnd: new Date("2026-12-04T15:00:00.000Z") }, now), true);

  // Within 24h grace window past currentPeriodEnd -> still true
  assert.equal(isProSubscription({ status: "ACTIVE", currentPeriodEnd: new Date("2026-12-04T20:00:00.000Z") }, now), true);

  // 1 second beyond 24h grace window -> false (both ACTIVE and TRIALING)
  assert.equal(isProSubscription({ status: "ACTIVE", currentPeriodEnd: new Date("2026-12-04T14:59:59.000Z") }, now), false);
  assert.equal(isProSubscription({ status: "TRIALING", currentPeriodEnd: new Date("2026-12-04T14:59:59.000Z") }, now), false);
  // ACTIVE with null currentPeriodEnd -> still entitled
  assert.equal(isProSubscription({ status: "ACTIVE", currentPeriodEnd: null }, now), true);

  // Non-entitled statuses -> false
  for (const status of ["INACTIVE", "PAST_DUE", "CANCELED", "UNPAID", "INCOMPLETE", ""]) {
    assert.equal(
      isProSubscription({ status, currentPeriodEnd: new Date("2027-01-05T15:00:00.000Z") }, now),
      false,
      `Expected status=${status} not to grant Pro`,
    );
  }

  assert.equal(isProSubscription(null, now), false);
  assert.equal(isProSubscription(undefined, now), false);
});

test("canCreateAppointment and getRemainingFreeAppointments enforce exact 25-appointment Free limit", () => {
  assert.equal(FREE_APPOINTMENT_LIMIT, 25);

  // Free user below, negative, and at exact boundaries
  assert.equal(canCreateAppointment(false, 0), true);
  assert.equal(getRemainingFreeAppointments(false, 0), 25);
  assert.equal(getRemainingFreeAppointments(false, -5), 25);

  assert.equal(canCreateAppointment(false, 24), true);
  assert.equal(getRemainingFreeAppointments(false, 24), 1);

  assert.equal(canCreateAppointment(false, 25), false);
  assert.equal(getRemainingFreeAppointments(false, 25), 0);

  assert.equal(canCreateAppointment(false, 40), false);
  assert.equal(getRemainingFreeAppointments(false, 40), 0);

  // Pro user is unlimited
  assert.equal(canCreateAppointment(true, 0), true);
  assert.equal(canCreateAppointment(true, 25), true);
  assert.equal(canCreateAppointment(true, 500), true);
  assert.equal(getRemainingFreeAppointments(true, 25), null);
});

test("resolveIntervalFromPriceId identifies monthly, yearly, partial env, and unknown price IDs", () => {
  const env = {
    monthlyPriceId: "price_monthly_123",
    yearlyPriceId: "price_yearly_456",
  };

  assert.equal(resolveIntervalFromPriceId("price_monthly_123", env), "monthly");
  assert.equal(resolveIntervalFromPriceId("price_yearly_456", env), "yearly");
  // Partial env configurations
  assert.equal(resolveIntervalFromPriceId("price_monthly_123", { monthlyPriceId: "price_monthly_123" }), "monthly");
  assert.equal(resolveIntervalFromPriceId("price_yearly_456", { yearlyPriceId: "price_yearly_456" }), "yearly");
  assert.equal(resolveIntervalFromPriceId("price_yearly_456", { monthlyPriceId: "price_monthly_123" }), null);
  assert.equal(resolveIntervalFromPriceId("price_other", env), null);
  assert.equal(resolveIntervalFromPriceId("", env), null);
  assert.equal(resolveIntervalFromPriceId(null, env), null);
  assert.equal(resolveIntervalFromPriceId(undefined, env), null);
  assert.equal(resolveIntervalFromPriceId("price_monthly_123"), null);
});

test("formatSubscriptionStatusLabel returns PT-BR labels for every status and cancelAtPeriodEnd combination", () => {
  assert.equal(formatSubscriptionStatusLabel("ACTIVE", false), "Ativa");
  assert.equal(formatSubscriptionStatusLabel("ACTIVE", true), "Cancelamento agendado");
  assert.equal(formatSubscriptionStatusLabel("TRIALING", false), "Período de teste");
  assert.equal(formatSubscriptionStatusLabel("TRIALING", true), "Cancelamento agendado");
  assert.equal(formatSubscriptionStatusLabel("PAST_DUE", false), "Pagamento pendente");
  assert.equal(formatSubscriptionStatusLabel("PAST_DUE", true), "Pagamento pendente");
  assert.equal(formatSubscriptionStatusLabel("UNPAID", false), "Em atraso");
  assert.equal(formatSubscriptionStatusLabel("INCOMPLETE", false), "Aguardando pagamento");
  assert.equal(formatSubscriptionStatusLabel("CANCELED", true), "Cancelada");
  assert.equal(formatSubscriptionStatusLabel("INACTIVE", true), "Plano gratuito");

  // Sanity check BRL pricing configuration and plan metadata (3-tier: Free, Pro, Ultra)
  assert.equal(BILLING_PLANS.PRO.monthly.amountCents, 4990);
  assert.equal(BILLING_PLANS.PRO.monthly.regularAmountCents, 6990);
  assert.equal(BILLING_PLANS.PRO.yearly.amountCents, 47880);
  assert.equal(BILLING_PLANS.PRO.yearly.priceLabel, "R$ 478,80");
  assert.equal(BILLING_PLANS.PRO.yearly.regularAmountCents, 67080);
  assert.equal(BILLING_PLANS.PRO.yearly.regularPriceLabel, "R$ 670,80");
  assert.equal(BILLING_PLANS.PRO.yearly.savingsBadge, "20% OFF");
  assert.equal(BILLING_PLANS.ULTRA.monthly.amountCents, 7990);
  assert.equal(BILLING_PLANS.ULTRA.monthly.regularAmountCents, 9990);
  assert.equal(BILLING_PLANS.ULTRA.yearly.amountCents, 76680);
  assert.equal(BILLING_PLANS.ULTRA.yearly.priceLabel, "R$ 766,80");
  assert.equal(BILLING_PLANS.ULTRA.yearly.regularAmountCents, 95880);
  assert.equal(BILLING_PLANS.ULTRA.yearly.regularPriceLabel, "R$ 958,80");
  assert.equal(BILLING_PLANS.ULTRA.yearly.savingsBadge, "20% OFF");
  assert.ok(BILLING_PLANS.FREE.features.some((f) => f.includes(String(FREE_APPOINTMENT_LIMIT))));
  assert.ok(BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("séries recorrentes")));
  assert.ok(BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("/agendar/")));
  assert.ok(BILLING_PLANS.PRO.features.some((f) => f.includes("AES-256-GCM")));
  assert.ok(BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("receita saúde")));
  assert.ok(BILLING_PLANS.ULTRA.features.some((f) => f.toLowerCase().includes("assistente virtual")));
  assert.ok(BILLING_PLANS.ULTRA.features.some((f) => f.toLowerCase().includes("gemini")));
  assert.ok(BILLING_PLANS.ULTRA.features.some((f) => f.toLowerCase().includes("whatsapp")));
  assert.ok(BILLING_PLANS.ULTRA.features.some((f) => f.toLowerCase().includes("google calendar")));
  assert.ok(BILLING_PLANS.ULTRA.features.some((f) => f.includes("15%")));
});

test("3-tier plan resolution distinguishes FREE, PRO, and ULTRA plus 20%/15% commission", () => {
  const now = new Date("2026-06-15T12:00:00.000Z");
  const future = new Date("2026-07-15T12:00:00.000Z");

  assert.equal(resolveActivePlan(null, now), "FREE");
  assert.equal(resolveActivePlan({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: future }, now), "PRO");
  assert.equal(resolveActivePlan({ plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: future }, now), "ULTRA");

  // Ultra grants both Pro and Ultra access; Pro grants Pro only
  assert.equal(isProSubscription({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: future }, now), true);
  assert.equal(isUltraSubscription({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: future }, now), false);
  assert.equal(isProSubscription({ plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: future }, now), true);
  assert.equal(isUltraSubscription({ plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: future }, now), true);

  // Commission: 20% on Pro/Free, 15% on Ultra
  assert.equal(getMarketplaceCommissionPercent({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: future }, now), 20);
  assert.equal(getMarketplaceCommissionPercent({ plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: future }, now), 15);
  assert.equal(getMarketplaceCommissionPercent(null, now), 20);

  // Price ID resolution across all 4 paid variants
  const env = {
    monthlyPriceId: "price_pro_m",
    yearlyPriceId: "price_pro_y",
    ultraMonthlyPriceId: "price_ultra_m",
    ultraYearlyPriceId: "price_ultra_y",
  };
  assert.deepEqual(resolvePlanAndIntervalFromPriceId("price_pro_m", env), { plan: "PRO", interval: "monthly" });
  assert.deepEqual(resolvePlanAndIntervalFromPriceId("price_pro_y", env), { plan: "PRO", interval: "yearly" });
  assert.deepEqual(resolvePlanAndIntervalFromPriceId("price_ultra_m", env), { plan: "ULTRA", interval: "monthly" });
  assert.deepEqual(resolvePlanAndIntervalFromPriceId("price_ultra_y", env), { plan: "ULTRA", interval: "yearly" });
  assert.equal(resolvePlanAndIntervalFromPriceId("price_unknown", env), null);

  // Checkout schema supports PRO/ULTRA x monthly/yearly
  const ultraYearly = checkoutPlanSchema.safeParse({ tier: "ULTRA", interval: "yearly" });
  assert.equal(ultraYearly.success, true);
  if (ultraYearly.success) {
    assert.equal(ultraYearly.data.tier, "ULTRA");
    assert.equal(ultraYearly.data.interval, "yearly");
  }

  assert.equal(formatPlanLabel("FREE", null), "Plano Gratuito");
  assert.equal(formatPlanLabel("PRO", "monthly"), "Psiquia Pro (Mensal)");
  assert.equal(formatPlanLabel("PRO", "yearly"), "Psiquia Pro (Anual)");
  assert.equal(formatPlanLabel("ULTRA", "monthly"), "Psiquia Ultra (Mensal)");
  assert.equal(formatPlanLabel("ULTRA", "yearly"), "Psiquia Ultra (Anual)");
});
