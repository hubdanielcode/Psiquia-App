import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { prisma } from "@/shared/database/prisma";
import { addDaysUTC3, formatDateDDMMYY } from "@/shared/datetime/date-utils";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;
let mockedHeaders = new Headers({ "x-forwarded-for": "127.0.0.104" });
let stripeCheckoutCalls: Array<Record<string, unknown>> = [];
let googlePushCalls = 0;

// Stub Next.js request-scoped modules, `@/auth`, Stripe Connect checkout, and Google Calendar sync
// before loading server actions so actions execute end-to-end against mocked DB/external edges.
const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;
(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(
  request: string,
  parent: unknown,
  isMain: boolean,
) {
  if (request === "next/headers") {
    return {
      headers: async () => mockedHeaders,
    };
  }
  if (request === "next/cache") {
    return {
      revalidatePath: () => {},
    };
  }
  if (request === "next/navigation") {
    return {
      redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      },
    };
  }
  if (request === "@/auth" || request.endsWith("/auth") || request.endsWith("\\auth")) {
    return {
      auth: async () => mockedSession,
      signIn: async () => "",
      signOut: async () => {},
      isGoogleAuthConfigured: () => false,
    };
  }
  if (
    request === "@/modules/billing/infrastructure/stripe-connect.server" ||
    request.endsWith("/stripe-connect.server") ||
    request.endsWith("\\stripe-connect.server")
  ) {
    return {
      createMarketplaceBookingCheckoutSession: async (params: Record<string, unknown>) => {
        stripeCheckoutCalls.push(params);
        return {
          sessionId: `cs_test_qa04_${stripeCheckoutCalls.length}`,
          url: `https://checkout.stripe.test/pay/cs_test_qa04_${stripeCheckoutCalls.length}`,
          applicationFeeCents: 3000,
          expiresAt: new Date(Date.now() + 30 * 60_000),
        };
      },
    };
  }
  if (
    request === "@/modules/integrations/application/google-calendar-sync.application" ||
    request.endsWith("/google-calendar-sync") ||
    request.endsWith("\\google-calendar-sync")
  ) {
    return {
      pushAppointmentToGoogleCalendar: async () => {
        googlePushCalls += 1;
      },
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

// Valid synthetic CPFs (pass Modulo-11; not real people).
const SYNTHETIC_CPF_1 = "52998224725";
const SYNTHETIC_CPF_1_FORMATTED = "529.982.247-25";
const SYNTHETIC_CPF_2 = "11144477735";

const LISTED_AT = new Date("2026-06-01T12:00:00.000Z");
const BEFORE_LISTED = new Date("2026-05-15T12:00:00.000Z");
const AFTER_LISTED = new Date("2026-06-10T12:00:00.000Z");
const PAST_SESSION_DATE = new Date("2026-05-01T14:00:00.000Z");

let ipCounter = 110;
function nextIpHeaders(): Headers {
  ipCounter += 1;
  return new Headers({ "x-forwarded-for": `127.0.1.${ipCounter % 250}` });
}

function getFutureDateDDMMYY(daysAhead = 3): string {
  return formatDateDDMMYY(addDaysUTC3(new Date(), daysAhead));
}

// ---------------------------------------------------------------------------
// 1. Server-side validation of directoryListed + commissionOptIn + Stripe Connect
// ---------------------------------------------------------------------------

test("QA-04: updateDirectoryProfileAction rejects directoryListed=true when commissionOptIn=false", async () => {
  const { updateDirectoryProfileAction } = await import("../src/actions/directory");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;

  let upsertCalled = false;
  mockedSession = { user: { id: "qa04-prof-1", email: "psi.qa04@psiquia.test" } };
  process.env.STRIPE_SECRET_KEY = "synthetic-stripe-key-for-qa04-test";

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "qa04-prof-1",
    name: "Dra. Maria Silva",
    email: "psi.qa04@psiquia.test",
    image: null,
    role: "PROFESSIONAL",
    scheduleConfig: {
      crpCode: "06/123456",
      professionalRegistry: "CRP 06/123456",
      crpVerificationStatus: "VERIFIED",
    },
  });

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    bookingSlug: "dra-maria-silva",
    bookingEnabled: true,
    directoryListedAt: null,
    crpCode: "06/123456",
    crpDocumentData: "data:application/pdf;base64,JVBERi0xLjQ=",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_test_ready_123",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
  });

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = async () => {
    upsertCalled = true;
    return { bookingSlug: "dra-maria-silva" };
  };

  try {
    const res = await updateDirectoryProfileAction({
      directoryListed: true,
      commissionOptIn: false,
      acceptingNewPatients: true,
      specialties: ["Ansiedade"],
      approach: "TCC",
      modality: "ONLINE",
      city: "São Paulo",
      state: "SP",
    });

    assert.equal(res.success, false);
    assert.equal(upsertCalled, false);
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    if (prevStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevStripeKey;
  }
});

