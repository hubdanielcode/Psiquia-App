import assert from "node:assert/strict";
import test from "node:test";
import type Stripe from "stripe";
import { processStripeWebhookEvent } from "@/modules/billing/application/stripe-webhook.application";
import { prisma } from "@/shared/database/prisma";

function makeDisputeEvent(
  type: "charge.dispute.created" | "charge.dispute.closed",
  overrides: Partial<Stripe.Dispute> = {},
): Stripe.Event {
  return {
    id: `evt_med_${type}_${Date.now()}`,
    type,
    data: {
      object: {
        id: "dp_med_test_1",
        object: "dispute",
        amount: 20000,
        currency: "brl",
        charge: "ch_med_test_1",
        payment_intent: "pi_med_test_1",
        reason: "fraudulent",
        status: type === "charge.dispute.created" ? "needs_response" : "lost",
        ...overrides,
      } as Stripe.Dispute,
    },
  } as unknown as Stripe.Event;
}

test("MED: charge.dispute.created marks AcquisitionLead DISPUTED without reversing transfer", async () => {
  const leadModel = prisma.acquisitionLead as unknown as Record<string, unknown>;
  const pixModel = prisma.pixPlanPayment as unknown as Record<string, unknown>;
  const origPixFind = pixModel.findUnique;
  const origLeadFind = leadModel.findFirst;
  const origLeadUpdate = leadModel.update;

  let updatedData: Record<string, unknown> | null = null;
  let reversalCalled = false;

  pixModel.findUnique = async () => null;
  leadModel.findFirst = async () => ({
    id: "lead-1",
    userId: "prof-1",
    sessionPriceCents: 20000,
    commissionCents: 4000,
    stripePaymentIntentId: "pi_med_test_1",
    stripeTransferReversalId: null,
    reversedAmountCents: 0,
    disputeStatus: null,
  });
  leadModel.update = async (args: { data: Record<string, unknown> }) => {
    updatedData = args.data;
    return args.data;
  };

  const fakeStripe = {
    charges: {
      retrieve: async () => ({ id: "ch_med_test_1", transfer: "tr_test_1" }),
    },
    transfers: {
      createReversal: async () => {
        reversalCalled = true;
        return { id: "trr_unexpected" };
      },
    },
  } as unknown as Stripe;

  try {
    await processStripeWebhookEvent(fakeStripe, makeDisputeEvent("charge.dispute.created"));
    assert.equal(reversalCalled, false);
    const data = updatedData as Record<string, unknown> | null;
    assert.ok(data);
    assert.equal(data.status, "DISPUTED");
    assert.equal(data.disputeStatus, "OPEN");
    assert.equal(data.disputeId, "dp_med_test_1");
  } finally {
    pixModel.findUnique = origPixFind;
    leadModel.findFirst = origLeadFind;
    leadModel.update = origLeadUpdate;
  }
});

test("MED: charge.dispute.closed with status=won restores PAID without reversing transfer", async () => {
  const leadModel = prisma.acquisitionLead as unknown as Record<string, unknown>;
  const origLeadFind = leadModel.findFirst;
  const origLeadUpdate = leadModel.update;

  let updatedData: Record<string, unknown> | null = null;
  let reversalCalled = false;

  leadModel.findFirst = async () => ({
    id: "lead-2",
    userId: "prof-1",
    sessionPriceCents: 20000,
    commissionCents: 4000,
    stripePaymentIntentId: "pi_med_test_1",
    stripeTransferReversalId: null,
    reversedAmountCents: 0,
    disputeStatus: "OPEN",
  });
  leadModel.update = async (args: { data: Record<string, unknown> }) => {
    updatedData = args.data;
    return args.data;
  };

  const fakeStripe = {
    transfers: {
      createReversal: async () => {
        reversalCalled = true;
        return { id: "trr_unexpected" };
      },
    },
  } as unknown as Stripe;

  try {
    await processStripeWebhookEvent(
      fakeStripe,
      makeDisputeEvent("charge.dispute.closed", { status: "won" }),
    );
    assert.equal(reversalCalled, false);
    const data = updatedData as Record<string, unknown> | null;
    assert.ok(data);
    assert.equal(data.status, "PAID");
    assert.equal(data.disputeStatus, "WON");
  } finally {
    leadModel.findFirst = origLeadFind;
    leadModel.update = origLeadUpdate;
  }
});

