import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";
import {
  approvePlanRefundRequest,
  createPlanRefundRequestForUser,
  getRefundEligibilityForUserId,
} from "@/modules/billing/application/plan-refunds.application";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa20_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa20_123456";
const PROF_ID = "00000000-0000-4000-8000-000000020001";
const ADMIN_ID = "00000000-0000-4000-8000-000000020099";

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
  cardUpgradePaymentIntentId?: string | null;
  cardUpgradeAmountCents?: number | null;
  cardUpgradePaidAt?: Date | null;
  cardUpgradeForSubscriptionId?: string | null;
  created_at: Date;
  updated_at: Date;
}

interface StoredRefundRecord {
  id: string;
  userId: string | null;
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
  stripePaymentIntentId: string | null;
  stripeUpgradePaymentIntentId: string | null;
  stripeSubscriptionId: string | null;
  stripeRefundIds: string[];
  requestedAt: Date;
  resolvedAt: Date | null;
  resolvedByUserId: string | null;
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

test("QA-20: billing.ts creates standalone card_plan_upgrade checkout with fixed difference and Psiquia branding", () => {
  const billingSource = readFileSync(
    resolve(process.cwd(), "src/modules/billing/application/billing-checkout.application.ts"),
    "utf8",
  );
  assert.match(billingSource, /kind:\s*"card_plan_upgrade"/);
  assert.match(billingSource, /allowed_payment_method_types:\s*\["card"\]/);
  assert.match(billingSource, /branding_settings:\s*\{\s*display_name:\s*"Psiquia",?\s*\}/);
});

test("QA-20: paid card_plan_upgrade checkout upgrades subscription to Ultra without proration or anchor change, and duplicate click auto-refunds", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const prevUltraMonthly = process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = "price_ultra_monthly_qa20";

  const now = new Date();
  const periodEnd = new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000);
  const processedEvents = new Set<string>();
  let sub: StoredSub = {
    id: "sub_local_qa20_1",
    userId: PROF_ID,
    stripeCustomerId: "cus_qa20_1",
    stripeSubscriptionId: "sub_stripe_qa20_1",
    stripePriceId: "price_pro_monthly_qa20",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "PRO",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: false,
    cardUpgradePaymentIntentId: null,
    cardUpgradeAmountCents: null,
    cardUpgradePaidAt: null,
    cardUpgradeForSubscriptionId: null,
    created_at: now,
    updated_at: now,
  };

  const updateCalls: Array<{ id: string; params: Record<string, unknown> }> = [];
  const refundCalls: Array<Record<string, unknown>> = [];

  const stripe = getStripe();
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubUpdate = stripe.subscriptions.update;
  const origRefundCreate = stripe.refunds.create;

