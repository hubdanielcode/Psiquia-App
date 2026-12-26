import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";

(globalThis as unknown as { React: typeof React }).React = React;

let mockedSession: { user?: { id?: string; email?: string; name?: string } } | null = null;
let mockedStripeAccount: {
  id: string;
  details_submitted: boolean;
  charges_enabled: boolean;
  payouts_enabled: boolean;
} = {
  id: "acct_qa12_test",
  details_submitted: true,
  charges_enabled: true,
  payouts_enabled: true,
};

const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;

(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === "next/headers") {
    return {
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.12" }),
      cookies: async () => ({ get: () => undefined }),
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
      useRouter: () => ({
        push: () => {},
        refresh: () => {},
        replace: () => {},
      }),
      usePathname: () => "/divulgacao",
    };
  }
  if (request === "server-only") {
    return {};
  }
  if (request === "react") {
    const actualReact = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualReact,
      cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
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
  if (request === "@/modules/billing/infrastructure/stripe" || request.endsWith("/lib/stripe") || request.endsWith("\\lib\\stripe")) {
    const actualStripe = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualStripe,
      getStripe: () => ({
        accounts: {
          retrieve: async () => mockedStripeAccount,
        },
      }),
    };
  }
  if (
    request === "@/modules/billing/infrastructure/stripe-connect.server" ||
    request.endsWith("/stripe-connect.server") ||
    request.endsWith("\\stripe-connect.server")
  ) {
    return {
      createConnectLoginLink: async () => "https://connect.stripe.test/login",
      createConnectOnboardingLink: async () => "https://connect.stripe.test/onboard",
      ensureExpressConnectAccount: async () => mockedStripeAccount.id,
      syncConnectAccountToDb: async () => {},
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import { prisma } from "@/shared/database/prisma";
import type { MarketingDashboardDTO } from "../src/actions/directory";

const FUTURE_PERIOD_END = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

function makeVerifiedProfessionalUser(overrides?: {
  id?: string;
  email?: string;
  role?: string;
}) {
  return {
    id: overrides?.id ?? "qa12-user-1",
    name: "Dra. Clara Teste",
    email: overrides?.email ?? "clara.qa12@psiquia.test",
    image: null,
    role: overrides?.role ?? "PROFESSIONAL",
    scheduleConfig: {
      crpCode: "06/400004",
      professionalRegistry: "CRP 06/400004",
      crpVerificationStatus: "VERIFIED",
    },
  };
}

function makeMarketingDashboardDTO(overrides?: Partial<MarketingDashboardDTO>): MarketingDashboardDTO {
  return {
    isPro: true,
    isUltra: true,
    appBaseUrl: "https://psiquia.test",
    bookingEnabled: true,
    bookingSlug: "dra-clara-qa",
    professionalRegistry: "CRP 06/400004",
    crpCode: "06/400004",
    hasCrpDocument: true,
    crpDocumentName: "crp.pdf",
    crpVerificationStatus: "VERIFIED",
    crpRejectionReason: null,
    crpSubmittedAtIso: "2026-06-01T12:00:00.000Z",
    defaultBookingPriceCents: 20000,
    directoryListed: true,
    commissionOptIn: true,
    stripeConnectAccountId: "acct_qa12_ultra",
    stripeConnectOnboardingComplete: true,
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
    stripeConnectReady: true,
    stripeConfigured: true,
    acceptingNewPatients: true,
    specialties: ["Ansiedade"],
    approach: "TCC",
    modality: "ONLINE",
    city: "São Paulo",
    state: "SP",
    profileViews: 12,
    commissionPercent: 15,
    summary: {
      totalLeads: 2,
      bookedCount: 0,
      completedCount: 2,
      totalRevenueCents: 40000,
      pendingCommissionCents: 7000,
      paidCommissionCents: 0,
    },
    leads: [
      {
        id: "lead-old-pro",
        patientName: "Paciente Antigo Pro",
        appointmentDateFormatted: "01/05/26",
        source: "MARKETPLACE",
        sessionPriceCents: 20000,
        commissionPercent: 20,
        commissionCents: 4000,
        status: "COMPLETED",
        createdAtIso: "2026-05-01T12:00:00.000Z",
      },
      {
        id: "lead-new-ultra",
        patientName: "Paciente Novo Ultra",
        appointmentDateFormatted: "15/06/26",
        source: "MARKETPLACE",
        sessionPriceCents: 20000,
        commissionPercent: 15,
        commissionCents: 3000,
        status: "COMPLETED",
        createdAtIso: "2026-06-15T12:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. syncStripeConnectStatusAction reports effective payout % (85% Ultra/Admin, 80% Pro)
// ---------------------------------------------------------------------------

test("QA-12: syncStripeConnectStatusAction returns 85% message for active Ultra subscriber", async () => {
  const { syncStripeConnectStatusAction } = await import("../src/actions/connect");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;

  mockedSession = { user: { id: "qa12-ultra-1", email: "ultra.qa12@psiquia.test" } };
  process.env.STRIPE_SECRET_KEY = "sk_test_qa12_synthetic";
  mockedStripeAccount = {
    id: "acct_qa12_ultra",
    details_submitted: true,
    charges_enabled: true,
    payouts_enabled: true,
  };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () =>
    makeVerifiedProfessionalUser({ id: "qa12-ultra-1", email: "ultra.qa12@psiquia.test" });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    stripeConnectAccountId: "acct_qa12_ultra",
  });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => ({
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: FUTURE_PERIOD_END,
  });

  try {
    const res = await syncStripeConnectStatusAction();
    assert.equal(res.success, true);
    assert.ok(
      res.message.includes("85%"),
      `Expected Ultra sync message to mention 85%, got: ${res.message}`,
    );
    assert.ok(
      !res.message.includes("80%"),
      `Expected Ultra sync message not to mention 80%, got: ${res.message}`,
    );
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    process.env.STRIPE_SECRET_KEY = prevStripeKey;
    mockedSession = null;
  }
});

test("QA-12: syncStripeConnectStatusAction returns 85% message for Admin without subscription", async () => {
  const { syncStripeConnectStatusAction } = await import("../src/actions/connect");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;

  mockedSession = { user: { id: "qa12-admin-1", email: "admin.qa12@psiquia.test" } };
  process.env.STRIPE_SECRET_KEY = "sk_test_qa12_synthetic";

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () =>
    makeVerifiedProfessionalUser({
      id: "qa12-admin-1",
      email: "admin.qa12@psiquia.test",
      role: "ADMIN",
    });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    stripeConnectAccountId: "acct_qa12_admin",
  });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => null;

  try {
    const res = await syncStripeConnectStatusAction();
    assert.equal(res.success, true);
    assert.ok(
      res.message.includes("85%"),
      `Expected Admin sync message to mention 85%, got: ${res.message}`,
    );
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    process.env.STRIPE_SECRET_KEY = prevStripeKey;
    mockedSession = null;
  }
});

test("QA-12: syncStripeConnectStatusAction returns 80% message for active Pro subscriber", async () => {
  const { syncStripeConnectStatusAction } = await import("../src/actions/connect");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;

  mockedSession = { user: { id: "qa12-pro-1", email: "pro.qa12@psiquia.test" } };
  process.env.STRIPE_SECRET_KEY = "sk_test_qa12_synthetic";

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () =>
    makeVerifiedProfessionalUser({ id: "qa12-pro-1", email: "pro.qa12@psiquia.test" });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    stripeConnectAccountId: "acct_qa12_pro",
  });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => ({
    plan: "PRO",
    status: "ACTIVE",
    currentPeriodEnd: FUTURE_PERIOD_END,
  });

  try {
    const res = await syncStripeConnectStatusAction();
    assert.equal(res.success, true);
    assert.ok(
      res.message.includes("80%"),
      `Expected Pro sync message to mention 80%, got: ${res.message}`,
    );
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    process.env.STRIPE_SECRET_KEY = prevStripeKey;
    mockedSession = null;
  }
});