test("QA-04: updateDirectoryProfileAction rejects directoryListed=true when Stripe Connect is inactive (including ADMIN and without STRIPE_SECRET_KEY)", async () => {
  const { updateDirectoryProfileAction } = await import("../src/actions/directory");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;

  delete process.env.STRIPE_SECRET_KEY;

  try {
    for (const role of ["PROFESSIONAL", "ADMIN"] as const) {
      let upsertCalled = false;
      mockedSession = { user: { id: `qa04-${role}`, email: `${role.toLowerCase()}@psiquia.test` } };

      (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
        id: `qa04-${role}`,
        name: "Dr. Joao Souza",
        email: `${role.toLowerCase()}@psiquia.test`,
        image: null,
        role,
        scheduleConfig: {
          crpCode: "06/654321",
          professionalRegistry: "CRP 06/654321",
          crpVerificationStatus: "VERIFIED",
        },
      });

      (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
        bookingSlug: "dr-joao-souza",
        bookingEnabled: true,
        directoryListedAt: null,
        crpCode: "06/654321",
        crpDocumentData: "data:application/pdf;base64,JVBERi0xLjQ=",
        crpVerificationStatus: "VERIFIED",
        stripeConnectAccountId: null,
        stripeConnectChargesEnabled: false,
        stripeConnectPayoutsEnabled: false,
      });

      (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = async () => {
        upsertCalled = true;
        return { bookingSlug: "dr-joao-souza" };
      };

      const res = await updateDirectoryProfileAction({
        directoryListed: true,
        commissionOptIn: true,
        commissionTermsAccepted: true,
        acceptingNewPatients: true,
        specialties: ["Depressão"],
        approach: "Psicanálise",
        modality: "ONLINE",
        city: "Rio de Janeiro",
        state: "RJ",
      });

      assert.equal(res.success, false, `Role ${role} must be rejected without active Stripe Connect`);
      assert.equal(upsertCalled, false);
    }
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    if (prevStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevStripeKey;
  }
});

test("QA-04: listing, delisting, and relisting preserves immutable directoryListedAt", async () => {
  const { updateDirectoryProfileAction } = await import("../src/actions/directory");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;

  mockedSession = { user: { id: "qa04-relist", email: "relist@psiquia.test" } };

  const store: { listedAt: Date | null; listed: boolean } = {
    listedAt: null,
    listed: false,
  };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "qa04-relist",
    name: "Dra. Relist",
    email: "relist@psiquia.test",
    image: null,
    role: "PROFESSIONAL",
    scheduleConfig: {
      crpCode: "06/300088",
      professionalRegistry: "CRP 06/300088",
      crpVerificationStatus: "VERIFIED",
    },
  });

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    bookingSlug: "dra-relist",
    bookingEnabled: true,
    directoryListedAt: store.listedAt,
    crpCode: "06/300088",
    crpDocumentData: "data:application/pdf;base64,JVBERi0xLjQ=",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_test_relist",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
  });

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = async (args: {
    update: Record<string, unknown>;
  }) => {
    store.listed = Boolean(args.update.directoryListed);
    if ("directoryListedAt" in args.update && args.update.directoryListedAt instanceof Date) {
      store.listedAt = args.update.directoryListedAt;
    }
    return { bookingSlug: "dra-relist" };
  };

  const basePayload = {
    commissionOptIn: true,
    commissionTermsAccepted: true,
    acceptingNewPatients: true,
    specialties: ["Ansiedade"],
    approach: "TCC",
    modality: "ONLINE" as const,
    city: "São Paulo",
    state: "SP",
  };

  try {
    // 1. First listing sets directoryListedAt
    const r1 = await updateDirectoryProfileAction({ ...basePayload, directoryListed: true });
    assert.equal(r1.success, true);
    assert.equal(store.listed, true);
    assert.ok(store.listedAt instanceof Date, "First listing must record directoryListedAt");
    const firstTimestamp = store.listedAt.getTime();

    // 2. Delisting keeps directoryListedAt intact
    const r2 = await updateDirectoryProfileAction({ ...basePayload, directoryListed: false });
    assert.equal(r2.success, true);
    assert.equal(store.listed, false);
    assert.equal(store.listedAt?.getTime(), firstTimestamp, "Delisting must NOT erase directoryListedAt");

    // 3. Relisting later must NOT overwrite directoryListedAt
    await new Promise((resolve) => setTimeout(resolve, 15));
    const r3 = await updateDirectoryProfileAction({ ...basePayload, directoryListed: true });
    assert.equal(r3.success, true);
    assert.equal(store.listed, true);
    assert.equal(store.listedAt?.getTime(), firstTimestamp, "Relisting must NOT overwrite directoryListedAt");
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
  }
});

