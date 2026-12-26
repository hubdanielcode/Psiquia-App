import assert from "node:assert/strict";
import test from "node:test";
import { updateDirectoryProfileForUser } from "@/modules/directory/application/directory-profile.application";
import {
  hasAcceptedLatestVitrineTerms,
  VITRINE_COMMISSION_TERMS_VERSION,
} from "@/modules/directory/domain/vitrine-commission";
import { prisma } from "@/shared/database/prisma";

test("Vitrine terms: server rejects directoryListed=true when commissionTermsAccepted is false or missing on new version", async () => {
  const cfgModel = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;
  const origFind = cfgModel.findUnique;
  const origUpsert = cfgModel.upsert;

  let upsertCalled = false;
  cfgModel.findUnique = async () => ({
    bookingSlug: "dra-teste",
    bookingEnabled: true,
    directoryListedAt: new Date("2026-12-01T00:00:00.000Z"),
    commissionOptIn: true,
    commissionTermsVersion: null,
    crpCode: "06/123456",
    crpDocumentData: "data:image/png;base64,AAA",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_123",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
    user: { subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z") } },
  });
  cfgModel.upsert = async () => {
    upsertCalled = true;
    return {};
  };

  try {
    const resFalse = await updateDirectoryProfileForUser({
      userId: "prof-1",
      isAdmin: false,
      data: {
        directoryListed: true,
        commissionOptIn: true,
        commissionTermsAccepted: false,
        acceptingNewPatients: true,
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "",
        state: "",
      } as never,
    });
    assert.equal(resFalse.result.success, false);
    assert.equal(upsertCalled, false);
  } finally {
    cfgModel.findUnique = origFind;
    cfgModel.upsert = origUpsert;
  }
});

test("Vitrine terms: server records commissionAcceptedAt, commissionAcceptedPercent, and commissionTermsVersion", async () => {
  const cfgModel = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;
  const origFind = cfgModel.findUnique;
  const origUpsert = cfgModel.upsert;

  let capturedUpsert: Record<string, unknown> | null = null;
  cfgModel.findUnique = async () => ({
    bookingSlug: "dra-teste",
    bookingEnabled: true,
    directoryListedAt: null,
    commissionOptIn: false,
    commissionTermsVersion: null,
    crpCode: "06/123456",
    crpDocumentData: "data:image/png;base64,AAA",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_123",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
    user: { subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z") } },
  });
  cfgModel.upsert = async (args: { update: Record<string, unknown> }) => {
    capturedUpsert = args.update;
    return { bookingSlug: "dra-teste" };
  };

  try {
    const res = await updateDirectoryProfileForUser({
      userId: "prof-1",
      isAdmin: false,
      data: {
        directoryListed: true,
        commissionOptIn: true,
        commissionTermsAccepted: true,
        acceptingNewPatients: true,
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "",
        state: "",
      } as never,
    });
    assert.equal(res.result.success, true);
    assert.ok(capturedUpsert);
    const update = capturedUpsert as Record<string, unknown>;
    assert.equal(update.commissionAcceptedPercent, 20);
    assert.ok(update.commissionAcceptedAt instanceof Date);
    assert.equal(update.commissionTermsVersion, VITRINE_COMMISSION_TERMS_VERSION);
  } finally {
    cfgModel.findUnique = origFind;
    cfgModel.upsert = origUpsert;
  }
});

test("Vitrine terms: hasAcceptedLatestVitrineTerms requires exact current version", () => {
  assert.equal(hasAcceptedLatestVitrineTerms(null), false);
  assert.equal(hasAcceptedLatestVitrineTerms("old-version"), false);
  assert.equal(hasAcceptedLatestVitrineTerms(VITRINE_COMMISSION_TERMS_VERSION), true);
});