  (stripe.subscriptions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    status: "active",
    metadata: { userId: PROF_ID, tier: "PRO", interval: "monthly" },
    items: { data: [{ id: "si_qa20_1" }] },
  });
  (stripe.subscriptions as unknown as {
    update: (id: string, params: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }).update = async (id, params) => {
    updateCalls.push({ id, params });
    return { id, status: "active" };
  };
  (stripe.refunds as unknown as { create: (params: Record<string, unknown>) => Promise<Record<string, unknown>> }).create = async (
    params,
  ) => {
    refundCalls.push(params);
    return { id: `re_qa20_${refundCalls.length}` };
  };

  const origTx = prisma.$transaction;
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        processedStripeEvent: {
          findUnique: async (args: { where: { eventId: string } }) =>
            processedEvents.has(args.where.eventId) ? { eventId: args.where.eventId } : null,
          create: async (args: { data: { eventId: string } }) => {
            processedEvents.add(args.data.eventId);
            return args.data;
          },
        },
        subscription: {
          findUnique: async () => ({ ...sub }),
          update: async (args: { data: Partial<StoredSub> }) => {
            sub = { ...sub, ...args.data };
            return sub;
          },
        },
      };
      return fn(tx);
    };

  try {
    // Unpaid checkout must NOT unlock Ultra
    const unpaidRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_unpaid",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_qa20_unpaid",
            object: "checkout.session",
            mode: "payment",
            payment_status: "unpaid",
            amount_total: 3000,
            payment_intent: "pi_qa20_unpaid",
            metadata: {
              kind: "card_plan_upgrade",
              userId: PROF_ID,
              subscriptionId: "sub_stripe_qa20_1",
              interval: "monthly",
              tier: "ULTRA",
            },
          },
        },
      }),
    );
    assert.equal(unpaidRes.status, 200);
    assert.equal(sub.plan, "PRO");
    assert.equal(updateCalls.length, 0);

    // Paid checkout upgrades subscription to Ultra with proration_behavior: "none" and billing_cycle_anchor: "unchanged"
    const paidRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_paid_1",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_qa20_paid_1",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            amount_total: 3000,
            payment_intent: "pi_qa20_upg_1",
            metadata: {
              kind: "card_plan_upgrade",
              userId: PROF_ID,
              subscriptionId: "sub_stripe_qa20_1",
              interval: "monthly",
              tier: "ULTRA",
            },
          },
        },
      }),
    );
    assert.equal(paidRes.status, 200);
    assert.equal(sub.plan, "ULTRA");
    assert.equal(sub.cardUpgradePaymentIntentId, "pi_qa20_upg_1");
    assert.equal(sub.cardUpgradeAmountCents, 3000);
    assert.equal(sub.cardUpgradeForSubscriptionId, "sub_stripe_qa20_1");
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].params.proration_behavior, "none");
    assert.deepEqual(updateCalls[0].params.billing_cycle_anchor, { type: "unchanged" });
    assert.equal(refundCalls.length, 0);

    // Second paid checkout from repeated click must auto-refund duplicate and NOT update subscription again
    const dupRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_paid_dup",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_qa20_paid_dup",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            amount_total: 3000,
            payment_intent: "pi_qa20_upg_dup",
            metadata: {
              kind: "card_plan_upgrade",
              userId: PROF_ID,
              subscriptionId: "sub_stripe_qa20_1",
              interval: "monthly",
              tier: "ULTRA",
            },
          },
        },
      }),
    );
    assert.equal(dupRes.status, 200);
    assert.equal(updateCalls.length, 1);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_qa20_upg_dup");
  } finally {
    stripe.subscriptions.retrieve = origSubRetrieve;
    stripe.subscriptions.update = origSubUpdate;
    stripe.refunds.create = origRefundCreate;
    prisma.$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
    if (prevUltraMonthly === undefined) delete process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY;
    else process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = prevUltraMonthly;
  }
});

test("QA-20: permanent failure when swapping subscription to Ultra auto-refunds upgrade payment and keeps Pro", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const prevUltraMonthly = process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = "price_ultra_monthly_qa20";

  const now = new Date();
  const processedEvents = new Set<string>();
  let sub: StoredSub = {
    id: "sub_local_qa20_fail",
    userId: PROF_ID,
    stripeCustomerId: "cus_qa20_fail",
    stripeSubscriptionId: "sub_stripe_qa20_fail",
    stripePriceId: "price_pro_monthly_qa20",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "PRO",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
    cardUpgradePaymentIntentId: null,
    cardUpgradeAmountCents: null,
    cardUpgradePaidAt: null,
    cardUpgradeForSubscriptionId: null,
    created_at: now,
    updated_at: now,
  };

  const refundCalls: Array<Record<string, unknown>> = [];
  const stripe = getStripe();
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubUpdate = stripe.subscriptions.update;
  const origRefundCreate = stripe.refunds.create;

  (stripe.subscriptions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    status: "active",
    items: { data: [{ id: "si_qa20_fail" }] },
  });
  (stripe.subscriptions as unknown as { update: () => Promise<never> }).update = async () => {
    const err = Object.assign(new Error("No such price"), { statusCode: 400, code: "resource_missing" });
    throw err;
  };
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<Record<string, unknown>> }).create = async (p) => {
    refundCalls.push(p);
    return { id: "re_perm_fail_1" };
  };

  const origTx = prisma.$transaction;
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        processedStripeEvent: {
          findUnique: async (args: { where: { eventId: string } }) =>
            processedEvents.has(args.where.eventId) ? { eventId: args.where.eventId } : null,
          create: async (args: { data: { eventId: string } }) => {
            processedEvents.add(args.data.eventId);
            return args.data;
          },
        },
        subscription: {
          findUnique: async () => ({ ...sub }),
          update: async (args: { data: Partial<StoredSub> }) => {
            sub = { ...sub, ...args.data };
            return sub;
          },
        },
      };
      return fn(tx);
    };

  try {
    const res = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_perm_fail",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_qa20_perm_fail",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            amount_total: 3000,
            payment_intent: "pi_qa20_perm_fail",
            metadata: {
              kind: "card_plan_upgrade",
              userId: PROF_ID,
              subscriptionId: "sub_stripe_qa20_fail",
              interval: "monthly",
              tier: "ULTRA",
            },
          },
        },
      }),
    );

    assert.equal(res.status, 200);
    assert.equal(sub.plan, "PRO");
    assert.equal(sub.cardUpgradePaymentIntentId, null);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_qa20_perm_fail");
  } finally {
    stripe.subscriptions.retrieve = origSubRetrieve;
    stripe.subscriptions.update = origSubUpdate;
    stripe.refunds.create = origRefundCreate;
    prisma.$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
    if (prevUltraMonthly === undefined) delete process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY;
    else process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = prevUltraMonthly;
  }
});