test("QA-04: adminToggleDirectoryListingAction enforces commissionOptIn and active Stripe Connect (even for ADMIN) and preserves directoryListedAt", async () => {
  const { adminToggleDirectoryListingAction } = await import("../src/actions/admin");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origConfigUpdate = prisma.clinicScheduleConfig.update;

  const targetUserId = "11111111-1111-4111-8111-111111111111";
  mockedSession = { user: { id: "admin-1", email: "admin@psiquia.test" } };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "admin-1",
    email: "admin@psiquia.test",
    role: "ADMIN",
  });

  let updatePayload: Record<string, unknown> | null = null;
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = async (args: {
    data: Record<string, unknown>;
  }) => {
    updatePayload = args.data;
    return { id: "cfg-1" };
  };

  try {
    // Missing commissionOptIn -> rejected even if owner is ADMIN
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
      id: "cfg-1",
      bookingEnabled: true,
      bookingSlug: "admin-psi",
      directoryListedAt: null,
      commissionOptIn: false,
      stripeConnectAccountId: "acct_test_adm",
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      crpCode: "06/111111",
      professionalRegistry: "CRP 06/111111",
      crpVerificationStatus: "VERIFIED",
      user: { role: "ADMIN", email: "admin@psiquia.test", subscription: null },
    });
    const rNoOptIn = await adminToggleDirectoryListingAction({ userId: targetUserId, directoryListed: true });
    assert.equal(rNoOptIn.success, false);
    assert.equal(updatePayload, null);

    // Inactive Stripe Connect -> rejected even if owner is ADMIN
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
      id: "cfg-1",
      bookingEnabled: true,
      bookingSlug: "admin-psi",
      directoryListedAt: null,
      commissionOptIn: true,
      stripeConnectAccountId: "acct_test_adm",
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: false,
      crpCode: "06/111111",
      professionalRegistry: "CRP 06/111111",
      crpVerificationStatus: "VERIFIED",
      user: { role: "ADMIN", email: "admin@psiquia.test", subscription: null },
    });
    const rNoConnect = await adminToggleDirectoryListingAction({ userId: targetUserId, directoryListed: true });
    assert.equal(rNoConnect.success, false);
    assert.equal(updatePayload, null);

    // Valid relisting with existing directoryListedAt -> allowed and does NOT overwrite directoryListedAt
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
      id: "cfg-1",
      bookingEnabled: true,
      bookingSlug: "admin-psi",
      directoryListedAt: LISTED_AT,
      commissionOptIn: true,
      stripeConnectAccountId: "acct_test_adm",
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      crpCode: "06/111111",
      professionalRegistry: "CRP 06/111111",
      crpVerificationStatus: "VERIFIED",
      user: { role: "ADMIN", email: "admin@psiquia.test", subscription: null },
    });
    const rOk = await adminToggleDirectoryListingAction({ userId: targetUserId, directoryListed: true });
    assert.equal(rOk.success, true);
    assert.equal("directoryListedAt" in (updatePayload ?? {}), false, "Existing directoryListedAt must not be overwritten");
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = origConfigUpdate;
  }
});