// ---------------------------------------------------------------------------
// 2. updateDirectoryProfileAction records commissionAcceptedPercent & commissionAcceptedAt
//    without inventing values for legacy acceptances
// ---------------------------------------------------------------------------

test("QA-12: updateDirectoryProfileAction records 15% and timestamp on new Ultra opt-in", async () => {
  const { updateDirectoryProfileAction } = await import("../src/actions/directory");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const origSubFindUnique = prisma.subscription.findUnique;

  let capturedUpsertArgs: {
    create?: Record<string, unknown>;
    update?: Record<string, unknown>;
  } | null = null;

  mockedSession = { user: { id: "qa12-optin-ultra", email: "ultra.optin@psiquia.test" } };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () =>
    makeVerifiedProfessionalUser({ id: "qa12-optin-ultra", email: "ultra.optin@psiquia.test" });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => ({
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: FUTURE_PERIOD_END,
  });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    bookingSlug: "dra-ultra",
    bookingEnabled: true,
    directoryListedAt: null,
    commissionOptIn: false,
    commissionAcceptedPercent: null,
    commissionAcceptedAt: null,
    crpCode: "06/400004",
    crpDocumentData: "data:application/pdf;base64,JVBERi0=",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_qa12_ultra",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
    user: {
      subscription: {
        plan: "ULTRA",
        status: "ACTIVE",
        currentPeriodEnd: FUTURE_PERIOD_END,
      },
    },
  });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = async (args: {
    create?: Record<string, unknown>;
    update?: Record<string, unknown>;
  }) => {
    capturedUpsertArgs = args;
    return { bookingSlug: "dra-ultra" };
  };

  try {
    const res = await updateDirectoryProfileAction({
      directoryListed: true,
      commissionOptIn: true,
      commissionTermsAccepted: true,
      acceptingNewPatients: true,
      specialties: ["Ansiedade"],
      approach: "TCC",
      modality: "ONLINE",
      city: "São Paulo",
      state: "SP",
    });

    assert.equal(res.success, true, res.message);
    assert.ok(capturedUpsertArgs, "Expected upsert to be called");
    const updateData = (capturedUpsertArgs as { update?: Record<string, unknown> }).update;
    assert.equal(updateData?.commissionAcceptedPercent, 15);
    assert.ok(
      updateData?.commissionAcceptedAt instanceof Date,
      "Expected commissionAcceptedAt to be a Date",
    );
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    mockedSession = null;
  }
});

