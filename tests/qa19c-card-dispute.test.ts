import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa19c_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa19c_123456";
const PROF_ID = "00000000-0000-4000-8000-000000019c01";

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
  status: string;
  isRepeatedRefund: boolean;
  stripePaymentIntentId: string | null;
  stripeSubscriptionId: string | null;
}

function createSignedDisputeRequest(params: {
  eventId: string;
  disputeId: string;
  chargeId: string;
  paymentIntentId: string | null;
  amount?: number;
}): Request {
  const payload = JSON.stringify({
    id: params.eventId,
    object: "event",
    type: "charge.dispute.created",
    data: {
      object: {
        id: params.disputeId,
        object: "dispute",
        charge: params.chargeId,
        payment_intent: params.paymentIntentId,
        amount: params.amount ?? 3990,
      },
    },
  });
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

test("QA-19c: card subscription dispute cancels immediately, reverts to FREE, records CRP history, never refunds disputed payment, and is idempotent", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const processedEvents = new Set<string>();
  const refundRecords: StoredRefundRecord[] = [];
  let sub: StoredSub = {
    id: "sub_local_card_1",
    userId: PROF_ID,
    stripeCustomerId: "cus_card_1",
    stripeSubscriptionId: "sub_stripe_disputed_1",
    stripePriceId: "price_pro_monthly",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "PRO",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
  };

  const cancelCalls: string[] = [];
  const refundCalls: Array<Record<string, unknown>> = [];

  const stripe = getStripe();
  const origInvoicePaymentsList = stripe.invoicePayments.list;
  const origSubCancel = stripe.subscriptions.cancel;
  const origRefundCreate = stripe.refunds.create;

  (stripe.invoicePayments as unknown as {
    list: () => Promise<{ data: Array<Record<string, unknown>> }>;
  }).list = async () => ({
    data: [
      {
        id: "inpay_1",
        status: "paid",
        invoice: {
          id: "in_card_disputed_1",
          parent: {
            type: "subscription_details",
            subscription_details: {
              subscription: "sub_stripe_disputed_1",
            },
          },
        },
      },
    ],
  });
  (stripe.subscriptions as unknown as { cancel: (id: string) => Promise<Record<string, unknown>> }).cancel = async (id) => {
    cancelCalls.push(id);
    return { id, status: "canceled" };
  };
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: "re_should_not_happen" };
  };

  const origPixFindUnique = prisma.pixPlanPayment.findUnique;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  const origSubFindFirst = prisma.subscription.findFirst;
  const origTx = prisma.$transaction;

  (prisma.pixPlanPayment as unknown as { findUnique: () => Promise<null> }).findUnique = async () => null;
  (prisma.acquisitionLead as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;
  (prisma.subscription as unknown as { findFirst: (args: { where: { stripeSubscriptionId?: string } }) => Promise<StoredSub | null> }).findFirst =
    async (args) => (sub.stripeSubscriptionId === args.where.stripeSubscriptionId ? { ...sub } : null);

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
          findUnique: async () => ({ crpCode: "06/654321", professionalRegistry: "CRP 06/654321" }),
        },
        user: {
          findUnique: async () => ({ email: "card@psiquia.test", name: "Dr. Carlos" }),
        },
        planRefundRecord: {
          findFirst: async (args: { where: Record<string, unknown> }) => {
            return (
              refundRecords.find((r) => {
                if (args.where.stripePaymentIntentId && r.stripePaymentIntentId !== args.where.stripePaymentIntentId) return false;
                if (args.where.crpNormalized && r.crpNormalized !== args.where.crpNormalized) return false;
                if (args.where.item && r.item !== args.where.item) return false;
                if (typeof args.where.status === "string" && r.status !== args.where.status) return false;
                return true;
              }) ?? null
            );
          },
          create: async (args: { data: Omit<StoredRefundRecord, "id"> }) => {
            const row: StoredRefundRecord = { id: `ref_card_${refundRecords.length + 1}`, ...args.data };
            refundRecords.push(row);
            return row;
          },
        },
      };
      return fn(tx);
    };

  try {
    // 1. First dispute event cancels subscription, reverts to FREE, records CRP, never calls refund
    const res1 = await POST(
      createSignedDisputeRequest({
        eventId: "evt_card_dispute_1",
        disputeId: "dp_card_1",
        chargeId: "ch_card_1",
        paymentIntentId: "pi_card_disputed_1",
        amount: 3990,
      }),
    );
    assert.equal(res1.status, 200);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.deepEqual(cancelCalls, ["sub_stripe_disputed_1"]);
    assert.equal(refundCalls.length, 0, "must NEVER refund an already disputed payment");
    assert.equal(refundRecords.length, 1);
    assert.equal(refundRecords[0].crpNormalized, "06/654321");
    assert.equal(refundRecords[0].status, "DISPUTED");
    assert.equal(refundRecords[0].paymentMethod, "CARD");

    // 2. Replaying same event does nothing (no second cancel, no second record)
    const res2 = await POST(
      createSignedDisputeRequest({
        eventId: "evt_card_dispute_1",
        disputeId: "dp_card_1",
        chargeId: "ch_card_1",
        paymentIntentId: "pi_card_disputed_1",
        amount: 3990,
      }),
    );
    assert.equal(res2.status, 200);
    assert.deepEqual(cancelCalls, ["sub_stripe_disputed_1"]);
    assert.equal(refundRecords.length, 1);

    // 3. New subscription created later MUST NOT be canceled by a late/duplicate dispute of the old subscription
    sub = {
      ...sub,
      stripeSubscriptionId: "sub_stripe_NEW_2",
      plan: "ULTRA",
      status: "ACTIVE",
    };
    const res3 = await POST(
      createSignedDisputeRequest({
        eventId: "evt_card_dispute_late_retry",
        disputeId: "dp_card_1",
        chargeId: "ch_card_1",
        paymentIntentId: "pi_card_disputed_1",
        amount: 3990,
      }),
    );
    assert.equal(res3.status, 200);
    assert.equal(sub.stripeSubscriptionId, "sub_stripe_NEW_2");
    assert.equal(sub.plan, "ULTRA");
    assert.equal(sub.status, "ACTIVE");
    assert.deepEqual(cancelCalls, ["sub_stripe_disputed_1"]);
  } finally {
    stripe.invoicePayments.list = origInvoicePaymentsList;
    stripe.subscriptions.cancel = origSubCancel;
    stripe.refunds.create = origRefundCreate;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    (prisma.acquisitionLead as unknown as { findFirst: typeof origLeadFindFirst }).findFirst = origLeadFindFirst;
    (prisma.subscription as unknown as { findFirst: typeof origSubFindFirst }).findFirst = origSubFindFirst;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19c: non-subscription dispute (e.g. Vitrine appointment) does not touch subscriptions", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const cancelCalls: string[] = [];
  const stripe = getStripe();
  const origInvoicePaymentsList = stripe.invoicePayments.list;
  const origSubCancel = stripe.subscriptions.cancel;

  (stripe.invoicePayments as unknown as { list: () => Promise<{ data: unknown[] }> }).list = async () => ({
    data: [],
  });
  (stripe.subscriptions as unknown as { cancel: (id: string) => Promise<unknown> }).cancel = async (id) => {
    cancelCalls.push(id);
    return { id };
  };

  const origPixFindUnique = prisma.pixPlanPayment.findUnique;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  (prisma.pixPlanPayment as unknown as { findUnique: () => Promise<null> }).findUnique = async () => null;
  (prisma.acquisitionLead as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;

  try {
    const res = await POST(
      createSignedDisputeRequest({
        eventId: "evt_vitrine_dispute_1",
        disputeId: "dp_vitrine_1",
        chargeId: "ch_vitrine_1",
        paymentIntentId: "pi_vitrine_1",
        amount: 20000,
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(cancelCalls.length, 0);
  } finally {
    stripe.invoicePayments.list = origInvoicePaymentsList;
    stripe.subscriptions.cancel = origSubCancel;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    (prisma.acquisitionLead as unknown as { findFirst: typeof origLeadFindFirst }).findFirst = origLeadFindFirst;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19c: disputing ONLY card upgrade reverts to Pro without canceling or charging, then disputing Pro cancels to FREE without refunding disputed upgrade", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const prevProPrice = process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_pro_monthly_qa19c";

  const processedEvents = new Set<string>();
  const refundRecords: StoredRefundRecord[] = [];
  let sub: StoredSub = {
    id: "sub_local_upg_1",
    userId: PROF_ID,
    stripeCustomerId: "cus_card_upg",
    stripeSubscriptionId: "sub_stripe_ultra_1",
    stripePriceId: "price_ultra_monthly",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "ULTRA",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
  };

  const cancelCalls: string[] = [];
  const updateCalls: Array<Record<string, unknown>> = [];
  const refundCalls: Array<Record<string, unknown>> = [];
  const nowUnix = Math.floor(Date.now() / 1000);

  const stripe = getStripe();
  const origInvoicePaymentsList = stripe.invoicePayments.list;
  const origInvoicesList = stripe.invoices.list;
  const origDisputesList = stripe.disputes.list;
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubUpdate = stripe.subscriptions.update;
  const origSubCancel = stripe.subscriptions.cancel;
  const origRefundCreate = stripe.refunds.create;

  (stripe.invoicePayments as unknown as {
    list: (p: { payment?: { payment_intent?: string } }) => Promise<{ data: Array<Record<string, unknown>> }>;
  }).list = async (p) => {
    const pi = p.payment?.payment_intent;
    if (pi === "pi_card_upg_only") {
      return {
        data: [
          {
            id: "inpay_upg",
            status: "paid",
            invoice: {
              id: "in_upg_1",
              billing_reason: "subscription_update",
              created: nowUnix - 3600,
              parent: { type: "subscription_details", subscription_details: { subscription: "sub_stripe_ultra_1" } },
            },
          },
        ],
      };
    }
    return {
      data: [
        {
          id: "inpay_pro",
          status: "paid",
          invoice: {
            id: "in_pro_1",
            billing_reason: "subscription_create",
            created: nowUnix - 7200,
            parent: { type: "subscription_details", subscription_details: { subscription: "sub_stripe_ultra_1" } },
          },
        },
      ],
    };
  };

  (stripe.invoices as unknown as { list: () => Promise<{ data: Array<Record<string, unknown>> }> }).list = async () => ({
    data: [
      {
        id: "in_upg_1",
        billing_reason: "subscription_update",
        amount_paid: 3000,
        created: nowUnix - 3600,
        payments: { data: [{ payment: { payment_intent: "pi_card_upg_only" } }] },
      },
      {
        id: "in_pro_1",
        billing_reason: "subscription_create",
        amount_paid: 3990,
        created: nowUnix - 7200,
        payments: { data: [{ payment: { payment_intent: "pi_card_pro_main" } }] },
      },
    ],
  });
  (stripe.disputes as unknown as { list: () => Promise<{ data: unknown[] }> }).list = async () => ({ data: [] });
  (stripe.subscriptions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    items: { data: [{ id: "si_ultra_1" }] },
    metadata: { userId: PROF_ID, tier: "ULTRA", interval: "monthly" },
  });
  (stripe.subscriptions as unknown as { update: (id: string, p: Record<string, unknown>) => Promise<Record<string, unknown>> }).update =
    async (id, p) => {
      updateCalls.push(p);
      return { id };
    };
  (stripe.subscriptions as unknown as { cancel: (id: string) => Promise<Record<string, unknown>> }).cancel = async (id) => {
    cancelCalls.push(id);
    return { id, status: "canceled" };
  };
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: `re_card_cascade_${refundCalls.length}` };
  };

  const origPixFindUnique = prisma.pixPlanPayment.findUnique;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  const origSubFindFirst = prisma.subscription.findFirst;
  const origTx = prisma.$transaction;

  (prisma.pixPlanPayment as unknown as { findUnique: () => Promise<null> }).findUnique = async () => null;
  (prisma.acquisitionLead as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;
  (prisma.subscription as unknown as { findFirst: (args: { where: { stripeSubscriptionId?: string } }) => Promise<StoredSub | null> }).findFirst =
    async (args) => (sub.stripeSubscriptionId === args.where.stripeSubscriptionId ? { ...sub } : null);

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
          findUnique: async () => ({ crpCode: "06/777777", professionalRegistry: "CRP 06/777777" }),
        },
        user: {
          findUnique: async () => ({ email: "upg@psiquia.test", name: "Dra. Up" }),
        },
        planRefundRecord: {
          findFirst: async (args: { where: Record<string, unknown> }) => {
            return (
              refundRecords.find((r) => {
                if (args.where.stripePaymentIntentId && r.stripePaymentIntentId !== args.where.stripePaymentIntentId) return false;
                if (args.where.crpNormalized && r.crpNormalized !== args.where.crpNormalized) return false;
                if (args.where.item && r.item !== args.where.item) return false;
                if (typeof args.where.status === "string" && r.status !== args.where.status) return false;
                return true;
              }) ?? null
            );
          },
          create: async (args: { data: Omit<StoredRefundRecord, "id"> }) => {
            const row: StoredRefundRecord = { id: `ref_${refundRecords.length + 1}`, ...args.data };
            refundRecords.push(row);
            return row;
          },
        },
      };
      return fn(tx);
    };

  try {
    // Step 1: Upgrade disputed first -> MUST NOT cancel subscription, reverts to PRO with proration_behavior: "none"
    const resUpg = await POST(
      createSignedDisputeRequest({
        eventId: "evt_card_upg_first",
        disputeId: "dp_upg_1",
        chargeId: "ch_upg_1",
        paymentIntentId: "pi_card_upg_only",
        amount: 3000,
      }),
    );
    assert.equal(resUpg.status, 200);
    assert.equal(cancelCalls.length, 0, "upgrade-only dispute must NOT cancel subscription");
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].proration_behavior, "none");
    assert.equal(sub.plan, "PRO");
    assert.equal(sub.status, "ACTIVE");
    assert.equal(refundCalls.length, 0);

    // Step 2: Minutes later, Pro is also disputed -> cancels subscription, reverts to FREE, MUST NOT refund already-disputed upgrade
    const resPro = await POST(
      createSignedDisputeRequest({
        eventId: "evt_card_pro_second",
        disputeId: "dp_pro_1",
        chargeId: "ch_pro_1",
        paymentIntentId: "pi_card_pro_main",
        amount: 3990,
      }),
    );
    assert.equal(resPro.status, 200);
    assert.deepEqual(cancelCalls, ["sub_stripe_ultra_1"]);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(refundCalls.length, 0, "must NOT refund upgrade that was already disputed");
  } finally {
    stripe.invoicePayments.list = origInvoicePaymentsList;
    stripe.invoices.list = origInvoicesList;
    stripe.disputes.list = origDisputesList;
    stripe.subscriptions.retrieve = origSubRetrieve;
    stripe.subscriptions.update = origSubUpdate;
    stripe.subscriptions.cancel = origSubCancel;
    stripe.refunds.create = origRefundCreate;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    (prisma.acquisitionLead as unknown as { findFirst: typeof origLeadFindFirst }).findFirst = origLeadFindFirst;
    (prisma.subscription as unknown as { findFirst: typeof origSubFindFirst }).findFirst = origSubFindFirst;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
    if (prevProPrice === undefined) delete process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
    else process.env.STRIPE_PRICE_ID_PRO_MONTHLY = prevProPrice;
  }
});

