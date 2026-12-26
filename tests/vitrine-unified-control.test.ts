import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { updateDirectoryProfileForUser } from "@/modules/directory/application/directory-profile.application";
import { searchPublicDirectoryProfessionals } from "@/modules/directory/application/directory-search.application";
import { createPublicBookingForUser } from "@/modules/booking/application/public-booking.application";
import { VITRINE_COMMISSION_TERMS_VERSION } from "@/modules/directory/domain/vitrine-commission";
import { prisma } from "@/shared/database/prisma";

test("Task 1: directoryProfileSchema/updateDirectoryProfileForUser forces commissionOptIn=false when directoryListed=false", async () => {
  const cfgModel = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;
  const origFind = cfgModel.findUnique;
  const origUpsert = cfgModel.upsert;

  let capturedUpdate: Record<string, unknown> | null = null;
  cfgModel.findUnique = async () => ({
    bookingSlug: "dra-teste",
    bookingEnabled: true,
    directoryListedAt: new Date("2026-12-01T00:00:00.000Z"),
    commissionOptIn: true,
    commissionTermsVersion: VITRINE_COMMISSION_TERMS_VERSION,
    crpCode: "06/123456",
    crpDocumentData: "data:image/png;base64,AAA",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_123",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
    user: { subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z") } },
  });
  cfgModel.upsert = async (args: { update: Record<string, unknown> }) => {
    capturedUpdate = args.update;
    return { bookingSlug: "dra-teste" };
  };

  try {
    const res = await updateDirectoryProfileForUser({
      userId: "prof-1",
      isAdmin: false,
      data: {
        directoryListed: false,
        commissionOptIn: true, // even if client tries to send true while delisting
        acceptingNewPatients: true,
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "",
        state: "",
      },
    });
    assert.equal(res.result.success, true);
    assert.ok(capturedUpdate);
    assert.equal((capturedUpdate as Record<string, unknown>).directoryListed, false);
    assert.equal((capturedUpdate as Record<string, unknown>).commissionOptIn, false);
  } finally {
    cfgModel.findUnique = origFind;
    cfgModel.upsert = origUpsert;
  }
});

test("Task 1: searchPublicDirectory filters by current commissionTermsVersion so legacy profiles without acceptance never appear", async () => {
  const cfgModel = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;
  const origFindMany = cfgModel.findMany;
  const origCount = cfgModel.count;

  let capturedWhere: Record<string, unknown> | null = null;
  cfgModel.findMany = async (args: { where: Record<string, unknown> }) => {
    capturedWhere = args.where;
    return [];
  };
  cfgModel.count = async () => 0;

  try {
    await searchPublicDirectoryProfessionals({});
    assert.ok(capturedWhere);
    assert.equal(
      (capturedWhere as Record<string, unknown>).commissionTermsVersion,
      VITRINE_COMMISSION_TERMS_VERSION,
      "searchPublicDirectory must require current commissionTermsVersion",
    );
  } finally {
    cfgModel.findMany = origFindMany;
    cfgModel.count = origCount;
  }
});

test("Task 1 & 2: DirectoryProfileFormCard has single Vitrine switch (no separate commissionOptIn switch) and highlights 'como funciona o procedimento'", async () => {
  const { DirectoryProfileFormCard } = await import(
    "@/components/marketing/directory-profile-form-card"
  );

  const html = renderToStaticMarkup(
    React.createElement(DirectoryProfileFormCard, {
      directoryListed: true,
      onDirectoryListedChange: () => undefined,
      vitrineTermsAccepted: false,
      onVitrineTermsAcceptedChange: () => undefined,
      acceptingNewPatients: true,
      onAcceptingNewPatientsChange: () => undefined,
      commissionOptIn: true,
      onCommissionOptInChange: () => undefined,
      canPublish: true,
      commissionPercent: 20,
      payoutPercent: 80,
      modality: "ONLINE",
      onModalityChange: () => undefined,
      approach: "TCC",
      onApproachChange: () => undefined,
      city: "São Paulo",
      onCityChange: () => undefined,
      state: "SP",
      onStateChange: () => undefined,
      specialties: ["Ansiedade"],
      onToggleSpecialty: () => undefined,
      saving: false,
      onSubmit: () => undefined,
    }),
  );

  assert.equal(
    html.includes('id="commissionOptIn"'),
    false,
    "Separate commissionOptIn switch must be removed",
  );
  assert.ok(
    html.includes('id="directoryListed"'),
    "Unified directoryListed switch must exist",
  );
  assert.ok(
    html.includes('id="acceptingNewPatients"'),
    "acceptingNewPatients switch must remain separate",
  );
  assert.ok(
    html.includes(">como funciona o procedimento<"),
    "Highlighted phrase 'como funciona o procedimento' must be rendered inside its own element",
  );
  assert.ok(
    html.includes("Ao aceitar, estou ciente de que:"),
    "Must show 'Ao aceitar, estou ciente de que:' before bullet list",
  );
  assert.ok(
    html.includes("Li e concordo com os termos de aceite da plataforma"),
    "Must show checkbox label 'Li e concordo com os termos de aceite da plataforma'",
  );
  assert.ok(
    html.includes("a plataforma fica com"),
    "Must use 'a plataforma fica com' instead of 'o Psiquia fica com'",
  );
});

test("Task 7: createPublicBookingForUser blocks Vitrine booking (source=MARKETPLACE) when unlisted or without current acceptance", async () => {
  const cfgModel = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;
  const origFind = cfgModel.findUnique;

  const future = new Date(Date.now() + 3 * 86400_000);
  future.setUTCHours(13, 0, 0, 0);

  cfgModel.findUnique = async () => ({
    userId: "prof-unlisted",
    bookingSlug: "dra-unlisted",
    bookingEnabled: true,
    directoryListed: false,
    directoryListedAt: null,
    commissionOptIn: false,
    commissionTermsVersion: null,
    crpCode: "06/123456",
    crpVerificationStatus: "VERIFIED",
    workStartMinutes: 480,
    workEndMinutes: 1200,
    slotDurationMinutes: 60,
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    user: {
      id: "prof-unlisted",
      name: "Dra. Teste",
      email: "dra@psiquia.test",
      role: "PROFESSIONAL",
      subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z") },
      blockedSlots: [],
    },
  });

  try {
    const res = await createPublicBookingForUser({
      bookingUserId: "pac-1",
      bookingUserEmail: "pac@psiquia.test",
      verifiedFullName: "Paciente Teste",
      data: {
        slug: "dra-unlisted",
        name: "Paciente Teste",
        phone: "11999999999",
        cpf: null,
        date: future,
        dateFormatted: "28/12/26",
        hour: 10,
        minute: 0,
        notes: null,
        source: "MARKETPLACE",
      } as never,
    });
    assert.equal(res.result.success, false, "Vitrine booking must be blocked for unlisted profile");
  } finally {
    cfgModel.findUnique = origFind;
  }
});
