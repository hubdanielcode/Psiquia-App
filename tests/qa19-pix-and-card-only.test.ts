import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { createMarketplaceBookingCheckoutSession } from "@/modules/billing/infrastructure/stripe-connect.server";
import { POST } from "../src/app/api/stripe/webhook/route";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";
import { reconcileStripeSubscriptions } from "@/modules/billing/application/stripe-reconcile.application";
import {
  addCalendarBillingPeriodUTC3,
  checkoutPlanSchema,
  getPixExpirationBannerState,
  getPixUpgradePriceCents,
  resolveActivePlan,
} from "@/modules/billing/domain/billing";
import { addDaysUTC3, buildUTC3Date, formatDateDDMMYY, getUTC3Parts } from "@/shared/datetime/date-utils";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa19_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa19_123456";
const PROF_ID = "00000000-0000-4000-8000-000000019001";
const APPT_ID = "00000000-0000-4000-8000-000000019010";
const COMPETING_APPT_ID = "00000000-0000-4000-8000-000000019012";
const LEAD_ID = "00000000-0000-4000-8000-000000019011";

interface StoredPixPayment {
  id: string;
  userId: string;
  stripeCheckoutSessionId: string;
  stripePaymentIntentId: string | null;
  kind: string;
  tier: string;
  interval: string;
  amountCents: number;
  previousTier: string | null;
  grantedFrom: Date;
  grantedUntil: Date;
  status: string;
  revokedAt: Date | null;
}

interface StoredSub {
  id: string;
  userId: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
  billingSource: string;
  plan: string;
  interval: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  expirationNoticeSentFor: Date | null;
}

function buildFutureSlotDate(daysAhead = 5, hour = 14): Date {
  const future = addDaysUTC3(new Date(), daysAhead);
  const parts = getUTC3Parts(future);
  return buildUTC3Date(parts.year, parts.monthIndex, parts.day, hour, 0);
}

function createSignedWebhookRequest(eventPayload: Record<string, unknown>): Request {
  const payload = JSON.stringify(eventPayload);
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret: TEST_WEBHOOK_SECRET,
  });
  return new Request("http://localhost:3000/api/stripe/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
    body: payload,
  });
}

test("QA-19: marketplace checkout sends allowed_payment_method_types ['card','pix'] and 30-min Pix QR expiration", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;

  const stripe = getStripe();
  const origCreate = stripe.checkout.sessions.create;
  let capturedParams: Record<string, unknown> | null = null;

  (stripe.checkout.sessions as unknown as {
    create: (params: Record<string, unknown>) => Promise<{ id: string; url: string }>;
  }).create = async (params) => {
    capturedParams = params;
    return { id: "cs_test_qa19_mkt_1", url: "https://checkout.stripe.test/pay/cs_test_qa19_mkt_1" };
  };

  try {
    await createMarketplaceBookingCheckoutSession({
      slug: "dra-clara",
      appointmentId: APPT_ID,
      leadId: LEAD_ID,
      professionalUserId: PROF_ID,
      professionalName: "Dra. Clara",
      connectAccountId: "acct_test_qa19",
      patientEmail: "paciente@psiquia.test",
      patientName: "Paciente Teste",
      sessionDateLabel: "25/12/26 às 14:00",
      sessionPriceCents: 20000,
    });

    assert.ok(capturedParams, "checkout.sessions.create should be called");
    const params = capturedParams as Record<string, unknown>;
    assert.deepEqual(params.allowed_payment_method_types, ["card", "pix"]);
    assert.equal(params.payment_method_types, undefined);
    assert.deepEqual(params.branding_settings, { display_name: "Psiquia" });
    const pmo = params.payment_method_options as { pix?: { expires_after_seconds?: number } } | undefined;
    assert.equal(pmo?.pix?.expires_after_seconds, 1800);
  } finally {
    stripe.checkout.sessions.create = origCreate;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
  }
});

