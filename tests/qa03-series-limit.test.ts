import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { prisma } from "@/shared/database/prisma";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;

// Stub Next.js request-scoped modules and `@/auth` before loading server actions so
// actions execute end-to-end against mocked Prisma edges without a Next.js HTTP server.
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
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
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
  return origLoad.call(this, request, parent, isMain);
};

interface ScenarioOptions {
  userId: string;
  email: string;
  role: "PROFESSIONAL" | "ADMIN";
  subscription: { plan: string; status: string; currentPeriodEnd: Date } | null;
  existingAppointmentCount: number;
}

async function runWithMockedAppointmentsEnv<T>(
  opts: ScenarioOptions,
  fn: (spies: {
    lockCalls: number;
    countCalls: number;
    callOrder: string[];
    createdAppointments: Array<Record<string, unknown>>;
    createdSeries: Array<Record<string, unknown>>;
  }) => Promise<T>,
): Promise<T> {
  const spies = {
    lockCalls: 0,
    countCalls: 0,
    callOrder: [] as string[],
    createdAppointments: [] as Array<Record<string, unknown>>,
    createdSeries: [] as Array<Record<string, unknown>>,
  };

  const origUserFindUnique = prisma.user.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origBlockedFindMany = prisma.blockedSlot.findMany;
  const origPatientFindFirst = prisma.patient.findFirst;
  const origGoogleFindUnique = prisma.googleCalendarIntegration.findUnique;
  const origTransaction = prisma.$transaction;

  mockedSession = { user: { id: opts.userId, email: opts.email } };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: opts.userId,
    name: "Psicologa QA",
    email: opts.email,
    image: null,
    role: opts.role,
    scheduleConfig: {
      crpCode: "06/300003",
      professionalRegistry: "CRP 06/300003",
      crpVerificationStatus: "VERIFIED",
    },
  });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => opts.subscription;
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    workStartMinutes: 480,
    workEndMinutes: 1200,
    slotDurationMinutes: 60,
    workingDays: [1, 2, 3, 4, 5, 6, 0],
    whatsappVideoCallsEnabled: false,
    defaultWhatsappCallLink: null,
  });
  (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.patient as unknown as Record<string, unknown>).findFirst = async () => null;
  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findUnique = async () => null;

  const txMock = {
    $executeRaw: async (strings: TemplateStringsArray) => {
      const sql = strings.join("?");
      if (sql.includes("pg_advisory_xact_lock")) {
        spies.lockCalls += 1;
        spies.callOrder.push("lock");
      }
      return 1;
    },
    appointment: {
      count: async () => {
        spies.countCalls += 1;
        spies.callOrder.push("count");
        return opts.existingAppointmentCount;
      },
      findMany: async () => [],
      create: async (args: { data: Record<string, unknown> }) => {
        spies.createdAppointments.push(args.data);
        spies.callOrder.push("create");
        const now = new Date();
        return {
          id: `00000000-0000-4000-8000-${String(spies.createdAppointments.length).padStart(12, "0")}`,
          name: args.data.name,
          date: args.data.date,
          durationMinutes: args.data.durationMinutes ?? 60,
          isPaid: Boolean(args.data.isPaid),
          priceCents: args.data.priceCents ?? null,
          phone: args.data.phone ?? null,
          notes: args.data.notes ?? null,
          confirmationStatus: "PENDING",
          reminderSentAt: null,
          googleEventId: null,
          meetLink: null,
          whatsappCallLink: args.data.whatsappCallLink ?? null,
          patientId: args.data.patientId ?? null,
          seriesId: args.data.seriesId ?? null,
          created_at: now,
          updated_at: now,
        };
      },
    },
    patient: {
      findMany: async () => [],
      findFirst: async () => null,
      create: async () => ({ id: "00000000-0000-4000-8000-000000000399" }),
    },
    appointmentSeries: {
      create: async (args: { data: Record<string, unknown> }) => {
        spies.createdSeries.push(args.data);
        return { id: "00000000-0000-4000-8000-000000000398" };
      },
    },
  };

  (prisma as unknown as Record<string, unknown>).$transaction = async (
    callback: (tx: typeof txMock) => Promise<unknown>,
  ) => callback(txMock);

  try {
    return await fn(spies);
  } finally {
    mockedSession = null;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = origBlockedFindMany;
    (prisma.patient as unknown as Record<string, unknown>).findFirst = origPatientFindFirst;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findUnique = origGoogleFindUnique;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
}

