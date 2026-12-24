import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";
import {
  approvePlanRefundRequest,
  createPlanRefundRequestForUser,
  parseCrpRegionAndNumber,
} from "@/modules/billing/application/plan-refunds.application";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa19b_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa19b_123456";
const PROF_ID = "00000000-0000-4000-8000-000000019b01";
const PROF_OTHER_ACCOUNT_ID = "00000000-0000-4000-8000-000000019b02";
const ADMIN_ID = "00000000-0000-4000-8000-000000019b99";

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
  created_at?: Date;
  updated_at?: Date;
}

interface StoredRefundRecord {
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

test("QA-19b: disputing Pro Pix cascades automatic refund ONLY to paid upgrade (never refunding disputed Pro)", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const now = new Date();
  const periodEnd = new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000);
  const payments: StoredPixPayment[] = [
    {
      id: "pix_pro_1",
      userId: PROF_ID,
      stripeCheckoutSessionId: "cs_pro_1",
      stripePaymentIntentId: "pi_pro_disputed",
      kind: "NEW_PERIOD",
      tier: "PRO",
      interval: "monthly",
      amountCents: 3990,
      previousTier: null,
      grantedFrom: now,
      grantedUntil: periodEnd,
      status: "PAID",
      revokedAt: null,
    },
    {
      id: "pix_upg_1",
      userId: PROF_ID,
      stripeCheckoutSessionId: "cs_upg_1",
      stripePaymentIntentId: "pi_upg_paid",
      kind: "UPGRADE",
      tier: "ULTRA",
      interval: "monthly",
      amountCents: 3000,
      previousTier: "PRO",
      grantedFrom: now,
      grantedUntil: periodEnd,
      status: "PAID",
      revokedAt: null,
    },
  ];

  let sub: StoredSub = {
    id: "sub_1",
    userId: PROF_ID,
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: null,
    stripePriceId: null,
    billingSource: "PIX_PREPAID",
    plan: "ULTRA",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: false,
    expirationNoticeSentFor: null,
  };