test("MED: charge.dispute.closed lost (full) reverses only psychologist share and never reverses twice", async () => {
  const leadModel = prisma.acquisitionLead as unknown as Record<string, unknown>;
  const origLeadFind = leadModel.findFirst;
  const origLeadUpdate = leadModel.update;

  let reversalCalls = 0;
  let capturedTransferId = "";
  let capturedAmount = 0;
  let capturedIdempotencyKey = "";
  let leadState = {
    id: "lead-3",
    userId: "prof-1",
    sessionPriceCents: 20000,
    commissionCents: 4000,
    stripePaymentIntentId: "pi_med_test_1",
    stripeTransferReversalId: null as string | null,
    reversedAmountCents: 0,
    disputeStatus: "OPEN" as string | null,
  };

  leadModel.findFirst = async () => leadState;
  leadModel.update = async (args: { data: Record<string, unknown> }) => {
    leadState = { ...leadState, ...(args.data as Partial<typeof leadState>) };
    return leadState;
  };

  const fakeStripe = {
    charges: {
      retrieve: async () => ({ id: "ch_med_test_1", transfer: "tr_med_1" }),
    },
    transfers: {
      createReversal: async (
        transferId: string,
        params: { amount: number },
        opts: { idempotencyKey?: string },
      ) => {
        reversalCalls += 1;
        capturedTransferId = transferId;
        capturedAmount = params.amount;
        capturedIdempotencyKey = opts.idempotencyKey ?? "";
        return { id: "trr_med_1" };
      },
    },
  } as unknown as Stripe;

  try {
    const evt = makeDisputeEvent("charge.dispute.closed", { status: "lost", amount: 20000 });
    await processStripeWebhookEvent(fakeStripe, evt);
    // Second delivery must be a no-op
    await processStripeWebhookEvent(fakeStripe, evt);

    assert.equal(reversalCalls, 1);
    assert.equal(capturedTransferId, "tr_med_1");
    assert.equal(capturedAmount, 16000);
    assert.equal(capturedIdempotencyKey, "psiquia-med-reversal-dp_med_test_1");
    assert.equal(leadState.stripeTransferReversalId, "trr_med_1");
    assert.equal(leadState.reversedAmountCents, 16000);
    assert.equal(leadState.disputeStatus, "LOST");
  } finally {
    leadModel.findFirst = origLeadFind;
    leadModel.update = origLeadUpdate;
  }
});

test("MED: charge.dispute.closed lost (partial) reverses proportional psychologist share", async () => {
  const leadModel = prisma.acquisitionLead as unknown as Record<string, unknown>;
  const origLeadFind = leadModel.findFirst;
  const origLeadUpdate = leadModel.update;

  let capturedAmount = 0;

  leadModel.findFirst = async () => ({
    id: "lead-4",
    userId: "prof-1",
    sessionPriceCents: 20000,
    commissionCents: 4000,
    stripePaymentIntentId: "pi_med_test_1",
    stripeTransferReversalId: null,
    reversedAmountCents: 0,
    disputeStatus: "OPEN",
  });
  leadModel.update = async (args: { data: Record<string, unknown> }) => args.data;

  const fakeStripe = {
    charges: {
      retrieve: async () => ({ id: "ch_med_test_1", transfer: "tr_med_2" }),
    },
    transfers: {
      createReversal: async (_id: string, params: { amount: number }) => {
        capturedAmount = params.amount;
        return { id: "trr_med_2" };
      },
    },
  } as unknown as Stripe;

  try {
    await processStripeWebhookEvent(
      fakeStripe,
      makeDisputeEvent("charge.dispute.closed", { status: "lost", amount: 10000 }),
    );
    // 50% of 16000 = 8000
    assert.equal(capturedAmount, 8000);
  } finally {
    leadModel.findFirst = origLeadFind;
    leadModel.update = origLeadUpdate;
  }
});

test("MED: failed transfer reversal records failure on AcquisitionLead and alerts admin", async () => {
  const leadModel = prisma.acquisitionLead as unknown as Record<string, unknown>;
  const origLeadFind = leadModel.findFirst;
  const origLeadUpdate = leadModel.update;
  const prevAdmins = process.env.ADMIN_EMAILS;
  const origFetch = globalThis.fetch;

  let updatedData: Record<string, unknown> | null = null;
  let adminEmailAttempted = false;

  process.env.ADMIN_EMAILS = "admin@psiquia.test";
  process.env.RESEND_API_KEY = "re_test_key";
  globalThis.fetch = (async () => {
    adminEmailAttempted = true;
    return new Response(JSON.stringify({ id: "msg_1" }), { status: 200 });
  }) as typeof fetch;

  leadModel.findFirst = async () => ({
    id: "lead-5",
    userId: "prof-1",
    sessionPriceCents: 20000,
    commissionCents: 4000,
    stripePaymentIntentId: "pi_med_test_1",
    stripeTransferReversalId: null,
    reversedAmountCents: 0,
    disputeStatus: "OPEN",
  });
  leadModel.update = async (args: { data: Record<string, unknown> }) => {
    updatedData = args.data;
    return args.data;
  };

  const fakeStripe = {
    charges: {
      retrieve: async () => ({ id: "ch_med_test_1", transfer: "tr_med_fail" }),
    },
    transfers: {
      createReversal: async () => {
        throw new Error("Insufficient funds in connected account");
      },
    },
  } as unknown as Stripe;

  try {
    await processStripeWebhookEvent(
      fakeStripe,
      makeDisputeEvent("charge.dispute.closed", { status: "lost", amount: 20000 }),
    );
    const data = updatedData as Record<string, unknown> | null;
    assert.ok(data);
    assert.equal(data.reversalFailed, true);
    assert.equal(data.status, "MED_REVERSAL_FAILED");
    assert.equal(adminEmailAttempted, true);
  } finally {
    leadModel.findFirst = origLeadFind;
    leadModel.update = origLeadUpdate;
    globalThis.fetch = origFetch;
    if (prevAdmins === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAdmins;
    delete process.env.RESEND_API_KEY;
  }
});