test("QA-20: direct Ultra card subscription hides upgrade refund button; paid upgrade refunds ONLY upgrade PI and never monthly invoice", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevProMonthly = process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
  const prevProYearly = process.env.STRIPE_PRICE_ID_PRO_YEARLY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_pro_monthly_qa20";
  process.env.STRIPE_PRICE_ID_PRO_YEARLY = "price_pro_yearly_qa20";

  const now = new Date();
  let sub: StoredSub = {
    id: "sub_local_direct_ultra",
    userId: PROF_ID,
    stripeCustomerId: "cus_direct_ultra",
    stripeSubscriptionId: "sub_stripe_direct_ultra",
    stripePriceId: "price_ultra_monthly_qa20",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "ULTRA",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
    cardUpgradePaymentIntentId: null,
    cardUpgradeAmountCents: null,
    cardUpgradePaidAt: null,
    cardUpgradeForSubscriptionId: null,
    created_at: now,
    updated_at: now,
  };

  const refundRecords: StoredRefundRecord[] = [];
  const refundCalls: Array<Record<string, unknown>> = [];
  const invoiceListCalls: number[] = [];

  const origSubFindUnique = prisma.subscription.findUnique;
  const origSubUpdateMany = prisma.subscription.updateMany;
  const origRefundFindMany = prisma.planRefundRecord.findMany;
  const origRefundUpdate = prisma.planRefundRecord.update;
  const origUserFindUnique = prisma.user.findUnique;
  const origTx = prisma.$transaction;

  const stripe = getStripe();
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubUpdate = stripe.subscriptions.update;
  const origInvoicesList = stripe.invoices.list;
  const origRefundCreate = stripe.refunds.create;

  (prisma.subscription as unknown as { findUnique: () => Promise<StoredSub> }).findUnique = async () => ({ ...sub });
  (prisma.subscription as unknown as { updateMany: (args: { data: Partial<StoredSub> }) => Promise<{ count: number }> }).updateMany =
    async (args) => {
      sub = { ...sub, ...args.data };
      return { count: 1 };
    };
  (prisma.planRefundRecord as unknown as { findMany: () => Promise<Array<{ scope: string }>> }).findMany = async () =>
    refundRecords.filter((r) => r.status === "PENDING").map((r) => ({ scope: r.scope }));
  (prisma.planRefundRecord as unknown as {
    update: (args: { where: { id: string }; data: Partial<StoredRefundRecord> }) => Promise<StoredRefundRecord>;
  }).update = async (args) => {
    const rec = refundRecords.find((r) => r.id === args.where.id)!;
    Object.assign(rec, args.data);
    return rec;
  };
  (prisma.user as unknown as { findUnique: () => Promise<Record<string, unknown>> }).findUnique = async () => ({
    id: PROF_ID,
    email: "psico.qa20@psiquia.test",
    name: "Dr. QA20",
    subscription: { ...sub },
    scheduleConfig: { crpCode: "06/202020", professionalRegistry: "06/202020" },
  });
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        planRefundRecord: {
          findFirst: async () => null,
          findUnique: async (args: { where: { id: string } }) => refundRecords.find((r) => r.id === args.where.id) ?? null,
          create: async (args: { data: Omit<StoredRefundRecord, "id" | "stripeRefundIds" | "resolvedAt" | "resolvedByUserId"> }) => {
            const rec: StoredRefundRecord = {
              id: `ref_qa20_${refundRecords.length + 1}`,
              ...args.data,
              stripeRefundIds: [],
              resolvedAt: null,
              resolvedByUserId: null,
            };
            refundRecords.push(rec);
            return rec;
          },
          update: async (args: { where: { id: string }; data: Partial<StoredRefundRecord> }) => {
            const rec = refundRecords.find((r) => r.id === args.where.id)!;
            Object.assign(rec, args.data);
            return rec;
          },
        },
      };
      return fn(tx);
    };

  (stripe.subscriptions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    status: "active",
    metadata: { tier: "ULTRA" },
    items: { data: [{ id: "si_direct_1" }] },
  });
  (stripe.subscriptions as unknown as { update: () => Promise<Record<string, unknown>> }).update = async () => ({
    id: "sub_stripe_direct_ultra",
    status: "active",
  });
  (stripe.invoices as unknown as { list: () => Promise<{ data: Array<Record<string, unknown>> }> }).list = async () => {
    invoiceListCalls.push(1);
    return {
      data: [{ id: "in_monthly_pro", billing_reason: "subscription_create", amount_paid: 3990, created: Math.floor(now.getTime() / 1000), payment_intent: "pi_monthly_pro" }],
    };
  };
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<Record<string, unknown>> }).create = async (p) => {
    refundCalls.push(p);
    return { id: `re_upg_${refundCalls.length}` };
  };

  try {
    // 1. Direct Ultra subscription: NO upgrade refund button allowed
    const directElig = await getRefundEligibilityForUserId(PROF_ID, now);
    assert.equal(directElig.canRequestUpgradeRefund, false);
    assert.equal(directElig.upgradeAmountCents, null);
    assert.equal(directElig.canRequestFullRefund, true);

    const directReq = await createPlanRefundRequestForUser(PROF_ID, "UPGRADE_ONLY", now);
    assert.equal(directReq.ok, false);

    // 2. Paid upgrade: button shows exact paid amount (28800) and approval refunds ONLY upgrade PI
    sub = {
      ...sub,
      interval: "yearly",
      cardUpgradePaymentIntentId: "pi_upg_paid_exact",
      cardUpgradeAmountCents: 28800,
      cardUpgradePaidAt: now,
      cardUpgradeForSubscriptionId: "sub_stripe_direct_ultra",
    };

    const upgElig = await getRefundEligibilityForUserId(PROF_ID, now);
    assert.equal(upgElig.canRequestUpgradeRefund, true);
    assert.equal(upgElig.upgradeAmountCents, 28800);

    const upgReq = await createPlanRefundRequestForUser(PROF_ID, "UPGRADE_ONLY", now);
    assert.equal(upgReq.ok, true);
    if (!upgReq.ok) throw new Error("expected ok");

    const approved = await approvePlanRefundRequest(upgReq.recordId, ADMIN_ID, now);
    assert.equal(approved.ok, true);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_upg_paid_exact");
    assert.equal(invoiceListCalls.length, 0, "Must NOT list/refund monthly subscription invoices when upgrade PI is present");
    assert.equal(sub.plan, "PRO");
    assert.equal(sub.cardUpgradePaymentIntentId, null);
  } finally {
    prisma.subscription.findUnique = origSubFindUnique;
    prisma.subscription.updateMany = origSubUpdateMany;
    prisma.planRefundRecord.findMany = origRefundFindMany;
    prisma.planRefundRecord.update = origRefundUpdate;
    prisma.user.findUnique = origUserFindUnique;
    prisma.$transaction = origTx;
    stripe.subscriptions.retrieve = origSubRetrieve;
    stripe.subscriptions.update = origSubUpdate;
    stripe.invoices.list = origInvoicesList;
    stripe.refunds.create = origRefundCreate;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevProMonthly === undefined) delete process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
    else process.env.STRIPE_PRICE_ID_PRO_MONTHLY = prevProMonthly;
    if (prevProYearly === undefined) delete process.env.STRIPE_PRICE_ID_PRO_YEARLY;
    else process.env.STRIPE_PRICE_ID_PRO_YEARLY = prevProYearly;
  }
});

