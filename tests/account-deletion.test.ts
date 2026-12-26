import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import {
  cancelSubscriptionBeforeDeletion,
  executeAccountDeletion,
  getAccountDeletionEligibility,
  leaveVitrineForAccountDeletion,
} from "@/modules/authentication/application/account-deletion.application";
import { prisma } from "@/shared/database/prisma";

function mockPrismaForEligibility(overrides: {
  user?: Record<string, unknown> | null;
  pendingRefunds?: Array<Record<string, unknown>>;
  pixPayments?: Array<Record<string, unknown>>;
  futureAppointments?: Array<Record<string, unknown>>;
  acquisitionLeads?: Array<Record<string, unknown>>;
} = {}) {
  const userModel = prisma.user as unknown as Record<string, unknown>;
  const refundModel = prisma.planRefundRecord as unknown as Record<string, unknown>;
  const pixModel = prisma.pixPlanPayment as unknown as Record<string, unknown>;
  const apptModel = prisma.appointment as unknown as Record<string, unknown>;
  const leadModel = prisma.acquisitionLead as unknown as Record<string, unknown>;

  const originals = {
    userFindUnique: userModel.findUnique,
    refundFindMany: refundModel.findMany,
    pixFindMany: pixModel.findMany,
    apptFindMany: apptModel.findMany,
    leadFindMany: leadModel.findMany,
  };

  userModel.findUnique = async () =>
    overrides.user === undefined
      ? {
          id: "user-1",
          email: "psico@psiquia.test",
          role: "PROFESSIONAL",
          passwordHash: null,
          subscription: null,
          scheduleConfig: {
            directoryListed: true,
            bookingEnabled: true,
            commissionOptIn: true,
            stripeConnectAccountId: null,
            crpCode: "06/123456",
            professionalRegistry: "CRP 06/123456",
            crpVerificationStatus: "VERIFIED",
          },
        }
      : overrides.user;

  refundModel.findMany = async () => overrides.pendingRefunds ?? [];
  pixModel.findMany = async () => overrides.pixPayments ?? [];
  apptModel.findMany = async () => overrides.futureAppointments ?? [];
  leadModel.findMany = async () => overrides.acquisitionLeads ?? [];

  return () => {
    userModel.findUnique = originals.userFindUnique;
    refundModel.findMany = originals.refundFindMany;
    pixModel.findMany = originals.pixFindMany;
    apptModel.findMany = originals.apptFindMany;
    leadModel.findMany = originals.leadFindMany;
  };
}

test("account deletion blocks when psychologist has Vitrine Pix within 80 days and shows release date", async () => {
  const now = new Date("2026-12-25T15:00:00.000Z");
  const leadDate = new Date("2026-12-01T15:00:00.000Z");
  const restore = mockPrismaForEligibility({
    acquisitionLeads: [
      {
        id: "lead-recent",
        status: "PAID",
        reversalFailed: false,
        stripePaymentIntentId: "pi_vitrine_1",
        created_at: leadDate,
      },
    ],
  });

  try {
    const res = await getAccountDeletionEligibility("user-1", now);
    assert.equal(res.eligible, false);
    const medBlocker = res.blockers.find((b) => b.code === "MED_80_DAYS_HOLD");
    assert.ok(medBlocker, "must block with MED_80_DAYS_HOLD");
    assert.ok(medBlocker.releaseDateFormatted, "must include formatted release date");
    assert.equal(res.canLeaveVitrineNow, true);
  } finally {
    restore();
  }
});

test("account deletion blocks on pending refund, disputed pix, future paid appt, failed reversal, and past_due sub", async () => {
  const now = new Date("2026-12-25T15:00:00.000Z");
  const restore = mockPrismaForEligibility({
    user: {
      id: "user-1",
      email: "psico@psiquia.test",
      role: "PSYCHOLOGIST",
      passwordHash: null,
      subscription: {
        status: "PAST_DUE",
        stripeCustomerId: "admin_override_1",
        stripeSubscriptionId: null,
        billingSource: "STRIPE_SUBSCRIPTION",
        currentPeriodEnd: null,
        created_at: new Date("2026-10-01T00:00:00.000Z"),
      },
      scheduleConfig: null,
    },
    pendingRefunds: [{ id: "ref-1", status: "PENDING" }],
    pixPayments: [{ id: "pix-1", status: "DISPUTED", grantedFrom: new Date("2026-10-01T00:00:00.000Z") }],
    futureAppointments: [{ id: "appt-1", date: new Date("2026-12-30T15:00:00.000Z") }],
    acquisitionLeads: [
      {
        id: "lead-fail",
        status: "MED_REVERSAL_FAILED",
        reversalFailed: true,
        stripePaymentIntentId: "pi_old",
        created_at: new Date("2026-01-01T00:00:00.000Z"),
      },
    ],
  });

  try {
    const res = await getAccountDeletionEligibility("user-1", now);
    assert.equal(res.eligible, false);
    const codes = res.blockers.map((b) => b.code);
    assert.ok(codes.includes("PENDING_REFUND"));
    assert.ok(codes.includes("DISPUTED_PIX_PLAN"));
    assert.ok(codes.includes("FUTURE_PAID_APPOINTMENT"));
    assert.ok(codes.includes("VITRINE_DISPUTE_OR_REVERSAL"));
    assert.ok(codes.includes("SUBSCRIPTION_PAST_DUE"));
  } finally {
    restore();
  }
});