test("QA-12: updateDirectoryProfileAction does NOT invent acceptance percent/date for legacy opt-in", async () => {
  const { updateDirectoryProfileAction } = await import("../src/actions/directory");

  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const origSubFindUnique = prisma.subscription.findUnique;

  let capturedUpsertArgs: {
    create?: Record<string, unknown>;
    update?: Record<string, unknown>;
  } | null = null;

  mockedSession = { user: { id: "qa12-legacy-optin", email: "legacy.optin@psiquia.test" } };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () =>
    makeVerifiedProfessionalUser({ id: "qa12-legacy-optin", email: "legacy.optin@psiquia.test" });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => ({
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: FUTURE_PERIOD_END,
  });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    bookingSlug: "dra-legacy",
    bookingEnabled: true,
    directoryListedAt: new Date("2026-01-10T12:00:00.000Z"),
    commissionOptIn: true,
    commissionAcceptedPercent: null,
    commissionAcceptedAt: null,
    commissionTermsVersion: "2026-12-25-v2",
    crpCode: "06/400004",
    crpDocumentData: "data:application/pdf;base64,JVBERi0=",
    crpVerificationStatus: "VERIFIED",
    stripeConnectAccountId: "acct_qa12_legacy",
    stripeConnectChargesEnabled: true,
    stripeConnectPayoutsEnabled: true,
  });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = async (args: {
    create?: Record<string, unknown>;
    update?: Record<string, unknown>;
  }) => {
    capturedUpsertArgs = args;
    return { bookingSlug: "dra-legacy" };
  };

  try {
    const res = await updateDirectoryProfileAction({
      directoryListed: true,
      commissionOptIn: true,
      commissionTermsAccepted: true,
      acceptingNewPatients: true,
      specialties: ["Ansiedade", "Estresse"],
      approach: "TCC",
      modality: "ONLINE",
      city: "Curitiba",
      state: "PR",
    });

    assert.equal(res.success, true, res.message);
    assert.ok(capturedUpsertArgs, "Expected upsert to be called");
    const updateData = (capturedUpsertArgs as { update?: Record<string, unknown> }).update ?? {};
    assert.equal(
      "commissionAcceptedPercent" in updateData,
      false,
      "Must not invent commissionAcceptedPercent for a legacy opt-in",
    );
    assert.equal(
      "commissionAcceptedAt" in updateData,
      false,
      "Must not invent commissionAcceptedAt for a legacy opt-in",
    );
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    mockedSession = null;
  }
});

// ---------------------------------------------------------------------------
// 3. MarketingDashboardClient renders effective % (85%/15% for Ultra), per-lead %,
//    plan-change notice, and no "taxa zero" / "0% de taxa" / "Gratuito" on direct links
// ---------------------------------------------------------------------------