  const refundCalls: Array<Record<string, unknown>> = [];
  const stripe = getStripe();
  const origRefund = stripe.refunds.create;
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: `re_cascade_${refundCalls.length}` };
  };

  const origTx = prisma.$transaction;
  const origPixFindUnique = prisma.pixPlanPayment.findUnique;

  (prisma.pixPlanPayment as unknown as { findUnique: (a: { where: { stripePaymentIntentId?: string } }) => Promise<StoredPixPayment | null> }).findUnique =
    async (args) => payments.find((p) => p.stripePaymentIntentId === args.where.stripePaymentIntentId) ?? null;

  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        pixPlanPayment: {
          findUnique: async (args: { where: { stripePaymentIntentId?: string } }) =>
            payments.find((p) => p.stripePaymentIntentId === args.where.stripePaymentIntentId) ?? null,
          findMany: async () => payments.filter((p) => p.kind === "UPGRADE" && p.status === "PAID"),
          update: async (args: { where: { id: string }; data: Partial<StoredPixPayment> }) => {
            const target = payments.find((p) => p.id === args.where.id);
            if (target) Object.assign(target, args.data);
            return target;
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
          findUnique: async () => ({ crpCode: "06/123456", professionalRegistry: "CRP 06/123456" }),
        },
        user: {
          findUnique: async () => ({ email: "dra@psiquia.test", name: "Dra. Ana" }),
        },
        planRefundRecord: {
          findFirst: async () => null,
          create: async () => ({ id: "ref_1" }),
        },
      };
      return fn(tx);
    };

  try {
    const res = await POST(
      createSignedWebhookRequest({
        id: "evt_qa19b_pro_dispute",
        object: "event",
        type: "charge.dispute.created",
        data: {
          object: {
            id: "dp_pro_1",
            object: "dispute",
            payment_intent: "pi_pro_disputed",
          },
        },
      }),
    );

    assert.equal(res.status, 200);
    assert.equal(sub.plan, "FREE");
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_upg_paid");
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

test("QA-19b: partial charge.refunded does NOT revoke Pix plan", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const now = new Date();
  const periodEnd = new Date(now.getTime() + 20 * 24 * 60 * 60 * 1000);
  const payment: StoredPixPayment = {
    id: "pix_pro_partial",
    userId: PROF_ID,
    stripeCheckoutSessionId: "cs_pro_partial",
    stripePaymentIntentId: "pi_pro_partial",
    kind: "NEW_PERIOD",
    tier: "PRO",
    interval: "monthly",
    amountCents: 3990,
    previousTier: null,
    grantedFrom: now,
    grantedUntil: periodEnd,
    status: "PAID",
    revokedAt: null,
  };
  let sub: StoredSub = {
    id: "sub_partial",
    userId: PROF_ID,
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: null,
    stripePriceId: null,
    billingSource: "PIX_PREPAID",
    plan: "PRO",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: false,
    expirationNoticeSentFor: null,
  };

  const origTx = prisma.$transaction;
  const origPixFindUnique = prisma.pixPlanPayment.findUnique;

  (prisma.pixPlanPayment as unknown as { findUnique: () => Promise<StoredPixPayment> }).findUnique = async () => payment;
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        pixPlanPayment: {
          findUnique: async () => payment,
          findMany: async () => [],
          update: async (args: { data: Partial<StoredPixPayment> }) => {
            Object.assign(payment, args.data);
            return payment;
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
        id: "evt_qa19b_partial_refund",
        object: "event",
        type: "charge.refunded",
        data: {
          object: {
            id: "ch_pro_partial",
            object: "charge",
            payment_intent: "pi_pro_partial",
            amount: 3990,
            amount_refunded: 500,
            refunded: false,
          },
        },
      }),
    );

    assert.equal(res.status, 200);
    assert.equal(sub.plan, "PRO", "partial refund must NOT revoke the plan");
    assert.equal(payment.status, "PAID");
  } finally {
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19b: Pix upgrade paid after Pro already expired is auto-refunded without activating Ultra", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const expiredEnd = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const sub: StoredSub = {
    id: "sub_expired_pro",
    userId: PROF_ID,
    stripeCustomerId: "cus_exp",
    stripeSubscriptionId: null,
    stripePriceId: null,
    billingSource: "PIX_PREPAID",
    plan: "PRO",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: expiredEnd,
    cancelAtPeriodEnd: false,
    expirationNoticeSentFor: null,
  };
  const payments: StoredPixPayment[] = [];
  const refundCalls: Array<Record<string, unknown>> = [];

  const stripe = getStripe();
  const origRefund = stripe.refunds.create;
  (stripe.refunds as unknown as { create: (p: Record<string, unknown>) => Promise<unknown> }).create = async (p) => {
    refundCalls.push(p);
    return { id: "re_expired_upgrade_1" };
  };

  const origTx = prisma.$transaction;
  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        pixPlanPayment: {
          findFirst: async () => null,
          create: async (args: { data: Omit<StoredPixPayment, "id" | "revokedAt"> & { revokedAt?: Date | null } }) => {
            const row: StoredPixPayment = { id: `p_${payments.length + 1}`, ...args.data, revokedAt: args.data.revokedAt ?? null };
            payments.push(row);
            return row;
          },
        },
        subscription: {
          findUnique: async () => ({ ...sub }),
          update: async () => {
            throw new Error("must not activate Ultra when Pro already expired");
          },
        },
      };
      return fn(tx);
    };

  try {
    const res = await POST(
      createSignedWebhookRequest({
        id: "evt_qa19b_late_upgrade",
        object: "event",
        type: "checkout.session.async_payment_succeeded",
        data: {
          object: {
            id: "cs_late_upgrade",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            customer: "cus_exp",
            payment_intent: "pi_late_upgrade",
            amount_total: 3000,
            metadata: { kind: "pix_plan_upgrade", userId: PROF_ID, tier: "ULTRA", interval: "monthly" },
          },
        },
      }),
    );

    assert.equal(res.status, 200);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].payment_intent, "pi_late_upgrade");
    assert.equal(payments[0]?.status, "REFUNDED");
  } finally {
    stripe.refunds.create = origRefund;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
});