test("QA-04: getPublicDirectoryProfessionals (/psicologos) excludes listed professionals without commissionOptIn=true and active Stripe Connect", async () => {
  const { getPublicDirectoryProfessionals } = await import("../src/actions/directory");

  const origFindMany = prisma.clinicScheduleConfig.findMany;
  const origReviewGroupBy = prisma.professionalReview.groupBy;

  let capturedWhere: Record<string, unknown> | undefined;
  const activeSub = {
    plan: "PRO",
    status: "ACTIVE",
    currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
  };

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findMany = async (args: {
    where?: Record<string, unknown>;
  }) => {
    capturedWhere = args.where;
    return [
      {
        userId: "u-no-optin",
        directoryListed: true,
        commissionOptIn: false,
        stripeConnectAccountId: "acct_test_1",
        stripeConnectChargesEnabled: true,
        stripeConnectPayoutsEnabled: true,
        bookingEnabled: true,
        bookingSlug: "psi-sem-optin",
        clinicName: "Psi Sem OptIn",
        professionalTitle: "Psicóloga",
        professionalRegistry: "CRP 06/111111",
        crpCode: "06/111111",
        crpVerificationStatus: "VERIFIED",
        bookingDescription: "Atendimento online",
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "São Paulo",
        state: "SP",
        slotDurationMinutes: 50,
        defaultBookingPriceCents: 15000,
        acceptingNewPatients: true,
        user: { name: "Psi Sem OptIn", email: "sem.optin@psiquia.test", role: "PROFESSIONAL", image: null, subscription: activeSub },
      },
      {
        userId: "u-no-connect",
        directoryListed: true,
        commissionOptIn: true,
        stripeConnectAccountId: "acct_test_2",
        stripeConnectChargesEnabled: true,
        stripeConnectPayoutsEnabled: false,
        bookingEnabled: true,
        bookingSlug: "psi-sem-connect",
        clinicName: "Psi Sem Connect",
        professionalTitle: "Psicólogo",
        professionalRegistry: "CRP 06/222222",
        crpCode: "06/222222",
        crpVerificationStatus: "VERIFIED",
        bookingDescription: "Atendimento online",
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "São Paulo",
        state: "SP",
        slotDurationMinutes: 50,
        defaultBookingPriceCents: 15000,
        acceptingNewPatients: true,
        user: { name: "Psi Sem Connect", email: "sem.connect@psiquia.test", role: "PROFESSIONAL", image: null, subscription: activeSub },
      },
      {
        userId: "u-admin-no-connect",
        directoryListed: true,
        commissionOptIn: true,
        stripeConnectAccountId: null,
        stripeConnectChargesEnabled: false,
        stripeConnectPayoutsEnabled: false,
        bookingEnabled: true,
        bookingSlug: "admin-sem-connect",
        clinicName: "Admin Sem Connect",
        professionalTitle: "Psicólogo",
        professionalRegistry: "CRP 06/444444",
        crpCode: "06/444444",
        crpVerificationStatus: "VERIFIED",
        bookingDescription: "Atendimento online",
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "São Paulo",
        state: "SP",
        slotDurationMinutes: 50,
        defaultBookingPriceCents: 15000,
        acceptingNewPatients: true,
        user: { name: "Admin Sem Connect", email: "admin@psiquia.test", role: "ADMIN", image: null, subscription: null },
      },
      {
        userId: "u-valid",
        directoryListed: true,
        commissionOptIn: true,
        stripeConnectAccountId: "acct_test_3",
        stripeConnectChargesEnabled: true,
        stripeConnectPayoutsEnabled: true,
        bookingEnabled: true,
        bookingSlug: "psi-valido",
        clinicName: "Psi Valido",
        professionalTitle: "Psicóloga",
        professionalRegistry: "CRP 06/333333",
        crpCode: "06/333333",
        crpVerificationStatus: "VERIFIED",
        bookingDescription: "Atendimento online",
        specialties: ["Ansiedade"],
        approach: "TCC",
        modality: "ONLINE",
        city: "São Paulo",
        state: "SP",
        slotDurationMinutes: 50,
        defaultBookingPriceCents: 15000,
        acceptingNewPatients: true,
        user: { name: "Psi Valido", email: "valido@psiquia.test", role: "PROFESSIONAL", image: null, subscription: activeSub },
      },
    ];
  };

  (prisma.professionalReview as unknown as Record<string, unknown>).groupBy = async () => [];

  try {
    mockedHeaders = nextIpHeaders();
    const cards = await getPublicDirectoryProfessionals({});
    const slugs = cards.map((c) => c.slug);

    assert.deepEqual(slugs, ["psi-valido"]);
    assert.equal(capturedWhere?.commissionOptIn, true);
    assert.deepEqual(capturedWhere?.stripeConnectAccountId, { not: null });
    assert.equal(capturedWhere?.stripeConnectChargesEnabled, true);
    assert.equal(capturedWhere?.stripeConnectPayoutsEnabled, true);
  } finally {
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findMany = origFindMany;
    (prisma.professionalReview as unknown as Record<string, unknown>).groupBy = origReviewGroupBy;
  }
});

// ---------------------------------------------------------------------------
// 2. Plan guard in booking.ts (must remain unchanged)
// ---------------------------------------------------------------------------

test("QA-04 (plan guard): createPublicBookingAction rejects Free-plan psychologist and never enters transaction", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origTransaction = prisma.$transaction;

  let transactionCalled = false;
  mockedSession = { user: { id: "qa04-patient-1", email: "paciente.qa04@psiquia.test" } };
  mockedHeaders = nextIpHeaders();

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "qa04-patient-1",
    name: "Carlos Pereira",
    email: "paciente.qa04@psiquia.test",
  });

  (prisma as unknown as Record<string, unknown>).$transaction = async () => {
    transactionCalled = true;
    throw new Error("Transaction should not be reached for Free psychologist");
  };

  try {
    for (const sub of [
      { plan: "FREE", status: "INACTIVE", currentPeriodEnd: null },
      null,
    ]) {
      (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
        userId: "qa04-free-prof",
        bookingSlug: "psi-plano-free",
        bookingEnabled: true,
        directoryListed: true,
        directoryListedAt: LISTED_AT,
        crpCode: "06/300777",
        professionalRegistry: "CRP 06/300777",
        crpVerificationStatus: "VERIFIED",
        commissionOptIn: true,
        stripeConnectAccountId: "acct_test_free",
        stripeConnectChargesEnabled: true,
        stripeConnectPayoutsEnabled: true,
        workStartMinutes: 480,
        workEndMinutes: 1200,
        slotDurationMinutes: 60,
        workingDays: [0, 1, 2, 3, 4, 5, 6],
        defaultBookingPriceCents: 15000,
        clinicName: "Consultório Free",
        whatsappVideoCallsEnabled: false,
        defaultWhatsappCallLink: null,
        user: {
          id: "qa04-free-prof",
          name: "Psicologo Free",
          email: "free.prof@psiquia.test",
          role: "PROFESSIONAL",
          subscription: sub,
          blockedSlots: [],
        },
      });

      const res = await createPublicBookingAction({
        slug: "psi-plano-free",
        phone: "(11) 99999-8888",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(),
        hour: 10,
        minute: 0,
        source: "MARKETPLACE",
      });

      assert.equal(res.success, false, "Free psychologist must NOT accept public/Vitrine bookings");
      assert.match(res.message, /não está disponível/i);
      assert.equal(transactionCalled, false);
    }
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
});

// ---------------------------------------------------------------------------
// 3. Server-side commission attribution & anti-circumvention in createPublicBookingAction
// ---------------------------------------------------------------------------