const VALID_SINGLE_INPUT = {
  name: "Maria Clara",
  dateFormatted: "21/12/26",
  hour: 10,
  minute: 0,
  durationMinutes: 60,
  isPaid: false,
  priceCents: 20000,
  phone: "(11) 99999-8888",
  notes: null,
  patientId: null,
};

const VALID_SERIES_INPUT = {
  ...VALID_SINGLE_INPUT,
  recurrence: {
    frequency: "WEEKLY" as const,
    occurrences: 4,
  },
};

test("QA-03: Pro, Ultra, and Admin with 25+ appointments (or crossing 25) can create a 4-session recurring series", async () => {
  const { createAppointmentSeriesAction } = await import("../src/actions/appointments");
  const futureEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const paidCases: Array<{ label: string; opts: ScenarioOptions }> = [
    {
      label: "PRO com 25 agendamentos",
      opts: {
        userId: "00000000-0000-4000-8000-000000000301",
        email: "psico.pro@psiquia.test",
        role: "PROFESSIONAL",
        subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd },
        existingAppointmentCount: 25,
      },
    },
    {
      label: "PRO com 23 agendamentos (série de 4 cruza o limite 25 -> 27)",
      opts: {
        userId: "00000000-0000-4000-8000-000000000302",
        email: "psico.pro.cross@psiquia.test",
        role: "PROFESSIONAL",
        subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd },
        existingAppointmentCount: 23,
      },
    },
    {
      label: "PRO TRIALING com 25 agendamentos",
      opts: {
        userId: "00000000-0000-4000-8000-000000000305",
        email: "psico.trial@psiquia.test",
        role: "PROFESSIONAL",
        subscription: { plan: "PRO", status: "TRIALING", currentPeriodEnd: futureEnd },
        existingAppointmentCount: 25,
      },
    },
    {
      label: "ULTRA com 30 agendamentos",
      opts: {
        userId: "00000000-0000-4000-8000-000000000303",
        email: "psico.ultra@psiquia.test",
        role: "PROFESSIONAL",
        subscription: { plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: futureEnd },
        existingAppointmentCount: 30,
      },
    },
    {
      label: "ADMIN sem assinatura e com 50 agendamentos",
      opts: {
        userId: "00000000-0000-4000-8000-000000000304",
        email: "admin.qa@psiquia.test",
        role: "ADMIN",
        subscription: null,
        existingAppointmentCount: 50,
      },
    },
  ];

  for (const tc of paidCases) {
    await runWithMockedAppointmentsEnv(tc.opts, async (spies) => {
      const res = await createAppointmentSeriesAction(VALID_SERIES_INPUT);
      assert.equal(res.success, true, `${tc.label} não pode ser barrado pelo limite do Free: ${res.message}`);
      assert.equal(res.data?.length, 4, `${tc.label} deve criar 4 ocorrências`);
      assert.equal(spies.createdAppointments.length, 4);
      assert.equal(spies.lockCalls, 1, "advisory lock da agenda deve continuar ativo na série");
      assert.equal(spies.countCalls, 0, `${tc.label} não deve consultar limite do plano gratuito`);
    });
  }
});