test("account deletion fails closed when Stripe Connect balance/payout check fails", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "sk_test_fake_key";
  const restore = mockPrismaForEligibility({
    user: {
      id: "user-1",
      email: "psico@psiquia.test",
      role: "PSYCHOLOGIST",
      passwordHash: null,
      subscription: null,
      scheduleConfig: {
        directoryListed: false,
        bookingEnabled: false,
        commissionOptIn: false,
        stripeConnectAccountId: "acct_fail_1",
        crpCode: "06/123456",
        professionalRegistry: "CRP 06/123456",
        crpVerificationStatus: "APPROVED",
      },
    },
  });

  try {
    const res = await getAccountDeletionEligibility("user-1", new Date("2026-12-25T15:00:00.000Z"), {
      stripeClient: {
        invoices: { list: async () => ({ data: [] }) },
        charges: { list: async () => ({ data: [] }) },
        balance: {
          retrieve: async () => {
            throw new Error("Stripe network error");
          },
        },
        payouts: { list: async () => ({ data: [] }) },
      } as never,
    });
    assert.equal(res.eligible, false);
    assert.ok(res.blockers.some((b) => b.code === "STRIPE_VERIFICATION_FAILED"));
  } finally {
    restore();
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
  }
});

test("7-day refund window without pending request does NOT block and sets refundWindowNotice", async () => {
  const now = new Date("2026-12-25T15:00:00.000Z");
  const restore = mockPrismaForEligibility({
    user: {
      id: "user-1",
      email: "psico@psiquia.test",
      role: "PSYCHOLOGIST",
      passwordHash: null,
      subscription: {
        status: "ACTIVE",
        stripeCustomerId: "admin_override_1",
        stripeSubscriptionId: null,
        billingSource: "PIX_PREPAID",
        currentPeriodEnd: new Date("2027-01-24T15:00:00.000Z"),
        created_at: new Date("2026-12-23T15:00:00.000Z"),
      },
      scheduleConfig: null,
    },
    pixPayments: [
      {
        id: "pix-recent",
        status: "PAID",
        grantedFrom: new Date("2026-12-23T15:00:00.000Z"),
      },
    ],
  });

  try {
    const res = await getAccountDeletionEligibility("user-1", now);
    assert.equal(res.eligible, true);
    assert.equal(res.refundWindowNotice, true);
  } finally {
    restore();
  }
});