interface BookingTestState {
  patients: Array<{
    id: string;
    userId: string;
    name: string;
    email: string | null;
    cpf: string | null;
    phone: string | null;
    acquisitionSource: string;
    created_at: Date;
  }>;
  appointments: Array<{
    id: string;
    userId: string;
    patientId: string | null;
    bookedByUserId: string | null;
    name: string;
    date: Date;
    durationMinutes: number;
    confirmationStatus: string;
    isPaid: boolean;
    stripePaymentIntentId: string | null;
    paymentHoldExpiresAt: Date | null;
    acquisitionSource: string;
    created_at: Date;
  }>;
  leads: Array<Record<string, unknown>>;
  lockCalls: number;
}

async function runBookingScenario<T>(
  opts: {
    professionalUserId?: string;
    directoryListed?: boolean;
    directoryListedAt?: Date | null;
    commissionOptIn?: boolean;
    stripeConnectReady?: boolean;
    bookingUser?: { id: string; name: string; email: string };
    initialPatients?: BookingTestState["patients"];
    initialAppointments?: BookingTestState["appointments"];
  },
  fn: (state: BookingTestState) => Promise<T>,
): Promise<T> {
  const profId = opts.professionalUserId ?? "prof-listed-1";
  const bookingUser = opts.bookingUser ?? {
    id: "patient-user-1",
    name: "Ana Beatriz Costa",
    email: "ana.costa@psiquia.test",
  };

  const state: BookingTestState = {
    patients: [...(opts.initialPatients ?? [])],
    appointments: [...(opts.initialAppointments ?? [])],
    leads: [],
    lockCalls: 0,
  };

  stripeCheckoutCalls = [];
  googlePushCalls = 0;
  mockedSession = { user: { id: bookingUser.id, email: bookingUser.email } };
  mockedHeaders = nextIpHeaders();

  const prevStripeKey = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = "synthetic-stripe-key-for-qa04-test";

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origApptUpdate = prisma.appointment.update;
  const origTransaction = prisma.$transaction;

  // Mutex simulating PostgreSQL pg_advisory_xact_lock serialization per psychologist
  let lockChain = Promise.resolve();

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => bookingUser;

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    userId: profId,
    bookingSlug: "dra-vitrine-pro",
    bookingEnabled: true,
    directoryListed: opts.directoryListed ?? true,
    directoryListedAt: opts.directoryListedAt === undefined ? LISTED_AT : opts.directoryListedAt,
    commissionOptIn: opts.commissionOptIn ?? true,
    commissionTermsVersion: "2026-12-25-v2",
    stripeConnectAccountId: (opts.stripeConnectReady ?? true) ? "acct_test_vitrine" : null,
    stripeConnectChargesEnabled: opts.stripeConnectReady ?? true,
    stripeConnectPayoutsEnabled: opts.stripeConnectReady ?? true,
    crpCode: "06/300099",
    professionalRegistry: "CRP 06/300099",
    crpVerificationStatus: "VERIFIED",
    workStartMinutes: 480,
    workEndMinutes: 1200,
    slotDurationMinutes: 60,
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    defaultBookingPriceCents: 15000,
    clinicName: "Consultório Dra. Vitrine",
    whatsappVideoCallsEnabled: false,
    defaultWhatsappCallLink: null,
    user: {
      id: profId,
      name: "Dra. Vitrine",
      email: "vitrine.pro@psiquia.test",
      role: "PROFESSIONAL",
      subscription: {
        plan: "PRO",
        status: "ACTIVE",
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
      blockedSlots: [],
    },
  });

  (prisma.appointment as unknown as Record<string, unknown>).update = async (args: {
    where: { id: string };
    data: Record<string, unknown>;
  }) => {
    const found = state.appointments.find((a) => a.id === args.where.id);
    if (found && args.data.paymentHoldExpiresAt instanceof Date) {
      found.paymentHoldExpiresAt = args.data.paymentHoldExpiresAt;
    }
    return found ?? { id: args.where.id };
  };

  (prisma as unknown as Record<string, unknown>).$transaction = async (
    cb: (tx: unknown) => Promise<unknown>,
  ) => {
    const prev = lockChain;
    let release!: () => void;
    lockChain = new Promise<void>((r) => {
      release = r;
    });
    await prev;

    try {
      const txMock = {
        $executeRaw: async (strings: TemplateStringsArray) => {
          if (strings.join("?").includes("pg_advisory_xact_lock")) {
            state.lockCalls += 1;
          }
          return 1;
        },
        patient: {
          findMany: async (args: { where: { userId: string } }) =>
            state.patients.filter((p) => p.userId === args.where.userId),
          create: async (args: { data: Record<string, unknown> }) => {
            const created = {
              id: `pat-${state.patients.length + 1}`,
              userId: String(args.data.userId),
              name: String(args.data.name),
              email: (args.data.email as string | null) ?? null,
              cpf: (args.data.cpf as string | null) ?? null,
              phone: (args.data.phone as string | null) ?? null,
              acquisitionSource: String(args.data.acquisitionSource ?? "MANUAL"),
              created_at: new Date(),
            };
            state.patients.push(created);
            return created;
          },
        },
        appointment: {
          findMany: async (args: { where: { userId: string } }) =>
            state.appointments.filter((a) => a.userId === args.where.userId),
          create: async (args: { data: Record<string, unknown> }) => {
            const created = {
              id: `appt-${state.appointments.length + 1}`,
              userId: String(args.data.userId),
              patientId: (args.data.patientId as string | null) ?? null,
              bookedByUserId: (args.data.bookedByUserId as string | null) ?? null,
              name: String(args.data.name),
              date: args.data.date as Date,
              durationMinutes: Number(args.data.durationMinutes ?? 60),
              confirmationStatus: String(args.data.confirmationStatus ?? "PENDING"),
              isPaid: Boolean(args.data.isPaid ?? false),
              stripePaymentIntentId: (args.data.stripePaymentIntentId as string | null) ?? null,
              paymentHoldExpiresAt: (args.data.paymentHoldExpiresAt as Date | null) ?? null,
              acquisitionSource: String(args.data.acquisitionSource ?? "DIRECT_LINK"),
              created_at: new Date(),
            };
            state.appointments.push(created);
            return created;
          },
        },
        acquisitionLead: {
          create: async (args: { data: Record<string, unknown> }) => {
            const lead = { id: `lead-${state.leads.length + 1}`, ...args.data };
            state.leads.push(lead);
            return lead;
          },
        },
      };

      return await cb(txMock);
    } finally {
      release();
    }
  };

  try {
    return await fn(state);
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.appointment as unknown as Record<string, unknown>).update = origApptUpdate;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
    if (prevStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevStripeKey;
  }
}