test("QA-03: Free plan exact boundaries (24 allowed, 25 and 26 blocked) execute under pg_advisory_xact_lock", async () => {
  const { createAppointmentAction } = await import("../src/actions/appointments");

  // 24 -> 25th appointment allowed, lock acquired BEFORE count
  await runWithMockedAppointmentsEnv(
    {
      userId: "00000000-0000-4000-8000-000000000310",
      email: "psico.free@psiquia.test",
      role: "PROFESSIONAL",
      subscription: null,
      existingAppointmentCount: 24,
    },
    async (spies) => {
      const res = await createAppointmentAction(VALID_SINGLE_INPUT);
      assert.equal(res.success, true, `Free com 24 agendamentos deve permitir o 25º: ${res.message}`);
      assert.equal(spies.createdAppointments.length, 1);
      assert.equal(spies.lockCalls, 1, "Free deve adquirir pg_advisory_xact_lock");
      assert.equal(spies.countCalls, 1, "Free deve checar contagem dentro da transação");
      assert.deepEqual(
        spies.callOrder.slice(0, 2),
        ["lock", "count"],
        "pg_advisory_xact_lock deve rodar ANTES da contagem de capacidade do Free",
      );
    },
  );

  // 25 and 26 -> blocked under lock, zero rows inserted
  for (const count of [25, 26]) {
    await runWithMockedAppointmentsEnv(
      {
        userId: "00000000-0000-4000-8000-000000000311",
        email: "psico.free@psiquia.test",
        role: "PROFESSIONAL",
        subscription: null,
        existingAppointmentCount: count,
      },
      async (spies) => {
        // Also inject isPro: true in client payload to ensure it is ignored.
        const res = await createAppointmentAction({
          ...VALID_SINGLE_INPUT,
          isPro: true,
        } as Parameters<typeof createAppointmentAction>[0]);
        assert.equal(res.success, false, `Free com ${count} agendamentos deve ser bloqueado`);
        assert.match(res.message, /limite de 25 agendamentos/i);
        assert.equal(spies.createdAppointments.length, 0);
        assert.equal(spies.lockCalls, 1, `Free com ${count} deve adquirir pg_advisory_xact_lock`);
        assert.equal(spies.countCalls, 1);
        assert.deepEqual(spies.callOrder, ["lock", "count"]);
      },
    );
  }
});

test("QA-03: Free and expired/canceled subscriptions remain blocked from recurring series and respect Free ceiling", async () => {
  const { createAppointmentSeriesAction, createAppointmentAction } = await import("../src/actions/appointments");
  const expiredEnd = new Date(Date.now() - 48 * 60 * 60 * 1000); // beyond 24h grace

  const nonProCases: Array<{
    label: string;
    subscription: ScenarioOptions["subscription"];
  }> = [
    { label: "Free sem assinatura", subscription: null },
    { label: "PRO cancelada", subscription: { plan: "PRO", status: "CANCELED", currentPeriodEnd: new Date(Date.now() + 86_400_000) } },
    { label: "ULTRA PAST_DUE", subscription: { plan: "ULTRA", status: "PAST_DUE", currentPeriodEnd: new Date(Date.now() + 86_400_000) } },
    { label: "PRO expirada além da janela de 24h", subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: expiredEnd } },
  ];

  for (const tc of nonProCases) {
    // Blocked from recurring series even with 0 existing appointments
    await runWithMockedAppointmentsEnv(
      {
        userId: "00000000-0000-4000-8000-000000000320",
        email: "psico.free@psiquia.test",
        role: "PROFESSIONAL",
        subscription: tc.subscription,
        existingAppointmentCount: 0,
      },
      async (spies) => {
        const res = await createAppointmentSeriesAction(VALID_SERIES_INPUT);
        assert.equal(res.success, false, `${tc.label} não pode criar série recorrente`);
        assert.match(res.message, /exclusivas do Psiquia Pro/i);
        assert.equal(spies.createdAppointments.length, 0);
      },
    );

    // Blocked at 25 appointments on single appointment creation
    await runWithMockedAppointmentsEnv(
      {
        userId: "00000000-0000-4000-8000-000000000321",
        email: "psico.free@psiquia.test",
        role: "PROFESSIONAL",
        subscription: tc.subscription,
        existingAppointmentCount: 25,
      },
      async (spies) => {
        const res = await createAppointmentAction(VALID_SINGLE_INPUT);
        assert.equal(res.success, false, `${tc.label} com 25 agendamentos deve ser bloqueado na criação avulsa`);
        assert.equal(spies.createdAppointments.length, 0);
        assert.deepEqual(spies.callOrder, ["lock", "count"]);
      },
    );
  }
});