test("QA-19c: disputing Pro after non-disputed card upgrade cancels to FREE and auto-refunds ONLY the upgrade", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const processedEvents = new Set<string>();
  const refundRecords: StoredRefundRecord[] = [];
  let sub: StoredSub = {
    id: "sub_local_pro_upg_2",
    userId: PROF_ID,
    stripeCustomerId: "cus_card_2",
    stripeSubscriptionId: "sub_stripe_ultra_2",
    stripePriceId: "price_ultra_monthly",
    billingSource: "STRIPE_SUBSCRIPTION",
    plan: "ULTRA",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: new Date(Date.now() + 25 * 24 * 60 * 60 * 1000),
    cancelAtPeriodEnd: false,
  };

  const cancelCalls: string[] = [];
  const refundCalls: Array<Record<string, unknown>> = [];
  const nowUnix = Math.floor(Date.now() / 1000);

  const stripe = getStripe();
  const origInvoicePaymentsList = stripe.invoicePayments.list;
  const origInvoicesList = stripe.invoices.list;
  const origDisputesList = stripe.disputes.list;
  const origSubCancel = stripe.subscriptions.cancel;
  const origRefundCreate = stripe.refunds.create;

  (stripe.invoicePayments as unknown as { list: () => Promise<{ data: Array<Record<string, unknown>> }> }).list = async () => ({
    data: [
      {
        id: "inpay_pro_2",
        status: "paid",
        invoice: {
          id: "in_pro_2",
          billing_reason: "subscription_create",
          created: nowUnix - 7200,
          parent: { type: "subscription_details", subscription_details: { subscription: "sub_stripe_ultra_2" } },
        },
      },
    ],
  });
  (stripe.invoices as unknown as { list: () => Promise<{ data: Array<Record<string, unknown>> }> }).list = async () => ({
    data: [
      {
        id: "in_upg_2",
        billing_reason: "subscription_update",
        amount_paid: 3000,
        created: nowUnix - 3600,
        payments: { data: [{ payment: { payment_intent: "pi_card_upg_undisputed" } }] },
      },
      {
        id: "in_pro_2",
        billing_reason: "subscription_create",
        amount_paid: 3990,
        created: nowUnix - 7200,
        payments: { data: [{ payment: { payment_intent: "pi_card_pro_disputed_2" } }] },
      },
    ],
  });
  (stripe.disputes as unknown as { list: () => Promise<{ data: unknown[] }> }).list = async () => ({ data: [] });
  (stripe.subscriptions as unknown as { cancel: (id: string) => Promise<Record<string, unknown>> }).cancel = async (id) => {
    cancelCalls.push(id);
    return { id, status: "canceled" };
  };
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: "re_upg_cascade_2" };
  };

  const origPixFindUnique = prisma.pixPlanPayment.findUnique;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  const origSubFindFirst = prisma.subscription.findFirst;
  const origPlanRefundFindFirst = prisma.planRefundRecord.findFirst;
  const origTx = prisma.$transaction;

  (prisma.pixPlanPayment as unknown as { findUnique: () => Promise<null> }).findUnique = async () => null;
  (prisma.acquisitionLead as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;
  (prisma.subscription as unknown as { findFirst: () => Promise<StoredSub> }).findFirst = async () => ({ ...sub });
  (prisma.planRefundRecord as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;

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
          findUnique: async () => ({ crpCode: "06/888888", professionalRegistry: "CRP 06/888888" }),
        },
        user: {
          findUnique: async () => ({ email: "pro2@psiquia.test", name: "Dra. Pro2" }),
        },
        planRefundRecord: {
          findFirst: async () => null,
          create: async (args: { data: Omit<StoredRefundRecord, "id"> }) => {
            const row: StoredRefundRecord = { id: `ref_${refundRecords.length + 1}`, ...args.data };
            refundRecords.push(row);
            return row;
          },
        },
      };
      return fn(tx);
    };

  try {
    const res = await POST(
      createSignedDisputeRequest({
        eventId: "evt_card_pro_with_upg",
        disputeId: "dp_pro_2",
        chargeId: "ch_pro_2",
        paymentIntentId: "pi_card_pro_disputed_2",
        amount: 3990,
      }),
    );
    assert.equal(res.status, 200);
    assert.deepEqual(cancelCalls, ["sub_stripe_ultra_2"]);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_card_upg_undisputed");
  } finally {
    stripe.invoicePayments.list = origInvoicePaymentsList;
    stripe.invoices.list = origInvoicesList;
    stripe.disputes.list = origDisputesList;
    stripe.subscriptions.cancel = origSubCancel;
    stripe.refunds.create = origRefundCreate;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    (prisma.acquisitionLead as unknown as { findFirst: typeof origLeadFindFirst }).findFirst = origLeadFindFirst;
    (prisma.subscription as unknown as { findFirst: typeof origSubFindFirst }).findFirst = origSubFindFirst;
    (prisma.planRefundRecord as unknown as { findFirst: typeof origPlanRefundFindFirst }).findFirst = origPlanRefundFindFirst;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