test("QA-19: calendar billing periods in UTC-3 handle month-end (31/01) and leap years (29/02) accurately", () => {
  // 31/01/2026 22:30 BRT (01:30 UTC of Feb 1) + 1 month -> 28/02/2026 22:30 BRT (non-leap)
  const jan31NonLeap = buildUTC3Date(2026, 0, 31, 22, 30);
  const febNonLeap = addCalendarBillingPeriodUTC3(jan31NonLeap, "monthly");
  assert.deepEqual(getUTC3Parts(febNonLeap), {
    year: 2026,
    monthIndex: 1,
    day: 28,
    hour: 22,
    minute: 30,
    dayOfWeek: 6,
  });

  // 31/01/2028 10:15 BRT + 1 month -> 29/02/2028 10:15 BRT (leap year)
  const jan31Leap = buildUTC3Date(2028, 0, 31, 10, 15);
  const febLeap = addCalendarBillingPeriodUTC3(jan31Leap, "monthly");
  assert.equal(formatDateDDMMYY(febLeap), "29/02/28");
  assert.equal(getUTC3Parts(febLeap).hour, 10);
  assert.equal(getUTC3Parts(febLeap).minute, 15);

  // 31/03/2026 + 1 month -> 30/04/2026
  const mar31 = buildUTC3Date(2026, 2, 31, 9, 0);
  assert.equal(formatDateDDMMYY(addCalendarBillingPeriodUTC3(mar31, "monthly")), "30/04/26");

  // 29/02/2028 + 1 year -> 28/02/2029 (leap year to non-leap year)
  const feb29Leap = buildUTC3Date(2028, 1, 29, 18, 45);
  const nextYear = addCalendarBillingPeriodUTC3(feb29Leap, "yearly");
  assert.equal(formatDateDDMMYY(nextYear), "28/02/29");
  assert.equal(getUTC3Parts(nextYear).hour, 18);
  assert.equal(getUTC3Parts(nextYear).minute, 45);

  // 28/02/2027 + 1 year -> 28/02/2028
  const feb28 = buildUTC3Date(2027, 1, 28, 12, 0);
  assert.equal(formatDateDDMMYY(addCalendarBillingPeriodUTC3(feb28, "yearly")), "28/02/28");
});

test("QA-19: checkoutPlanSchema, Pix upgrade prices, expiration grace, and 7-day banner rules", () => {
  assert.equal(getPixUpgradePriceCents("monthly"), 3000);
  assert.equal(getPixUpgradePriceCents("yearly"), 28800);

  assert.equal(checkoutPlanSchema.safeParse({ tier: "PRO", interval: "monthly", paymentMethod: "pix" }).success, true);
  assert.equal(checkoutPlanSchema.safeParse({ tier: "ULTRA", interval: "yearly", paymentMethod: "card" }).success, true);
  assert.equal(checkoutPlanSchema.safeParse({ tier: "PRO", interval: "monthly", paymentMethod: "boleto" }).success, false);

  const now = new Date("2026-06-10T15:00:00.000Z");
  const expiredOneMinuteAgo = new Date(now.getTime() - 60_000);

  // PIX_PREPAID expires immediately at currentPeriodEnd (no 24h grace)
  assert.equal(
    resolveActivePlan(
      { plan: "PRO", status: "ACTIVE", billingSource: "PIX_PREPAID", currentPeriodEnd: expiredOneMinuteAgo },
      now,
    ),
    "FREE",
  );
  // STRIPE_SUBSCRIPTION keeps 24h grace window
  assert.equal(
    resolveActivePlan(
      { plan: "PRO", status: "ACTIVE", billingSource: "STRIPE_SUBSCRIPTION", currentPeriodEnd: expiredOneMinuteAgo },
      now,
    ),
    "PRO",
  );

  // 7-day banner visibility
  const in6Days = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000).toISOString();
  const in8Days = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000).toISOString();
  assert.equal(getPixExpirationBannerState({ billingSource: "PIX_PREPAID", isPro: true, currentPeriodEnd: in6Days }, now).show, true);
  assert.equal(getPixExpirationBannerState({ billingSource: "PIX_PREPAID", isPro: true, currentPeriodEnd: in8Days }, now).show, false);
  assert.equal(getPixExpirationBannerState({ billingSource: "STRIPE_SUBSCRIPTION", isPro: true, currentPeriodEnd: in6Days }, now).show, false);
});