test("QA-19b: CRP refund history flags repeated refund across accounts without auto-denying, and Admin approval executes Stripe refund idempotently (Pix + Card)", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevProMonthly = process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_pro_monthly_qa19b";

  assert.deepEqual(parseCrpRegionAndNumber("06/123456", null), {
    crpRegion: "06",
    crpNumber: "123456",
    crpNormalized: "06/123456",
  });
  assert.deepEqual(parseCrpRegionAndNumber(null, "CRP 06-123456"), {
    crpRegion: "06",
    crpNumber: "123456",
    crpNormalized: "06/123456",
  });

  const now = new Date("2026-09-10T15:00:00.000Z");
  const periodEnd = new Date("2026-10-08T15:00:00.000Z");
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

  const refundRecords: StoredRefundRecord[] = [
    // Prior completed upgrade refund from a deleted/previous account with the SAME CRP 06/123456
    {
      id: "ref_prior_deleted_acct",
      userId: null,
      userEmailSnapshot: "old@psiquia.test",
      userNameSnapshot: "Dra. Antiga",
      crpRegion: "06",
      crpNumber: "123456",
      crpNormalized: "06/123456",
      item: "UPGRADE",
      scope: "UPGRADE_ONLY",
      paymentMethod: "PIX",
      interval: "monthly",
      amountCents: 3000,
      status: "COMPLETED",
      isRepeatedRefund: false,
      stripePaymentIntentId: null,
      stripeUpgradePaymentIntentId: "pi_old_upg",
      stripeSubscriptionId: null,
      stripeRefundIds: ["re_old_1"],
      requestedAt: new Date("2026-08-01T15:00:00.000Z"),
      resolvedAt: new Date("2026-08-02T15:00:00.000Z"),
      resolvedByUserId: ADMIN_ID,
    },
  ];

  const pixPayments: StoredPixPayment[] = [
    {
      id: "pix_new_pro",
      userId: PROF_OTHER_ACCOUNT_ID,
      stripeCheckoutSessionId: "cs_new_pro",
      stripePaymentIntentId: "pi_new_pro",
      kind: "NEW_PERIOD",
      tier: "PRO",
      interval: "monthly",
      amountCents: 3990,
      previousTier: null,
      grantedFrom: twoDaysAgo,
      grantedUntil: periodEnd,
      status: "PAID",
      revokedAt: null,
    },
    {
      id: "pix_new_upg",
      userId: PROF_OTHER_ACCOUNT_ID,
      stripeCheckoutSessionId: "cs_new_upg",
      stripePaymentIntentId: "pi_new_upg",
      kind: "UPGRADE",
      tier: "ULTRA",
      interval: "monthly",
      amountCents: 3000,
      previousTier: "PRO",
      grantedFrom: twoDaysAgo,
      grantedUntil: periodEnd,
      status: "PAID",
      revokedAt: null,
    },
  ];

  let sub: StoredSub = {
    id: "sub_other",
    userId: PROF_OTHER_ACCOUNT_ID,
    stripeCustomerId: "cus_other",
    stripeSubscriptionId: null,
    stripePriceId: null,
    billingSource: "PIX_PREPAID",
    plan: "ULTRA",
    interval: "monthly",
    status: "ACTIVE",
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: false,
    expirationNoticeSentFor: null,
    created_at: twoDaysAgo,
    updated_at: twoDaysAgo,
  };

  const refundCalls: Array<{ params: Record<string, unknown>; idempotencyKey?: string }> = [];
  const subUpdateCalls: Array<Record<string, unknown>> = [];
  const subCancelCalls: string[] = [];

  const stripe = getStripe();
  const origRefund = stripe.refunds.create;
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubUpdate = stripe.subscriptions.update;
  const origSubCancel = stripe.subscriptions.cancel;
  const origInvoicesList = stripe.invoices.list;

  (stripe.refunds as unknown as {
    create: (p: Record<string, unknown>, o?: { idempotencyKey?: string }) => Promise<{ id: string }>;
  }).create = async (p, o) => {
    refundCalls.push({ params: p, idempotencyKey: o?.idempotencyKey });
    return { id: `re_admin_${refundCalls.length}` };
  };
  (stripe.subscriptions as unknown as { retrieve: (id: string) => Promise<Record<string, unknown>> }).retrieve = async (id) => ({
    id,
    items: { data: [{ id: "si_item_1" }] },
    metadata: { userId: PROF_OTHER_ACCOUNT_ID, tier: "ULTRA", interval: "monthly" },
  });
  (stripe.subscriptions as unknown as { update: (id: string, p: Record<string, unknown>) => Promise<Record<string, unknown>> }).update =
    async (_id, p) => {
      subUpdateCalls.push(p);
      return { id: _id };
    };
  (stripe.subscriptions as unknown as { cancel: (id: string) => Promise<Record<string, unknown>> }).cancel = async (id) => {
    subCancelCalls.push(id);
    return { id, status: "canceled" };
  };
  (stripe.invoices as unknown as { list: () => Promise<{ data: Array<Record<string, unknown>> }> }).list = async () => ({
    data: [
      {
        id: "in_upgrade_1",
        billing_reason: "subscription_update",
        amount_paid: 3000,
        created: Math.floor(twoDaysAgo.getTime() / 1000),
        payments: { data: [{ payment: { payment_intent: "pi_card_upgrade_inv" } }] },
      },
      {
        id: "in_pro_1",
        billing_reason: "subscription_create",
        amount_paid: 3990,
        created: Math.floor(twoDaysAgo.getTime() / 1000),
        payments: { data: [{ payment: { payment_intent: "pi_card_pro_inv" } }] },
      },
    ],
  });

  const origUserFindUnique = prisma.user.findUnique;
  const origPixFindUnique = prisma.pixPlanPayment.findUnique;
  const origPlanRefundUpdate = prisma.planRefundRecord.update;
  const origSubUpdateMany = prisma.subscription.updateMany;
  const origTx = prisma.$transaction;

  (prisma.user as unknown as { findUnique: () => Promise<Record<string, unknown>> }).findUnique = async () => ({
    id: PROF_OTHER_ACCOUNT_ID,
    email: "nova@psiquia.test",
    name: "Dra. Nova Conta",
    subscription: sub,
    scheduleConfig: { crpCode: "06/123456", professionalRegistry: "CRP 06/123456" },
  });
  (prisma.pixPlanPayment as unknown as { findUnique: (a: { where: { stripePaymentIntentId?: string } }) => Promise<StoredPixPayment | null> }).findUnique =
    async (args) => pixPayments.find((p) => p.stripePaymentIntentId === args.where.stripePaymentIntentId) ?? null;
  (prisma.planRefundRecord as unknown as { update: (a: { where: { id: string }; data: Partial<StoredRefundRecord> }) => Promise<StoredRefundRecord | undefined> }).update =
    async (args) => {
      const target = refundRecords.find((r) => r.id === args.where.id);
      if (target) Object.assign(target, args.data);
      return target;
    };
  (prisma.subscription as unknown as { updateMany: (a: { data: Partial<StoredSub> }) => Promise<{ count: number }> }).updateMany =
    async (args) => {
      sub = { ...sub, ...args.data };
      return { count: 1 };
    };

  (prisma as unknown as { $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).$transaction =
    async (fn) => {
      const tx = {
        $executeRaw: async () => 1,
        pixPlanPayment: {
          findMany: async () => pixPayments.filter((p) => p.status === "PAID"),
          findUnique: async (args: { where: { stripePaymentIntentId?: string } }) =>
            pixPayments.find((p) => p.stripePaymentIntentId === args.where.stripePaymentIntentId) ?? null,
          update: async (args: { where: { id: string }; data: Partial<StoredPixPayment> }) => {
            const target = pixPayments.find((p) => p.id === args.where.id);
            if (target) Object.assign(target, args.data);
            return target;
          },
        },
        subscription: {
          findUnique: async () => ({ ...sub }),
          update: async (args: { data: Partial<StoredSub> }) => {
            sub = { ...sub, ...args.data };
            return sub;
          },
        },
        planRefundRecord: {
          findFirst: async (args: { where: Record<string, unknown> }) => {
            return (
              refundRecords.find((r) => {
                if (args.where.userId && r.userId !== args.where.userId) return false;
                if (args.where.scope && r.scope !== args.where.scope) return false;
                if (args.where.crpNormalized && r.crpNormalized !== args.where.crpNormalized) return false;
                if (args.where.item && r.item !== args.where.item) return false;
                if (typeof args.where.status === "string" && r.status !== args.where.status) return false;
                if (
                  args.where.status &&
                  typeof args.where.status === "object" &&
                  "in" in args.where.status &&
                  Array.isArray((args.where.status as { in: string[] }).in)
                ) {
                  if (!(args.where.status as { in: string[] }).in.includes(r.status)) return false;
                }
                return true;
              }) ?? null
            );
          },
          findUnique: async (args: { where: { id: string } }) =>
            refundRecords.find((r) => r.id === args.where.id) ?? null,
          create: async (args: { data: Omit<StoredRefundRecord, "id" | "stripeRefundIds" | "resolvedAt" | "resolvedByUserId"> }) => {
            const created: StoredRefundRecord = {
              id: `ref_created_${refundRecords.length + 1}`,
              stripeRefundIds: [],
              resolvedAt: null,
              resolvedByUserId: null,
              ...args.data,
            };
            refundRecords.push(created);
            return created;
          },
          update: async (args: { where: { id: string }; data: Partial<StoredRefundRecord> }) => {
            const target = refundRecords.find((r) => r.id === args.where.id);
            if (target) Object.assign(target, args.data);
            return target;
          },
        },
      };
      return fn(tx);
    };

  try {
    // 1. New account with same CRP requests UPGRADE_ONLY refund -> NOT denied, flagged isRepeatedRefund: true
    const reqRes = await createPlanRefundRequestForUser(PROF_OTHER_ACCOUNT_ID, "UPGRADE_ONLY", now);
    assert.equal(reqRes.ok, true);
    if (!reqRes.ok) throw new Error("expected ok");
    assert.equal(reqRes.isRepeatedRefund, true);

    // 2. Admin approves Pix UPGRADE_ONLY -> refunds pi_new_upg, reverts to PRO keeping expiry
    const approveRes = await approvePlanRefundRequest(reqRes.recordId, ADMIN_ID, now);
    assert.equal(approveRes.ok, true);
    assert.equal(refundCalls.length, 1);
    assert.equal(refundCalls[0].params.payment_intent, "pi_new_upg");
    assert.equal(sub.plan, "PRO");
    assert.equal(sub.currentPeriodEnd?.getTime(), periodEnd.getTime());

    // 3. Re-approving the same record MUST NOT refund twice
    const approveAgain = await approvePlanRefundRequest(reqRes.recordId, ADMIN_ID, now);
    assert.equal(approveAgain.ok, false);
    if (!approveAgain.ok) assert.equal(approveAgain.alreadyResolved, true);
    assert.equal(refundCalls.length, 1);

    // 4. Card UPGRADE_ONLY -> updates subscription to PRO with proration_behavior: "none" and refunds upgrade invoice
    refundRecords.push({
      id: "ref_card_upg",
      userId: PROF_OTHER_ACCOUNT_ID,
      userEmailSnapshot: "nova@psiquia.test",
      userNameSnapshot: "Dra. Nova Conta",
      crpRegion: "06",
      crpNumber: "123456",
      crpNormalized: "06/123456",
      item: "UPGRADE",
      scope: "UPGRADE_ONLY",
      paymentMethod: "CARD",
      interval: "monthly",
      amountCents: 3000,
      status: "PENDING",
      isRepeatedRefund: true,
      stripePaymentIntentId: null,
      stripeUpgradePaymentIntentId: null,
      stripeSubscriptionId: "sub_card_ultra_1",
      stripeRefundIds: [],
      requestedAt: now,
      resolvedAt: null,
      resolvedByUserId: null,
    });
    const cardUpgRes = await approvePlanRefundRequest("ref_card_upg", ADMIN_ID, now);
    assert.equal(cardUpgRes.ok, true);
    assert.equal(subUpdateCalls.length, 1);
    assert.equal(subUpdateCalls[0].proration_behavior, "none");
    assert.equal(refundCalls[1].params.payment_intent, "pi_card_upgrade_inv");
    assert.equal(sub.plan, "PRO");

    // 5. Card FULL -> cancels subscription and refunds period invoices
    refundRecords.push({
      id: "ref_card_full",
      userId: PROF_OTHER_ACCOUNT_ID,
      userEmailSnapshot: "nova@psiquia.test",
      userNameSnapshot: "Dra. Nova Conta",
      crpRegion: "06",
      crpNumber: "123456",
      crpNormalized: "06/123456",
      item: "ULTRA",
      scope: "FULL",
      paymentMethod: "CARD",
      interval: "monthly",
      amountCents: 6990,
      status: "PENDING",
      isRepeatedRefund: false,
      stripePaymentIntentId: null,
      stripeUpgradePaymentIntentId: null,
      stripeSubscriptionId: "sub_card_ultra_1",
      stripeRefundIds: [],
      requestedAt: now,
      resolvedAt: null,
      resolvedByUserId: null,
    });
    const cardFullRes = await approvePlanRefundRequest("ref_card_full", ADMIN_ID, now);
    assert.equal(cardFullRes.ok, true);
    assert.deepEqual(subCancelCalls, ["sub_card_ultra_1"]);
    assert.equal(sub.plan, "FREE");
    assert.equal(sub.status, "CANCELED");
    assert.equal(refundCalls.length, 4); // 1 Pix upg + 1 Card upg + 2 Card full invoices
  } finally {
    stripe.refunds.create = origRefund;
    stripe.subscriptions.retrieve = origSubRetrieve;
    stripe.subscriptions.update = origSubUpdate;
    stripe.subscriptions.cancel = origSubCancel;
    stripe.invoices.list = origInvoicesList;
    (prisma.user as unknown as { findUnique: typeof origUserFindUnique }).findUnique = origUserFindUnique;
    (prisma.pixPlanPayment as unknown as { findUnique: typeof origPixFindUnique }).findUnique = origPixFindUnique;
    (prisma.planRefundRecord as unknown as { update: typeof origPlanRefundUpdate }).update = origPlanRefundUpdate;
    (prisma.subscription as unknown as { updateMany: typeof origSubUpdateMany }).updateMany = origSubUpdateMany;
    (prisma as unknown as { $transaction: typeof origTx }).$transaction = origTx;
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevProMonthly === undefined) delete process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
    else process.env.STRIPE_PRICE_ID_PRO_MONTHLY = prevProMonthly;
  }
});