test("QA-12: MarketingDashboardClient renders 85%/15% for Ultra, per-lead %, and removes free direct-link claims", async () => {
  const { MarketingDashboardClient } = await import(
    "../src/components/marketing/marketing-dashboard-client"
  );

  const html = renderToStaticMarkup(
    React.createElement(MarketingDashboardClient, {
      initialData: makeMarketingDashboardDTO({ commissionPercent: 15, isUltra: true }),
    }),
  );

  assert.ok(
    html.includes("Recebimentos da Vitrine (85% direto na sua conta)"),
    "Expected Ultra Connect card title to show 85%",
  );
  assert.ok(
    html.includes("85% líquidos") && html.includes("15% do Psiquia"),
    "Expected Ultra Connect card description to show 85% and 15%",
  );
  assert.ok(
    html.includes("split 85% para você e 15% para o Psiquia"),
    "Expected Ultra verified Connect text to show 85%/15%",
  );
  assert.ok(
    html.includes("você recebe R$ 170 e a plataforma fica com R$ 30"),
    "Expected Vitrine terms to show 15% / R$ 170 payout for Ultra",
  );
  assert.ok(
    html.includes("Essa primeira consulta é paga somente por Pix"),
    "Expected Vitrine terms to state Pix-only first consultation",
  );
  assert.ok(
    !html.includes("taxa zero") && !html.includes("0% de taxa"),
    "Must not claim direct links have taxa zero / 0% de taxa",
  );
  assert.ok(
    !html.includes(">Gratuito<"),
    "Must not show Gratuito badge on direct/referral links",
  );
  // Table header must not hardcode current plan % over historical leads, and each row must show its own %
  assert.ok(
    !html.includes("Taxa (15%)</th>"),
    "Expected leads table header not to hardcode current plan % over historical leads",
  );
  assert.ok(
    html.includes("(20%)") && html.includes("(15%)"),
    "Expected each lead row to show the commission % charged at the time (20% and 15%)",
  );
});

test("QA-12: MarketingDashboardClient renders 80%/20% for Pro", async () => {
  const { MarketingDashboardClient } = await import(
    "../src/components/marketing/marketing-dashboard-client"
  );

  const html = renderToStaticMarkup(
    React.createElement(MarketingDashboardClient, {
      initialData: makeMarketingDashboardDTO({ commissionPercent: 20, isUltra: false }),
    }),
  );

  assert.ok(
    html.includes("Recebimentos da Vitrine (80% direto na sua conta)"),
    "Expected Pro Connect card title to show 80%",
  );
  assert.ok(
    html.includes("split 80% para você e 20% para o Psiquia"),
    "Expected Pro verified Connect text to show 80%/20%",
  );
  assert.ok(
    html.includes("você recebe R$ 160 e a plataforma fica com R$ 40"),
    "Expected Vitrine terms to show 20% / R$ 160 payout for Pro",
  );
});

// ---------------------------------------------------------------------------
// 4. Terms of Use, Admin Hub, and Profile Hub copy checks
// ---------------------------------------------------------------------------

test("QA-12: TermsOfUsePage includes the approved Vitrine commission clause", async () => {
  const { default: TermsOfUsePage } = await import("../src/app/(main)/termos/page");
  const { CookieConsentProvider } = await import(
    "../src/components/legal/cookie-consent-provider"
  );
  const html = renderToStaticMarkup(
    React.createElement(CookieConsentProvider, null, React.createElement(TermsOfUsePage)),
  );

  assert.ok(
    html.includes("Vitrine de Psicólogos e Comissão de Intermediação"),
    "Expected Terms of Use to include Vitrine commission heading",
  );
  assert.ok(
    html.includes("20% no plano Psiquia Pro (80% repassados ao profissional)") &&
      html.includes("15% no plano Psiquia Ultra (85% repassados ao profissional)"),
    "Expected Terms of Use to state 20% Pro and 15% Ultra commission rules",
  );
  assert.ok(
    html.includes("mesmo quando o agendamento for feito pelo link direto do profissional"),
    "Expected Terms of Use to state commission applies even via direct link when listed",
  );
  assert.ok(
    html.includes("não é devolvida em caso de cancelamento, remarcação ou qualquer outra ação promovida pelo profissional"),
    "Expected Terms of Use to state commission is non-refundable on professional action",
  );
});

test("QA-12: AdminHubClient uses 15%–20% labels and ProfileHubClient does not claim sem taxas", () => {
  const adminSource = [
    readFileSync(path.join(process.cwd(), "src/components/admin/admin-hub-client.tsx"), "utf8"),
    readFileSync(path.join(process.cwd(), "src/components/admin/admin-overview-tab.tsx"), "utf8"),
    readFileSync(path.join(process.cwd(), "src/components/admin/admin-ops-tab.tsx"), "utf8"),
  ].join("\n");
  assert.ok(
    adminSource.includes('label="Comissões Marketplace (15%–20%)"'),
    "Expected AdminHubClient KPI label to show 15%–20%",
  );
  assert.ok(
    adminSource.includes("Marketplace & Liquidação de Comissões (15%–20%)"),
    "Expected AdminHubClient card title to show 15%–20%",
  );
  assert.ok(
    !adminSource.includes("Comissões (20%)") && !adminSource.includes("Marketplace (20%)"),
    "Expected AdminHubClient not to hardcode (20%)",
  );

  const profileSource = readFileSync(
    path.join(process.cwd(), "src/components/profile/profile-hub-client.tsx"),
    "utf8",
  );
  assert.ok(
    !profileSource.includes("sem taxas"),
    "Expected ProfileHubClient not to claim 'sem taxas' on /divulgacao card",
  );
});