test("QA-04: listed psychologist + new patient via direct link (no source) STILL requires commission & checkout", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario({}, async (state) => {
    const res = await createPublicBookingAction({
      slug: "dra-vitrine-pro",
      phone: "(11) 98888-7777",
      cpf: SYNTHETIC_CPF_1,
      dateFormatted: getFutureDateDDMMYY(3),
      hour: 10,
      minute: 0,
    });

    assert.equal(res.success, true);
    assert.equal(res.data?.requiresPayment, true);
    assert.ok(res.data?.checkoutUrl);
    assert.equal(state.leads.length, 1);
    assert.equal(state.leads[0]?.commissionCents, 3000);
    assert.equal(stripeCheckoutCalls.length, 1);
  });
});

test("QA-04: listed psychologist + new patient spoofing source='DIRECT_LINK', null, or '' STILL pays commission & checkout", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  for (const spoofedSource of ["DIRECT_LINK", null, ""] as const) {
    await runBookingScenario({}, async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 11,
        minute: 0,
        source: spoofedSource,
      });

      assert.equal(res.success, true, `Failed for source=${String(spoofedSource)}`);
      assert.equal(res.data?.requiresPayment, true, `Checkout must be required for source=${String(spoofedSource)}`);
      assert.equal(state.leads.length, 1);
      assert.equal(stripeCheckoutCalls.length, 1);
    });
  }
});

test("QA-04: listed psychologist + patient registered BEFORE directoryListedAt (even without any session) pays NO commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      initialPatients: [
        {
          id: "pat-old-1",
          userId: "prof-listed-1",
          name: "Ana Beatriz Costa",
          email: "ana.costa@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: BEFORE_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
        source: "MARKETPLACE",
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, undefined);
      assert.equal(state.leads.length, 0);
      assert.equal(stripeCheckoutCalls.length, 0);
    },
  );
});

test("QA-04: listed psychologist + patient with prior completed appointment created before directoryListedAt pays NO commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      initialPatients: [
        {
          id: "pat-old-2",
          userId: "prof-listed-1",
          name: "Ana Beatriz Costa",
          email: "antigo@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: AFTER_LISTED,
        },
      ],
      initialAppointments: [
        {
          id: "appt-old-1",
          userId: "prof-listed-1",
          patientId: "pat-old-2",
          bookedByUserId: null,
          name: "Ana Beatriz Costa",
          date: PAST_SESSION_DATE,
          durationMinutes: 60,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripePaymentIntentId: null,
          paymentHoldExpiresAt: null,
          acquisitionSource: "MANUAL",
          created_at: BEFORE_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, undefined);
      assert.equal(state.leads.length, 0);
      assert.equal(stripeCheckoutCalls.length, 0);
    },
  );
});

test("QA-04 (anti-circumvention): manual patient created AFTER directoryListedAt without session STILL pays commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      initialPatients: [
        {
          id: "pat-fraud-1",
          userId: "prof-listed-1",
          name: "Ana Beatriz Costa",
          email: "ana.costa@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: AFTER_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, true);
      assert.equal(state.leads.length, 1);
      assert.equal(stripeCheckoutCalls.length, 1);
    },
  );
});