test("QA-20: standalone card_plan_upgrade disputes obey all rules in any order (upgrade only -> Pro; Pro after upgrade -> Free + refund upgrade; both -> Free without refunding disputed)", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const prevProMonthly = process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_pro_monthly_qa20";

  const now = new Date();
  const processedEvents = new Set<string>();
  const refundRecords: StoredRefundRecord[] = [];
  let sub: StoredSub = {
    id: "sub_local_disp_1",
    userId: PROF_ID,
    stripeCustomerId: "cus_disp_1",
    stripeSubscriptionId: "sub_stripe_disp_1",
    stripePriceId: "price_ultra_monthly_qa20",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "ULTRA",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
    cardUpgradePaymentIntentId: "pi_upg_standalone_1",
    cardUpgradeAmountCents: 3000,
    cardUpgradePaidAt: now,
    cardUpgradeForSubscriptionId: "sub_stripe_disp_1",
    created_at: now,
    updated_at: now,
  };

  const cancelCalls: string[] = [];
  const updateCalls: Array<{ id: string; params: Record<string, unknown> }> = [];
  const refundCalls: Array<Record<string, unknown>> = [];
  const stripeDisputedPis = new Set<string>();

  const stripe = getStripe();
  const origInvoicePaymentsList = stripe.invoicePayments.list;
  const origInvoicesList = stripe.invoices.list;
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubUpdate = stripe.subscriptions.update;
  const origSubCancel = stripe.subscriptions.cancel;
  const origDisputesList = stripe.disputes.list;
  const origRefundCreate = stripe.refunds.create;
  const origPiRetrieve = stripe.paymentIntents.retrieve;

  (stripe.paymentIntents as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    metadata:
      id === "pi_upg_standalone_1" || id === "pi_upg_standalone_2" || id === "pi_upg_standalone_3"
        ? { kind: "card_plan_upgrade", subscriptionId: sub.stripeSubscriptionId }
        : {},
  });
  (stripe.invoicePayments as unknown as {
    list: (args: { payment: { payment_intent: string } }) => Promise<{ data: Array<Record<string, unknown>> }>;
  }).list = async (args) => {
    if (
      args.payment.payment_intent === "pi_pro_main_1" ||
      args.payment.payment_intent === "pi_pro_main_2" ||
      args.payment.payment_intent === "pi_pro_main_3"
    ) {
      return {
        data: [
          {
            id: "inpay_pro",
            status: "paid",
            invoice: {
              id: "in_pro_main",
              billing_reason: "subscription_create",
              created: Math.floor(now.getTime() / 1000) - 600,
              parent: { subscription_details: { subscription: sub.stripeSubscriptionId } },
            },
          },
        ],
      };
    }
    return { data: [] };
  };
  (stripe.invoices as unknown as { list: () => Promise<{ data: Array<Record<string, unknown>> }> }).list = async () => ({ data: [] });
  (stripe.subscriptions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    status: "active",
    metadata: { tier: "ULTRA" },
    items: { data: [{ id: "si_disp_1" }] },
  });
  (stripe.subscriptions as unknown as {
    update: (id: string, params: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }).update = async (id, params) => {
    updateCalls.push({ id, params });
    return { id, status: "active" };
  };
  (stripe.subscriptions as unknown as { cancel: (id: string) => Promise<Record<string, unknown>> }).cancel = async (id) => {
    cancelCalls.push(id);
    return { id, status: "canceled" };
  };
  (stripe.disputes as unknown as { list: (args: { payment_intent?: string }) => Promise<{ data: Array<{ id: string }> }> }).list =
    async (args) => ({
      data: args.payment_intent && stripeDisputedPis.has(args.payment_intent) ? [{ id: "dp_existing" }] : [],
    });
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<Record<string, unknown>> }).create = async (p) => {
    refundCalls.push(p);
    return { id: `re_disp_${refundCalls.length}` };
  };

  const origPixFindUnique = prisma.pixPlanPayment.findUnique;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  const origSubFindFirst = prisma.subscription.findFirst;
  const origRefundFindFirst = prisma.planRefundRecord.findFirst;
  const origTx = prisma.$transaction;

  (prisma.pixPlanPayment as unknown as { findUnique: () => Promise<null> }).findUnique = async () => null;
  (prisma.acquisitionLead as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;
  (prisma.subscription as unknown as {
    findFirst: (args: { where: { stripeSubscriptionId?: string; cardUpgradePaymentIntentId?: string } }) => Promise<StoredSub | null>;
  }).findFirst = async (args) => {
    if (args.where.cardUpgradePaymentIntentId && sub.cardUpgradePaymentIntentId === args.where.cardUpgradePaymentIntentId) {
      return { ...sub };
    }
    if (args.where.stripeSubscriptionId && sub.stripeSubscriptionId === args.where.stripeSubscriptionId) {
      return { ...sub };
    }
    return null;
  };
  (prisma.planRefundRecord as unknown as {
    findFirst: (args: { where: { stripePaymentIntentId?: string; status?: { in?: string[] } } }) => Promise<StoredRefundRecord | null>;
  }).findFirst = async (args) =>
    refundRecords.find(
      (r) =>
        r.stripePaymentIntentId === args.where.stripePaymentIntentId &&
        (!args.where.status?.in || args.where.status.in.includes(r.status)),
    ) ?? null;

  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        processedStripeEvent: {
          findUnique: async (args: { where: { eventId: string } }) =>
            processedEvents.has(args.where.eventId) ? { eventId: args.where.eventId } : null,
          create: async (args: { data: { eventId: string } }) => {
            processedEvents.add(args.data.eventId);
            return args.data;
          },
        },
        subscription: {
          findUnique: async () => ({ ...sub }),
          update: async (args: { data: Partial<StoredSub> }) => {
            sub = { ...sub, ...args.data };
            return sub;
          },
        },
        clinicScheduleConfig: {
          findUnique: async () => ({ crpCode: "06/202020", professionalRegistry: "06/202020" }),
        },
        user: {
          findUnique: async () => ({ email: "psico.qa20@psiquia.test", name: "Dr. QA20" }),
        },
        planRefundRecord: {
          findFirst: async (args: { where: { stripePaymentIntentId?: string; status?: string | { in?: string[] } } }) =>
            refundRecords.find((r) => {
              if (args.where.stripePaymentIntentId && r.stripePaymentIntentId !== args.where.stripePaymentIntentId) return false;
              if (typeof args.where.status === "string" && r.status !== args.where.status) return false;
              return true;
            }) ?? null,
          create: async (args: { data: Omit<StoredRefundRecord, "id" | "stripeRefundIds" | "resolvedByUserId"> }) => {
            const rec: StoredRefundRecord = {
              id: `ref_disp_${refundRecords.length + 1}`,
              ...args.data,
              stripeRefundIds: [],
              resolvedByUserId: null,
            };
            refundRecords.push(rec);
            return rec;
          },
        },
      };
      return fn(tx);
    };

  try {
    // Scenario 1: Upgrade disputed ONLY -> reverts to PRO, never cancels, never refunds
    stripeDisputedPis.add("pi_upg_standalone_1");
    const upgDispRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_disp_upg_1",
        object: "event",
        type: "charge.dispute.created",
        data: { object: { id: "dp_upg_1", charge: "ch_upg_1", payment_intent: "pi_upg_standalone_1", amount: 3000 } },
      }),
    );
    assert.equal(upgDispRes.status, 200);
    assert.equal(sub.plan, "PRO");
    assert.equal(sub.status, "ACTIVE");
    assert.equal(sub.cardUpgradePaymentIntentId, null);
    assert.equal(cancelCalls.length, 0);
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].params.proration_behavior, "none");
    assert.equal(refundCalls.length, 0);

    // Scenario 2: Then Pro disputed too -> goes to FREE, cancels sub, still does NOT refund already-disputed upgrade
    const proAfterUpgRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_disp_pro_1",
        object: "event",
        type: "charge.dispute.created",
        data: { object: { id: "dp_pro_1", charge: "ch_pro_1", payment_intent: "pi_pro_main_1", amount: 3990 } },
      }),
    );
    assert.equal(proAfterUpgRes.status, 200);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(cancelCalls.length, 1);
    assert.equal(refundCalls.length, 0, "Must NOT refund upgrade that was already disputed");

    // Scenario 3: Fresh sub with Pro + non-disputed standalone upgrade -> Pro disputed cancels sub AND auto-refunds upgrade
    sub = {
      ...sub,
      stripeSubscriptionId: "sub_stripe_disp_2",
      plan: "ULTRA",
      status: "ACTIVE",
      cardUpgradePaymentIntentId: "pi_upg_standalone_2",
      cardUpgradeAmountCents: 3000,
      cardUpgradePaidAt: now,
      cardUpgradeForSubscriptionId: "sub_stripe_disp_2",
    };

    const proDispRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_disp_pro_2",
        object: "event",
        type: "charge.dispute.created",
        data: { object: { id: "dp_pro_2", charge: "ch_pro_2", payment_intent: "pi_pro_main_2", amount: 3990 } },
      }),
    );
    assert.equal(proDispRes.status, 200);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(sub.cardUpgradePaymentIntentId, null);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_upg_standalone_2");

    // Scenario 4: Reverse order — Pro disputed FIRST while upgrade is ALREADY disputed on Stripe -> goes to FREE, NO refund, then upgrade dispute arrives -> stays FREE
    sub = {
      ...sub,
      stripeSubscriptionId: "sub_stripe_disp_3",
      plan: "ULTRA",
      status: "ACTIVE",
      cardUpgradePaymentIntentId: "pi_upg_standalone_3",
      cardUpgradeAmountCents: 3000,
      cardUpgradePaidAt: now,
      cardUpgradeForSubscriptionId: "sub_stripe_disp_3",
    };
    stripeDisputedPis.add("pi_upg_standalone_3");

    const proFirstBothRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_disp_pro_3",
        object: "event",
        type: "charge.dispute.created",
        data: { object: { id: "dp_pro_3", charge: "ch_pro_3", payment_intent: "pi_pro_main_3", amount: 3990 } },
      }),
    );
    assert.equal(proFirstBothRes.status, 200);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(refundCalls.length, 1, "Must NOT refund upgrade already disputed on Stripe");

    const upgSecondBothRes = await POST(
      createSignedWebhookRequest({
        id: "evt_qa20_disp_upg_3",
        object: "event",
        type: "charge.dispute.created",
        data: { object: { id: "dp_upg_3", charge: "ch_upg_3", payment_intent: "pi_upg_standalone_3", amount: 3000 } },
      }),
    );
    assert.equal(upgSecondBothRes.status, 200);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(refundCalls.length, 1);
  } finally {
    stripe.invoicePayments.list = origInvoicePaymentsList;
    stripe.invoices.list = origInvoicesList;
    stripe.subscriptions.retrieve = origSubRetrieve;
    stripe.subscriptions.update = origSubUpdate;
    stripe.subscriptions.cancel = origSubCancel;
    stripe.disputes.list = origDisputesList;
    stripe.refunds.create = origRefundCreate;
    stripe.paymentIntents.retrieve = origPiRetrieve;
    prisma.pixPlanPayment.findUnique = origPixFindUnique;
    (prisma.acquisitionLead as unknown as { findFirst: typeof origLeadFindFirst }).findFirst = origLeadFindFirst;
    prisma.subscription.findFirst = origSubFindFirst;
    prisma.planRefundRecord.findFirst = origRefundFindFirst;
    prisma.$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
    if (prevProMonthly === undefined) delete process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
    else process.env.STRIPE_PRICE_ID_PRO_MONTHLY = prevProMonthly;
  }
});