test("QA-19: webhook confirms marketplace booking on async_payment_succeeded and releases hold on async_payment_failed", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const slotDate = buildFutureSlotDate(5, 14);
  let appointmentState = {
    id: APPT_ID,
    userId: PROF_ID,
    name: "Paciente Pix",
    date: slotDate,
    durationMinutes: 60,
    isPaid: false,
    confirmationStatus: "AWAITING_PAYMENT",
    confirmedAt: null as Date | null,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60_000),
    stripeCheckoutSessionId: "cs_test_qa19_pix_mkt",
    stripePaymentIntentId: null as string | null,
  };
  let leadStatus = "PENDING_PAYMENT";
  let deletedAppts = 0;

  const origTx = prisma.$transaction;
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        appointment: {
          findUnique: async () => ({ ...appointmentState }),
          findMany: async () => [],
          deleteMany: async () => {
            deletedAppts += 1;
            return { count: 1 };
          },
          updateMany: async (args: { data: Record<string, unknown> }) => {
            appointmentState = { ...appointmentState, ...args.data } as typeof appointmentState;
            return { count: 1 };
          },
        },
        acquisitionLead: {
          updateMany: async (args: { data: { status?: string } }) => {
            if (args.data.status) leadStatus = args.data.status;
            return { count: 1 };
          },
        },
      };
      return fn(tx);
    };

  const origGoogleFind = prisma.googleCalendarIntegration.findUnique;
  (prisma.googleCalendarIntegration as unknown as { findUnique: () => Promise<null> }).findUnique = async () => null;

  try {
    // 1. async_payment_succeeded confirms booking
    const okRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa19_async_mkt_ok",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_test_qa19_pix_mkt",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            payment_intent: "pi_test_qa19_pix_mkt",
            metadata: {
              kind: "marketplace_booking",
              appointmentId: APPT_ID,
              leadId: LEAD_ID,
              professionalUserId: PROF_ID,
            },
          },
        },
      }),
    );
    assert.equal(okRes.status, 200);
    assert.equal(appointmentState.isPaid, true);
    assert.equal(appointmentState.confirmationStatus, "CONFIRMED");
    assert.equal(leadStatus, "PAID");

    // 2. async_payment_failed releases awaiting hold
    appointmentState.isPaid = false;
    appointmentState.confirmationStatus = "AWAITING_PAYMENT";
    leadStatus = "PENDING_PAYMENT";
    const failRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa19_async_mkt_fail",
        object: "event",
        type: "checkout.session.async_payment_failed",
        data: {
          object: {
            id: "cs_test_qa19_pix_mkt",
            object: "checkout.session",
            mode: "payment",
            payment_status: "unpaid",
            metadata: {
              kind: "marketplace_booking",
              appointmentId: APPT_ID,
              leadId: LEAD_ID,
              professionalUserId: PROF_ID,
            },
          },
        },
      }),
    );
    assert.equal(failRes.status, 200);
    assert.equal(deletedAppts, 1);
    assert.equal(leadStatus, "CANCELLED");
  } finally {
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    (prisma.googleCalendarIntegration as unknown as { findUnique: typeof origGoogleFind }).findUnique = origGoogleFind;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19: marketplace async_payment_succeeded triggers QA-14b auto-refund when slot taken even with null payment_intent", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const slotDate = buildFutureSlotDate(5, 16);
  const now = new Date();
  const appts = [
    {
      id: APPT_ID,
      userId: PROF_ID,
      name: "Paciente Pix Atrasado",
      date: slotDate,
      durationMinutes: 60,
      isPaid: false,
      confirmationStatus: "AWAITING_PAYMENT",
      paymentHoldExpiresAt: new Date(now.getTime() - 15 * 60_000),
      stripeCheckoutSessionId: "cs_test_qa19_late_pix",
      stripePaymentIntentId: null,
    },
    {
      id: COMPETING_APPT_ID,
      userId: PROF_ID,
      name: "Paciente Ocupante",
      date: slotDate,
      durationMinutes: 60,
      isPaid: false,
      confirmationStatus: "PENDING",
      paymentHoldExpiresAt: null,
      stripeCheckoutSessionId: null,
      stripePaymentIntentId: null,
    },
  ];

  const refundCalls: Array<Record<string, unknown>> = [];
  const stripe = getStripe();
  const origRetrieve = stripe.checkout.sessions.retrieve;
  const origRefund = stripe.refunds.create;

  (stripe.checkout.sessions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve =
    async (id) => ({ id, payment_intent: "pi_recovered_qa19_pix" });
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: "re_qa19_pix_auto" };
  };

  const origTx = prisma.$transaction;
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        appointment: {
          findUnique: async (args: { where: { id: string } }) => appts.find((a) => a.id === args.where.id) ?? null,
          findMany: async () => appts.filter((a) => a.id !== APPT_ID),
          deleteMany: async () => ({ count: 1 }),
          updateMany: async () => ({ count: 0 }),
        },
        acquisitionLead: {
          updateMany: async () => ({ count: 1 }),
        },
      };
      return fn(tx);
    };

  try {
    const res = await POST(
      createSignedWebhookRequest({
        id: "evt_qa19_late_pix_refund",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_test_qa19_late_pix",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            payment_intent: null,
            metadata: {
              kind: "marketplace_booking",
              appointmentId: APPT_ID,
              leadId: LEAD_ID,
              professionalUserId: PROF_ID,
            },
          },
        },
      }),
    );

    assert.equal(res.status, 200);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_recovered_qa19_pix");
    assert.equal(refundCalls[0].refund_application_fee, true);
    assert.equal(refundCalls[0].reverse_transfer, true);
  } finally {
    stripe.checkout.sessions.retrieve = origRetrieve;
    stripe.refunds.create = origRefund;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19: Pix plan lifecycle — unpaid ignored, async activates idempotently, duplicate auto-refunds, upgrade keeps expiry, refund/dispute reverts cleanly", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const payments: StoredPixPayment[] = [];
  let sub: StoredSub | null = null;
  const refundCalls: Array<Record<string, unknown>> = [];

  const stripe = getStripe();
  const origRefund = stripe.refunds.create;
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: `re_qa19_${refundCalls.length}` };
  };

  const origTx = prisma.$transaction;
  const origPixFindUnique = prisma.pixPlanPayment.findUnique;

  const findPixByWhere = (where: Record<string, unknown>): StoredPixPayment | null => {
    if (typeof where.stripePaymentIntentId === "string") {
      return payments.find((p) => p.stripePaymentIntentId === where.stripePaymentIntentId) ?? null;
    }
    if (typeof where.stripeCheckoutSessionId === "string") {
      return payments.find((p) => p.stripeCheckoutSessionId === where.stripeCheckoutSessionId) ?? null;
    }
    if (Array.isArray(where.OR)) {
      for (const clause of where.OR as Array<Record<string, unknown>>) {
        const hit = findPixByWhere(clause);
        if (hit) return hit;
      }
    }
    return null;
  };

  (prisma.pixPlanPayment as unknown as { findUnique: (args: { where: Record<string, unknown> }) => Promise<StoredPixPayment | null> }).findUnique =
    async (args) => findPixByWhere(args.where);

  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        pixPlanPayment: {
          findFirst: async (args: { where: Record<string, unknown> }) => findPixByWhere(args.where),
          findUnique: async (args: { where: Record<string, unknown> }) => findPixByWhere(args.where),
          create: async (args: { data: Omit<StoredPixPayment, "id" | "revokedAt"> & { revokedAt?: Date | null } }) => {
            const created: StoredPixPayment = {
              id: `pix_pay_${payments.length + 1}`,
              ...args.data,
              revokedAt: args.data.revokedAt ?? null,
            };
            payments.push(created);
            return created;
          },
          update: async (args: { where: { id: string }; data: Partial<StoredPixPayment> }) => {
            const target = payments.find((p) => p.id === args.where.id);
            if (target) Object.assign(target, args.data);
            return target;
          },
        },
        subscription: {
          findUnique: async () => (sub ? { ...sub } : null),
          upsert: async (args: { create: Omit<StoredSub, "id">; update: Partial<StoredSub> }) => {
            if (!sub) {
              sub = { id: "sub_local_1", ...args.create };
            } else {
              sub = { ...sub, ...args.update };
            }
            return sub;
          },
          update: async (args: { data: Partial<StoredSub> }) => {
            if (sub) sub = { ...sub, ...args.data };
            return sub;
          },
        },
      };
      return fn(tx);
    };

  try {
    // 1. Unpaid checkout.session.completed MUST NOT activate plan
    const unpaidRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_unpaid_1",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_pix_pro_1",
            object: "checkout.session",
            mode: "payment",
            payment_status: "unpaid",
            customer: "cus_qa19_1",
            payment_intent: "pi_pix_pro_1",
            amount_total: 3990,
            metadata: { kind: "pix_plan_purchase", userId: PROF_ID, tier: "PRO", interval: "monthly" },
          },
        },
      }),
    );
    assert.equal(unpaidRes.status, 200);
    assert.equal(sub, null);

    // 2. async_payment_succeeded activates PRO via Pix
    const paidRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_paid_1",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_pix_pro_1",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            customer: "cus_qa19_1",
            payment_intent: "pi_pix_pro_1",
            amount_total: 3990,
            metadata: { kind: "pix_plan_purchase", userId: PROF_ID, tier: "PRO", interval: "monthly" },
          },
        },
      }),
    );
    assert.equal(paidRes.status, 200);
    assert.ok(sub);
    const activeSub = sub as StoredSub;
    assert.equal(activeSub.plan, "PRO");
    assert.equal(activeSub.billingSource, "PIX_PREPAID");
    assert.equal(activeSub.status, "ACTIVE");
    assert.ok(activeSub.currentPeriodEnd);
    const originalPeriodEndMs = activeSub.currentPeriodEnd!.getTime();

    // 3. Replaying same session (completed + paid) is idempotent (no duplicate, no refund)
    const replayRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_paid_1_replay",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_pix_pro_1",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            customer: "cus_qa19_1",
            payment_intent: "pi_pix_pro_1",
            amount_total: 3990,
            metadata: { kind: "pix_plan_purchase", userId: PROF_ID, tier: "PRO", interval: "monthly" },
          },
        },
      }),
    );
    assert.equal(replayRes.status, 200);
    assert.equal(refundCalls.length, 0);
    assert.equal((sub as StoredSub).currentPeriodEnd?.getTime(), originalPeriodEndMs);

    // 4. Second Pix QR Code paid for same active plan -> auto-refunded, expiry unchanged
    const dupQrRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_dup_qr_2",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_pix_pro_2_dup",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            customer: "cus_qa19_1",
            payment_intent: "pi_pix_pro_2_dup",
            amount_total: 3990,
            metadata: { kind: "pix_plan_purchase", userId: PROF_ID, tier: "PRO", interval: "monthly" },
          },
        },
      }),
    );
    assert.equal(dupQrRes.status, 200);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_pix_pro_2_dup");
    assert.equal((sub as StoredSub).currentPeriodEnd?.getTime(), originalPeriodEndMs);

    // 5. Upgrade Pro -> Ultra via Pix (R$ 30,00) keeps exact same currentPeriodEnd
    const upgradeRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_upgrade_1",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_pix_upgrade_1",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            customer: "cus_qa19_1",
            payment_intent: "pi_pix_upgrade_1",
            amount_total: 3000,
            metadata: { kind: "pix_plan_upgrade", userId: PROF_ID, tier: "ULTRA", interval: "monthly" },
          },
        },
      }),
    );
    assert.equal(upgradeRes.status, 200);
    assert.equal((sub as StoredSub).plan, "ULTRA");
    assert.equal((sub as StoredSub).currentPeriodEnd?.getTime(), originalPeriodEndMs);

    // 6. Dispute (MED) on the upgrade reverts to PRO preserving the paid Pro expiry
    const disputeUpgradeRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_upgrade_dispute",
        object: "event",
        type: "charge.dispute.created",
        data: {
          object: {
            id: "dp_pix_upgrade_1",
            object: "dispute",
            payment_intent: "pi_pix_upgrade_1",
          },
        },
      }),
    );
    assert.equal(disputeUpgradeRes.status, 200);
    assert.equal((sub as StoredSub).plan, "PRO");
    assert.equal((sub as StoredSub).status, "ACTIVE");
    assert.equal((sub as StoredSub).currentPeriodEnd?.getTime(), originalPeriodEndMs);

    // 7. Refund on the original Pro period payment revokes plan back to FREE
    const refundProRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_pro_refund",
        object: "event",
        type: "charge.refunded",
        data: {
          object: {
            id: "ch_pix_pro_1",
            object: "charge",
            payment_intent: "pi_pix_pro_1",
            refunded: true,
            amount_refunded: 3990,
          },
        },
      }),
    );
    assert.equal(refundProRes.status, 200);
    assert.equal((sub as StoredSub).plan, "FREE");
    assert.equal((sub as StoredSub).status, "INACTIVE");
    assert.equal((sub as StoredSub).currentPeriodEnd, null);

    // 8. Active recurring card subscription + Pix paid -> Pix is auto-refunded and card sub stays intact
    sub = {
      id: "sub_card_1",
      userId: PROF_ID,
      stripeCustomerId: "cus_qa19_1",
      stripeSubscriptionId: "sub_stripe_card_active",
      stripePriceId: "price_pro_monthly",
      billingSource: "STRIPE_SUBSCRIPTION",
      plan: "PRO",
      interval: "monthly",
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
      cancelAtPeriodEnd: false,
      expirationNoticeSentFor: null,
    };

    const cardPlusPixRes = await POST(
      createSignedWebhookRequest({
        id: "evt_pix_vs_card_dup",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_pix_vs_card_dup",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            customer: "cus_qa19_1",
            payment_intent: "pi_pix_vs_card_dup",
            amount_total: 3990,
            metadata: { kind: "pix_plan_purchase", userId: PROF_ID, tier: "PRO", interval: "monthly" },
          },
        },
      }),
    );
    assert.equal(cardPlusPixRes.status, 200);
    assert.equal(refundCalls.length, 2);
    assert.equal(refundCalls[1].payment_intent, "pi_pix_vs_card_dup");
    assert.equal((sub as StoredSub).billingSource, "STRIPE_SUBSCRIPTION");
    assert.equal((sub as StoredSub).stripeSubscriptionId, "sub_stripe_card_active");
  } finally {
    stripe.refunds.create = origRefund;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19: daily cron expires elapsed Pix plans and sends 5-day expiration email once without repeating", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY; // skip Stripe recurring sweep; focus on Pix sweep

  const now = new Date("2026-08-10T07:00:00.000Z");
  const expiresIn4Days = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
  let storedNoticeFor: Date | null = null;
  let expiredUpdateCount = 0;
  const sentEmails: Array<{ to: string[]; subject: string; text: string }> = [];

  const origUpdateMany = prisma.subscription.updateMany;
  const origFindMany = prisma.subscription.findMany;
  const origUpdate = prisma.subscription.update;

  (prisma.subscription as unknown as { updateMany: () => Promise<{ count: number }> }).updateMany = async () => {
    expiredUpdateCount += 1;
    return { count: 1 };
  };
  (prisma.subscription as unknown as { findMany: () => Promise<Array<Record<string, unknown>>> }).findMany = async () => [
    {
      id: "sub_pix_expiring_1",
      userId: PROF_ID,
      plan: "PRO",
      interval: "monthly",
      currentPeriodEnd: expiresIn4Days,
      expirationNoticeSentFor: storedNoticeFor,
      user: { email: "dra.clara@psiquia.test", name: "Dra. Clara" },
    },
  ];
  (prisma.subscription as unknown as { update: (args: { data: { expirationNoticeSentFor: Date } }) => Promise<unknown> }).update =
    async (args) => {
      storedNoticeFor = args.data.expirationNoticeSentFor;
      return {};
    };

  const mockFetch: typeof fetch = async (_url, init) => {
    const parsed = JSON.parse(String(init?.body ?? "{}")) as { to: string[]; subject: string; text: string };
    sentEmails.push(parsed);
    return new Response(JSON.stringify({ id: "email_qa19_1" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    // Day 1: sends 1 email and marks expirationNoticeSentFor
    const run1 = await reconcileStripeSubscriptions({
      now,
      emailApiKey: "unit_test_resend_key_qa19",
      emailFetchImpl: mockFetch,
    });
    assert.equal(run1.pixExpired, 1);
    assert.equal(run1.pixNoticesSent, 1);
    assert.equal(run1.pixNoticesFailed, 0);
    assert.equal(sentEmails.length, 1);
    assert.deepEqual(sentEmails[0].to, ["dra.clara@psiquia.test"]);
    assert.match(sentEmails[0].text, /14\/08\/26/);
    assert.match(sentEmails[0].text, /pagar novamente ap[oó]s o vencimento/i);

    // Day 2: same currentPeriodEnd -> MUST NOT repeat email
    const run2 = await reconcileStripeSubscriptions({
      now: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      emailApiKey: "unit_test_resend_key_qa19",
      emailFetchImpl: mockFetch,
    });
    assert.equal(run2.pixNoticesSent, 0);
    assert.equal(sentEmails.length, 1);
    assert.equal(expiredUpdateCount, 2);
  } finally {
    (prisma.subscription as unknown as { updateMany: typeof origUpdateMany }).updateMany = origUpdateMany;
    (prisma.subscription as unknown as { findMany: typeof origFindMany }).findMany = origFindMany;
    (prisma.subscription as unknown as { update: typeof origUpdate }).update = origUpdate;
    if (prevKey !== undefined) process.env.STRIPE_SECRET_KEY = prevKey;
  }
});