test("QA-04 (anti-circumvention): manual patient + backdated CONFIRMED manual appointment created AFTER directoryListedAt STILL pays commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      initialPatients: [
        {
          id: "pat-fraud-2",
          userId: "prof-listed-1",
          name: "Ana Beatriz Costa",
          email: "ana.costa@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: AFTER_LISTED,
        },
      ],
      initialAppointments: [
        {
          id: "appt-fraud-backdated",
          userId: "prof-listed-1",
          patientId: "pat-fraud-2",
          bookedByUserId: null,
          name: "Ana Beatriz Costa",
          date: PAST_SESSION_DATE, // backdated session date
          durationMinutes: 60,
          confirmationStatus: "CONFIRMED",
          isPaid: false,
          stripePaymentIntentId: null,
          paymentHoldExpiresAt: null,
          acquisitionSource: "MANUAL",
          created_at: AFTER_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, true);
      assert.equal(state.leads.length, 1);
      assert.equal(stripeCheckoutCalls.length, 1);
    },
  );
});

test("QA-04 (anti-circumvention): manual appointment marked isPaid=true by hand (without Stripe) AFTER directoryListedAt STILL pays commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      initialPatients: [
        {
          id: "pat-fraud-3",
          userId: "prof-listed-1",
          name: "Ana Beatriz Costa",
          email: "ana.costa@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: AFTER_LISTED,
        },
      ],
      initialAppointments: [
        {
          id: "appt-fraud-manual-paid",
          userId: "prof-listed-1",
          patientId: "pat-fraud-3",
          bookedByUserId: null,
          name: "Ana Beatriz Costa",
          date: PAST_SESSION_DATE,
          durationMinutes: 60,
          confirmationStatus: "CONFIRMED",
          isPaid: true, // manually toggled by psychologist
          stripePaymentIntentId: null, // NO Stripe payment
          paymentHoldExpiresAt: null,
          acquisitionSource: "MANUAL",
          created_at: AFTER_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, true);
      assert.equal(state.leads.length, 1);
      assert.equal(stripeCheckoutCalls.length, 1);
    },
  );
});

test("QA-04: patient with history ONLY with ANOTHER psychologist STILL pays commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      professionalUserId: "prof-listed-1",
      initialPatients: [
        {
          id: "pat-other-prof",
          userId: "prof-OTHER-999",
          name: "Ana Beatriz Costa",
          email: "ana.costa@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: BEFORE_LISTED,
        },
      ],
      initialAppointments: [
        {
          id: "appt-other-prof",
          userId: "prof-OTHER-999",
          patientId: "pat-other-prof",
          bookedByUserId: "patient-user-1",
          name: "Ana Beatriz Costa",
          date: PAST_SESSION_DATE,
          durationMinutes: 60,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripePaymentIntentId: "pi_test_other_prof",
          paymentHoldExpiresAt: null,
          acquisitionSource: "MARKETPLACE",
          created_at: AFTER_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, true);
      assert.equal(state.leads.length, 1);
      assert.equal(stripeCheckoutCalls.length, 1);
    },
  );
});

test("QA-04: UNLISTED psychologist blocks MARKETPLACE booking and allows direct link with NO commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  for (const cfg of [
    { directoryListed: false, directoryListedAt: LISTED_AT },
    { directoryListed: true, directoryListedAt: null },
  ]) {
    await runBookingScenario(cfg, async (state) => {
      const blockedVitrine = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
        source: "MARKETPLACE",
      });
      assert.equal(blockedVitrine.success, false);

      const directRes = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
        source: "DIRECT_LINK",
      });

      assert.equal(directRes.success, true);
      assert.equal(directRes.data?.requiresPayment, undefined);
      assert.equal(state.leads.length, 0);
      assert.equal(stripeCheckoutCalls.length, 0);
    });
  }
});

test("QA-04: same CPF with different email and different punctuation is recognized as the same patient (no commission)", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      bookingUser: {
        id: "patient-user-new-email",
        name: "Ana Beatriz Costa",
        email: "novo.email@psiquia.test",
      },
      initialPatients: [
        {
          id: "pat-old-cpf",
          userId: "prof-listed-1",
          name: "Ana B. Costa",
          email: "antigo.email@psiquia.test",
          cpf: SYNTHETIC_CPF_1_FORMATTED, // formatted with dots and dash
          phone: "5511988887777",
          acquisitionSource: "MANUAL",
          created_at: BEFORE_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1, // digits only
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, undefined);
      assert.equal(state.leads.length, 0);
      assert.equal(stripeCheckoutCalls.length, 0);
    },
  );
});

test("QA-04: homonym with DIFFERENT CPF is NOT falsely exempted from commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      bookingUser: {
        id: "patient-homonym",
        name: "Maria Silva",
        email: "maria2@psiquia.test",
      },
      initialPatients: [
        {
          id: "pat-maria-1",
          userId: "prof-listed-1",
          name: "Maria Silva",
          email: "maria1@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988881111",
          acquisitionSource: "MANUAL",
          created_at: BEFORE_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-2222",
        cpf: SYNTHETIC_CPF_2, // different CPF
        dateFormatted: getFutureDateDDMMYY(3),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, true);
      assert.equal(state.leads.length, 1);
      assert.equal(stripeCheckoutCalls.length, 1);
    },
  );
});

