import test from "node:test";
import assert from "node:assert/strict";
import {
  BILLING_PLANS,
  FREE_APPOINTMENT_LIMIT,
  canCreateAppointment,
  checkoutPlanSchema,
  formatSubscriptionStatusLabel,
  getRemainingFreeAppointments,
  isProSubscription,
  normalizeStripeStatus,
  resolveIntervalFromPriceId,
} from "../billing";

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
  assert.equal(
    isProSubscription(
      { status: "ACTIVE", currentPeriodEnd: new Date("2027-01-05T15:00:00.000Z") },
      now
    ),
    true
  );
  assert.equal(
    isProSubscription(
      { status: "  active ", currentPeriodEnd: "2027-01-05T15:00:00.000Z" },
      now
    ),
    true
  );

  // Trialing without period end or with unparseable period end -> true
  assert.equal(isProSubscription({ status: "TRIALING" }, now), true);
  assert.equal(
    isProSubscription({ status: " trialing ", currentPeriodEnd: "not-a-date" }, now),
    true
  );

  // Exact 24h boundary past currentPeriodEnd -> still true
  assert.equal(
    isProSubscription(
      { status: "ACTIVE", currentPeriodEnd: new Date("2026-12-04T15:00:00.000Z") },
      now
    ),
    true
  );

  // Within 24h grace window past currentPeriodEnd -> still true
  assert.equal(
    isProSubscription(
      { status: "ACTIVE", currentPeriodEnd: new Date("2026-12-04T20:00:00.000Z") },
      now
    ),
    true
  );

  // 1 second beyond 24h grace window -> false (both ACTIVE and TRIALING)
  assert.equal(
    isProSubscription(
      { status: "ACTIVE", currentPeriodEnd: new Date("2026-12-04T14:59:59.000Z") },
      now
    ),
    false
  );
  assert.equal(
    isProSubscription(
      { status: "TRIALING", currentPeriodEnd: new Date("2026-12-04T14:59:59.000Z") },
      now
    ),
    false
  );
  // ACTIVE with null currentPeriodEnd -> still entitled
  assert.equal(isProSubscription({ status: "ACTIVE", currentPeriodEnd: null }, now), true);

  // Non-entitled statuses -> false
  for (const status of ["INACTIVE", "PAST_DUE", "CANCELED", "UNPAID", "INCOMPLETE", ""]) {
    assert.equal(
      isProSubscription(
        { status, currentPeriodEnd: new Date("2027-01-05T15:00:00.000Z") },
        now
      ),
      false,
      `Expected status=${status} not to grant Pro`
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
  assert.equal(
    resolveIntervalFromPriceId("price_monthly_123", { monthlyPriceId: "price_monthly_123" }),
    "monthly"
  );
  assert.equal(
    resolveIntervalFromPriceId("price_yearly_456", { yearlyPriceId: "price_yearly_456" }),
    "yearly"
  );
  assert.equal(
    resolveIntervalFromPriceId("price_yearly_456", { monthlyPriceId: "price_monthly_123" }),
    null
  );
  assert.equal(resolveIntervalFromPriceId("price_other", env), null);
  assert.equal(resolveIntervalFromPriceId("", env), null);
  assert.equal(resolveIntervalFromPriceId(null, env), null);
  assert.equal(resolveIntervalFromPriceId(undefined, env), null);
  assert.equal(resolveIntervalFromPriceId("price_monthly_123"), null);
});

test("formatSubscriptionStatusLabel returns PT-BR labels for every status and cancelAtPeriodEnd combination", () => {
  assert.equal(formatSubscriptionStatusLabel("ACTIVE", false), "Ativa");
  assert.equal(
    formatSubscriptionStatusLabel("ACTIVE", true),
    "Cancelamento agendado"
  );
  assert.equal(formatSubscriptionStatusLabel("TRIALING", false), "Período de teste");
  assert.equal(
    formatSubscriptionStatusLabel("TRIALING", true),
    "Cancelamento agendado"
  );
  assert.equal(
    formatSubscriptionStatusLabel("PAST_DUE", false),
    "Pagamento pendente"
  );
  assert.equal(
    formatSubscriptionStatusLabel("PAST_DUE", true),
    "Pagamento pendente"
  );
  assert.equal(formatSubscriptionStatusLabel("UNPAID", false), "Em atraso");
  assert.equal(
    formatSubscriptionStatusLabel("INCOMPLETE", false),
    "Aguardando pagamento"
  );
  assert.equal(formatSubscriptionStatusLabel("CANCELED", true), "Cancelada");
  assert.equal(formatSubscriptionStatusLabel("INACTIVE", true), "Plano gratuito");

  // Sanity check BRL pricing configuration and plan metadata
  assert.equal(BILLING_PLANS.PRO.monthly.amountCents, 2990);
  assert.equal(BILLING_PLANS.PRO.yearly.amountCents, 32990);
  assert.equal(BILLING_PLANS.PRO.yearly.priceLabel, "R$ 329,90");
  assert.equal(BILLING_PLANS.PRO.yearly.savingsBadge, "1 mês grátis");
  assert.ok(
    BILLING_PLANS.FREE.features.some((f) => f.includes(String(FREE_APPOINTMENT_LIMIT)))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("séries recorrentes"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("assistente virtual"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("gemini"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("whatsapp"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("/agendar/"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.includes("AES-256-GCM"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("receita saúde"))
  );
  assert.ok(
    BILLING_PLANS.PRO.features.some((f) => f.toLowerCase().includes("google calendar"))
  );
});