test("executeAccountDeletion aborts if Stripe subscription cancel fails and alerts admin if DB fails after Stripe cancel", async () => {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevAdmins = process.env.ADMIN_EMAILS;
  const origFetch = globalThis.fetch;
  process.env.STRIPE_SECRET_KEY = "sk_test_fake_key";
  process.env.ADMIN_EMAILS = "admin@psiquia.test";
  process.env.RESEND_API_KEY = "re_test_key";

  const passwordHash = await bcrypt.hash("SenhaForte123!", 4);
  const restore = mockPrismaForEligibility({
    user: {
      id: "user-1",
      email: "psico@psiquia.test",
      role: "PSYCHOLOGIST",
      passwordHash,
      subscription: {
        status: "ACTIVE",
        stripeCustomerId: "cus_test_1",
        stripeSubscriptionId: "sub_test_1",
        billingSource: "STRIPE_SUBSCRIPTION",
        currentPeriodEnd: new Date("2027-01-20T00:00:00.000Z"),
        created_at: new Date("2026-10-01T00:00:00.000Z"),
      },
      scheduleConfig: {
        directoryListed: false,
        bookingEnabled: false,
        commissionOptIn: false,
        stripeConnectAccountId: null,
        crpCode: "06/123456",
        professionalRegistry: "CRP 06/123456",
        crpVerificationStatus: "APPROVED",
      },
    },
  });

  const origTx = prisma.$transaction;
  let adminNotified = false;
  globalThis.fetch = (async () => {
    adminNotified = true;
    return new Response(JSON.stringify({ id: "mail_1" }), { status: 200 });
  }) as typeof fetch;

  try {
    // 1. Requires clinical custody checkbox for psychologist
    const noCheckbox = await executeAccountDeletion("user-1", {
      password: "SenhaForte123!",
      acknowledgedClinicalCustody: false,
    });
    assert.equal(noCheckbox.ok, false);

    // 2. Stripe cancel failure must NOT touch DB transaction
    let txCalled = false;
    (prisma as unknown as { $transaction: unknown }).$transaction = async () => {
      txCalled = true;
    };
    const stripeFail = await executeAccountDeletion(
      "user-1",
      { password: "SenhaForte123!", acknowledgedClinicalCustody: true },
      {
        stripeClient: {
          invoices: { list: async () => ({ data: [] }) },
        charges: { list: async () => ({ data: [] }) },
          disputes: { list: async () => ({ data: [] }) },
          subscriptions: {
            cancel: async () => {
              throw new Error("Stripe timeout");
            },
          },
        } as never,
      },
    );
    assert.equal(stripeFail.ok, false);
    assert.equal(txCalled, false);

    // 3. Stripe cancel succeeds, DB fails -> alerts admin and flags stripeCanceledButDbFailed
    (prisma as unknown as { $transaction: unknown }).$transaction = async () => {
      throw new Error("DB deadlock");
    };
    const dbFail = await executeAccountDeletion(
      "user-1",
      { password: "SenhaForte123!", acknowledgedClinicalCustody: true },
      {
        stripeClient: {
          invoices: { list: async () => ({ data: [] }) },
        charges: { list: async () => ({ data: [] }) },
          disputes: { list: async () => ({ data: [] }) },
          subscriptions: {
            cancel: async () => ({ id: "sub_test_1", status: "canceled" }),
          },
        } as never,
      },
    );
    assert.equal(dbFail.ok, false);
    assert.equal(dbFail.stripeCanceledButDbFailed, true);
    assert.equal(adminNotified, true);
  } finally {
    (prisma as unknown as { $transaction: unknown }).$transaction = origTx;
    globalThis.fetch = origFetch;
    restore();
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;
    if (prevAdmins === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = prevAdmins;
    delete process.env.RESEND_API_KEY;
  }
});

test("patient account deletion succeeds without clinical custody checkbox and never deletes psychologist records", async () => {
  const restore = mockPrismaForEligibility({
    user: {
      id: "patient-user-1",
      email: "paciente@psiquia.test",
      role: "PATIENT",
      passwordHash: null,
      subscription: null,
      scheduleConfig: null,
    },
  });

  const origTx = prisma.$transaction;
  let deletedUserId = "";
  let deletedResetEmail = "";
  let deletedApptOrClinical = false;

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    fn: (tx: Record<string, unknown>) => Promise<unknown>,
  ) => {
    const tx = {
      passwordResetToken: {
        deleteMany: async (args: { where: { email: string } }) => {
          deletedResetEmail = args.where.email;
          return { count: 0 };
        },
      },
      emailVerificationToken: {
        deleteMany: async () => ({ count: 0 }),
      },
      appointment: {
        deleteMany: async () => {
          deletedApptOrClinical = true;
          return { count: 0 };
        },
      },
      clinicalNote: {
        deleteMany: async () => {
          deletedApptOrClinical = true;
          return { count: 0 };
        },
      },
      clinicalDocument: {
        deleteMany: async () => {
          deletedApptOrClinical = true;
          return { count: 0 };
        },
      },
      user: {
        delete: async (args: { where: { id: string } }) => {
          deletedUserId = args.where.id;
          return { id: args.where.id };
        },
      },
    };
    return fn(tx);
  };

  try {
    const res = await executeAccountDeletion("patient-user-1", {
      confirmationPhrase: "EXCLUIR MINHA CONTA",
      acknowledgedClinicalCustody: false,
    });
    assert.equal(res.ok, true);
    assert.equal(deletedUserId, "patient-user-1");
    assert.equal(deletedResetEmail, "paciente@psiquia.test");
    assert.equal(deletedApptOrClinical, false);
  } finally {
    (prisma as unknown as { $transaction: unknown }).$transaction = origTx;
    restore();
  }
});

test("leaveVitrineForAccountDeletion and cancelSubscriptionBeforeDeletion are exported", () => {
  assert.equal(typeof leaveVitrineForAccountDeletion, "function");
  assert.equal(typeof cancelSubscriptionBeforeDeletion, "function");
});