test("QA-04: new patient who paid 1st session via Stripe books 2nd session right after -> NO new commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  await runBookingScenario(
    {
      initialPatients: [
        {
          id: "pat-stripe-1",
          userId: "prof-listed-1",
          name: "Ana Beatriz Costa",
          email: "ana.costa@psiquia.test",
          cpf: SYNTHETIC_CPF_1,
          phone: "5511988887777",
          acquisitionSource: "MARKETPLACE",
          created_at: AFTER_LISTED,
        },
      ],
      initialAppointments: [
        {
          id: "appt-stripe-1st",
          userId: "prof-listed-1",
          patientId: "pat-stripe-1",
          bookedByUserId: "patient-user-1",
          name: "Ana Beatriz Costa",
          date: addDaysUTC3(new Date(), 5), // future 1st session already paid via Stripe
          durationMinutes: 60,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripePaymentIntentId: "pi_test_first_session_paid",
          paymentHoldExpiresAt: null,
          acquisitionSource: "MARKETPLACE",
          created_at: AFTER_LISTED,
        },
      ],
    },
    async (state) => {
      const res = await createPublicBookingAction({
        slug: "dra-vitrine-pro",
        phone: "(11) 98888-7777",
        cpf: SYNTHETIC_CPF_1,
        dateFormatted: getFutureDateDDMMYY(12),
        hour: 10,
        minute: 0,
      });

      assert.equal(res.success, true);
      assert.equal(res.data?.requiresPayment, undefined);
      assert.equal(state.leads.length, 0);
      assert.equal(stripeCheckoutCalls.length, 0);
    },
  );
});

test("QA-04: CANCELLED and AWAITING_PAYMENT appointments never exempt commission", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  for (const status of ["CANCELLED", "AWAITING_PAYMENT"] as const) {
    await runBookingScenario(
      {
        initialPatients: [
          {
            id: "pat-nonqual",
            userId: "prof-listed-1",
            name: "Ana Beatriz Costa",
            email: "ana.costa@psiquia.test",
            cpf: SYNTHETIC_CPF_1,
            phone: "5511988887777",
            acquisitionSource: "MARKETPLACE",
            created_at: AFTER_LISTED,
          },
        ],
        initialAppointments: [
          {
            id: "appt-nonqual",
            userId: "prof-listed-1",
            patientId: "pat-nonqual",
            bookedByUserId: "patient-user-1",
            name: "Ana Beatriz Costa",
            date: PAST_SESSION_DATE,
            durationMinutes: 60,
            confirmationStatus: status,
            isPaid: true,
            stripePaymentIntentId: "pi_test_refunded_or_pending",
            paymentHoldExpiresAt: status === "AWAITING_PAYMENT" ? new Date(Date.now() - 60_000) : null, // expired hold
            acquisitionSource: "MARKETPLACE",
            created_at: AFTER_LISTED,
          },
        ],
      },
      async (state) => {
        const res = await createPublicBookingAction({
          slug: "dra-vitrine-pro",
          phone: "(11) 98888-7777",
          cpf: SYNTHETIC_CPF_1,
          dateFormatted: getFutureDateDDMMYY(3),
          hour: 10,
          minute: 0,
        });

        assert.equal(res.success, true);
        assert.equal(res.data?.requiresPayment, true, `Status ${status} must never exempt commission`);
        assert.equal(state.leads.length, 1);
      },
    );
  }
});

test("QA-04: two simultaneous booking requests from the same new patient produce only ONE commission (serialized by pg_advisory_xact_lock)", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  // Same slot AND different slots simultaneously
  for (const [hourA, hourB] of [
    [10, 10],
    [10, 11],
  ] as const) {
    await runBookingScenario({}, async (state) => {
      const [resA, resB] = await Promise.all([
        createPublicBookingAction({
          slug: "dra-vitrine-pro",
          phone: "(11) 98888-7777",
          cpf: SYNTHETIC_CPF_1,
          dateFormatted: getFutureDateDDMMYY(4),
          hour: hourA,
          minute: 0,
        }),
        createPublicBookingAction({
          slug: "dra-vitrine-pro",
          phone: "(11) 98888-7777",
          cpf: SYNTHETIC_CPF_1,
          dateFormatted: getFutureDateDDMMYY(4),
          hour: hourB,
          minute: 0,
        }),
      ]);

      const successes = [resA, resB].filter((r) => r.success);
      const failures = [resA, resB].filter((r) => !r.success);

      assert.equal(state.lockCalls, 2, "Both concurrent transactions must acquire pg_advisory_xact_lock");
      assert.equal(successes.length, 1, `Exactly one request must succeed for hours [${hourA}, ${hourB}]`);
      assert.equal(failures.length, 1, `Second simultaneous request must be rejected for hours [${hourA}, ${hourB}]`);
      assert.equal(state.leads.length, 1, "Only ONE AcquisitionLead / commission may be created");
      assert.equal(stripeCheckoutCalls.length, 1, "Only ONE Stripe Checkout session may be created");
    });
  }
});
