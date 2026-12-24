import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { prisma } from "@/shared/database/prisma";
import { formatDateDDMMYY, getUTC3Parts } from "@/shared/datetime/date-utils";

const EXPECTED_BLOCK_MESSAGE =
  "Este agendamento está aguardando pagamento online. Aguarde a confirmação ou a expiração da reserva para alterá-lo.";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;

// Stub Next.js request-scoped modules and `@/auth` before loading server actions so
// real server actions execute against mocked Prisma edges without a Next.js HTTP server.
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

interface MockAppointmentRow {
  id: string;
  userId: string;
  name: string;
  date: Date;
  durationMinutes: number;
  isPaid: boolean;
  priceCents: number | null;
  phone: string | null;
  notes: string | null;
  confirmationStatus: string;
  paymentHoldExpiresAt: Date | null;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  googleEventId: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  patientId: string | null;
  seriesId: string | null;
  acquisitionSource: string;
  created_at: Date;
  updated_at: Date;
}

interface MockLeadRow {
  id: string;
  userId: string;
  appointmentId: string | null;
  status: string;
  sessionPriceCents: number;
  commissionPercent: number;
}

interface ScenarioConfig {
  sessionUserId: string;
  sessionEmail: string;
  appointments: MockAppointmentRow[];
  leads: MockLeadRow[];
}

function makeFutureWeekdayDate(hourUTC3 = 10): Date {
  // Pick a deterministic future instant at hourUTC3:00 in UTC-3 (UTC = hourUTC3 + 3)
  const d = new Date(Date.now() + 72 * 60 * 60 * 1000);
  d.setUTCHours(hourUTC3 + 3, 0, 0, 0);
  return d;
}

function makeAppointment(overrides: Partial<MockAppointmentRow> = {}): MockAppointmentRow {
  const now = new Date();
  return {
    id: "00000000-0000-4000-8000-000000000001",
    userId: "11111111-1111-4000-8000-111111111111",
    name: "Paciente Vitrine QA",
    date: makeFutureWeekdayDate(10),
    durationMinutes: 60,
    isPaid: false,
    priceCents: 20000,
    phone: "5511999990001",
    notes: "[Agendamento Vitrine]",
    confirmationStatus: "AWAITING_PAYMENT",
    paymentHoldExpiresAt: new Date(now.getTime() + 20 * 60 * 1000),
    stripeCheckoutSessionId: "cs_test_qa07c_001",
    stripePaymentIntentId: null,
    googleEventId: null,
    meetLink: null,
    whatsappCallLink: null,
    patientId: "22222222-2222-4000-8000-222222222222",
    seriesId: null,
    acquisitionSource: "MARKETPLACE",
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

async function runWithMockedEnv<T>(
  config: ScenarioConfig,
  fn: (state: {
    appointments: MockAppointmentRow[];
    leads: MockLeadRow[];
    deleteCalls: string[];
    updateCalls: Array<{ id: string; data: Record<string, unknown> }>;
    leadUpdateManyCalls: Array<Record<string, unknown>>;
  }) => Promise<T>,
): Promise<T> {
  const state = {
    appointments: config.appointments.map((a) => ({ ...a })),
    leads: config.leads.map((l) => ({ ...l })),
    deleteCalls: [] as string[],
    updateCalls: [] as Array<{ id: string; data: Record<string, unknown> }>,
    leadUpdateManyCalls: [] as Array<Record<string, unknown>>,
  };

  const origUserFindUnique = prisma.user.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origBlockedFindMany = prisma.blockedSlot.findMany;
  const origGoogleFindUnique = prisma.googleCalendarIntegration.findUnique;
  const origPatientFindFirst = prisma.patient.findFirst;
  const origApptFindFirst = prisma.appointment.findFirst;
  const origApptFindMany = prisma.appointment.findMany;
  const origApptUpdate = prisma.appointment.update;
  const origApptDelete = prisma.appointment.delete;
  const origApptDeleteMany = prisma.appointment.deleteMany;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  const origLeadUpdate = prisma.acquisitionLead.update;
  const origLeadUpdateMany = prisma.acquisitionLead.updateMany;
  const origTransaction = prisma.$transaction;

  mockedSession = {
    user: { id: config.sessionUserId, email: config.sessionEmail },
  };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async (args: {
    where?: { id?: string };
  }) => {
    if (args?.where?.id !== config.sessionUserId) return null;
    return {
      id: config.sessionUserId,
      name: "Psicologa QA",
      email: config.sessionEmail,
      image: null,
      role: "PROFESSIONAL",
      scheduleConfig: {
        crpCode: "06/300007",
        professionalRegistry: "CRP 06/300007",
        crpVerificationStatus: "VERIFIED",
      },
    };
  };

  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => null;
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    workStartMinutes: 480,
    workEndMinutes: 1200,
    slotDurationMinutes: 60,
    workingDays: [1, 2, 3, 4, 5, 6, 0],
    whatsappVideoCallsEnabled: false,
    defaultWhatsappCallLink: null,
  });

  (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findUnique = async () => null;
  (prisma.patient as unknown as Record<string, unknown>).findFirst = async (args: {
    where?: { id?: string; userId?: string };
  }) => {
    if (args?.where?.id) {
      return { id: args.where.id, userId: config.sessionUserId };
    }
    return null;
  };

  (prisma.appointment as unknown as Record<string, unknown>).findFirst = async (args: {
    where?: { id?: string; userId?: string };
  }) => {
    const id = args?.where?.id;
    const userId = args?.where?.userId;
    return state.appointments.find((a) => a.id === id && a.userId === userId) ?? null;
  };

  const findManyAppointments = async (args: {
    where?: {
      userId?: string;
      seriesId?: string;
      confirmationStatus?: string;
      isPaid?: boolean;
      id?: { not?: string };
      date?: { gte?: Date; lte?: Date };
      OR?: Array<{ paymentHoldExpiresAt?: null | { lte?: Date } }>;
    };
  }) => {
    const w = args?.where;
    return state.appointments.filter((a) => {
      if (w?.userId && a.userId !== w.userId) return false;
      if (w?.seriesId && a.seriesId !== w.seriesId) return false;
      if (w?.confirmationStatus && a.confirmationStatus !== w.confirmationStatus) return false;
      if (typeof w?.isPaid === "boolean" && a.isPaid !== w.isPaid) return false;
      if (w?.id?.not && a.id === w.id.not) return false;
      if (w?.date?.gte && a.date.getTime() < w.date.gte.getTime()) return false;
      if (w?.date?.lte && a.date.getTime() > w.date.lte.getTime()) return false;
      if (w?.OR) {
        const matchesOr = w.OR.some((clause) => {
          if (clause.paymentHoldExpiresAt === null) return a.paymentHoldExpiresAt === null;
          if (clause.paymentHoldExpiresAt?.lte) {
            return (
              a.paymentHoldExpiresAt !== null &&
              a.paymentHoldExpiresAt.getTime() <= clause.paymentHoldExpiresAt.lte.getTime()
            );
          }
          return false;
        });
        if (!matchesOr) return false;
      }
      return true;
    });
  };

  (prisma.appointment as unknown as Record<string, unknown>).findMany = findManyAppointments;

  const txMock = {
    $executeRaw: async () => 1,
    appointment: {
      findMany: findManyAppointments,
      update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        state.updateCalls.push({ id: args.where.id, data: args.data });
        const row = state.appointments.find((a) => a.id === args.where.id);
        if (!row) {
          throw new Error(`Appointment ${args.where.id} not found`);
        }
        Object.assign(row, args.data, { updated_at: new Date() });
        return { ...row };
      },
      delete: async (args: { where: { id: string } }) => {
        state.deleteCalls.push(args.where.id);
        const idx = state.appointments.findIndex((a) => a.id === args.where.id);
        const removed = idx >= 0 ? state.appointments.splice(idx, 1)[0] : null;
        // Simulate onDelete: SetNull on AcquisitionLead.appointmentId
        for (const lead of state.leads) {
          if (lead.appointmentId === args.where.id) {
            lead.appointmentId = null;
          }
        }
        return removed;
      },
      deleteMany: async (args: {
        where: { userId?: string; id?: { in?: string[] }; confirmationStatus?: string; isPaid?: boolean };
      }) => {
        const ids = new Set(args.where.id?.in ?? []);
        let count = 0;
        for (let i = state.appointments.length - 1; i >= 0; i -= 1) {
          const row = state.appointments[i];
          if (
            ids.has(row.id) &&
            (!args.where.userId || row.userId === args.where.userId) &&
            (!args.where.confirmationStatus || row.confirmationStatus === args.where.confirmationStatus) &&
            (typeof args.where.isPaid !== "boolean" || row.isPaid === args.where.isPaid)
          ) {
            state.deleteCalls.push(row.id);
            state.appointments.splice(i, 1);
            count += 1;
            for (const lead of state.leads) {
              if (lead.appointmentId === row.id) {
                lead.appointmentId = null;
              }
            }
          }
        }
        return { count };
      },
    },
    acquisitionLead: {
      findFirst: async (args: { where?: { userId?: string; appointmentId?: string } }) => {
        return (
          state.leads.find(
            (l) =>
              (!args?.where?.userId || l.userId === args.where.userId) &&
              (!args?.where?.appointmentId || l.appointmentId === args.where.appointmentId),
          ) ?? null
        );
      },
      update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        const lead = state.leads.find((l) => l.id === args.where.id);
        if (lead) {
          Object.assign(lead, args.data);
        }
        return lead ?? null;
      },
      updateMany: async (args: {
        where: { userId?: string; appointmentId?: { in?: string[] }; status?: string };
        data: { status?: string };
      }) => {
        state.leadUpdateManyCalls.push({ where: args.where, data: args.data });
        const ids = new Set(args.where.appointmentId?.in ?? []);
        let count = 0;
        for (const lead of state.leads) {
          if (
            (!args.where.userId || lead.userId === args.where.userId) &&
            lead.appointmentId !== null &&
            ids.has(lead.appointmentId) &&
            (!args.where.status || lead.status === args.where.status)
          ) {
            if (args.data.status) {
              lead.status = args.data.status;
            }
            count += 1;
          }
        }
        return { count };
      },
    },
  };

  (prisma.appointment as unknown as Record<string, unknown>).update = txMock.appointment.update;
  (prisma.appointment as unknown as Record<string, unknown>).delete = txMock.appointment.delete;
  (prisma.appointment as unknown as Record<string, unknown>).deleteMany = txMock.appointment.deleteMany;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).findFirst = txMock.acquisitionLead.findFirst;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).update = txMock.acquisitionLead.update;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).updateMany = txMock.acquisitionLead.updateMany;
  (prisma as unknown as Record<string, unknown>).$transaction = async (
    callback: (tx: typeof txMock) => Promise<unknown>,
  ) => callback(txMock);

  try {
    return await fn(state);
  } finally {
    mockedSession = null;
    prisma.user.findUnique = origUserFindUnique;
    prisma.subscription.findUnique = origSubFindUnique;
    prisma.clinicScheduleConfig.findUnique = origConfigFindUnique;
    prisma.blockedSlot.findMany = origBlockedFindMany;
    prisma.googleCalendarIntegration.findUnique = origGoogleFindUnique;
    prisma.patient.findFirst = origPatientFindFirst;
    prisma.appointment.findFirst = origApptFindFirst;
    prisma.appointment.findMany = origApptFindMany;
    prisma.appointment.update = origApptUpdate;
    prisma.appointment.delete = origApptDelete;
    prisma.appointment.deleteMany = origApptDeleteMany;
    prisma.acquisitionLead.findFirst = origLeadFindFirst;
    prisma.acquisitionLead.update = origLeadUpdate;
    prisma.acquisitionLead.updateMany = origLeadUpdateMany;
    prisma.$transaction = origTransaction;
  }
}

test("QA-07c: deleteAppointmentAction bloqueia agendamento AWAITING_PAYMENT com hold valido", async () => {
  const { deleteAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000010",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });
  const lead: MockLeadRow = {
    id: "33333333-3333-4000-8000-333333333310",
    userId: ownerId,
    appointmentId: appt.id,
    status: "PENDING_PAYMENT",
    sessionPriceCents: 20000,
    commissionPercent: 20,
  };

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [lead],
    },
    async (state) => {
      const result = await deleteAppointmentAction(appt.id);
      assert.equal(result.success, false, "nao deve permitir excluir hold ativo");
      assert.equal(result.message, EXPECTED_BLOCK_MESSAGE);
      assert.equal(state.deleteCalls.length, 0);
      assert.equal(state.appointments.length, 1);
      assert.equal(state.leads[0].status, "PENDING_PAYMENT");
    },
  );
});

test("QA-07c: deleteAppointmentAction com scope future bloqueia serie se qualquer alvo estiver em hold ativo", async () => {
  const { deleteAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const seriesId = "44444444-4444-4000-8000-444444444444";
  const firstDate = makeFutureWeekdayDate(10);
  const secondDate = new Date(firstDate.getTime() + 7 * 24 * 60 * 60 * 1000);

  const firstAppt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000014",
    userId: ownerId,
    seriesId,
    date: firstDate,
    confirmationStatus: "PENDING",
    isPaid: false,
    paymentHoldExpiresAt: null,
  });
  const secondAppt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000015",
    userId: ownerId,
    seriesId,
    date: secondDate,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [firstAppt, secondAppt],
      leads: [],
    },
    async (state) => {
      const result = await deleteAppointmentAction(firstAppt.id, "future");
      assert.equal(result.success, false, "serie com alvo em hold ativo nao deve ser excluida");
      assert.equal(result.message, EXPECTED_BLOCK_MESSAGE);
      assert.equal(state.deleteCalls.length, 0);
      assert.equal(state.appointments.length, 2);
    },
  );
});

test("QA-07c: deleteAppointmentAction permite apagar agendamento AWAITING_PAYMENT com hold expirado", async () => {
  const { deleteAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000011",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() - 5 * 60 * 1000),
  });
  const lead: MockLeadRow = {
    id: "33333333-3333-4000-8000-333333333311",
    userId: ownerId,
    appointmentId: appt.id,
    status: "PENDING_PAYMENT",
    sessionPriceCents: 20000,
    commissionPercent: 20,
  };

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [lead],
    },
    async (state) => {
      const result = await deleteAppointmentAction(appt.id);
      assert.equal(result.success, true, "hold expirado deve continuar podendo ser excluido");
      assert.deepEqual(state.deleteCalls, [appt.id]);
      assert.equal(state.appointments.length, 0);
    },
  );
});

test("QA-07c: deleteAppointmentAction mantem comportamento atual para CONFIRMED pago e preserva lead PAID", async () => {
  const { deleteAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000012",
    userId: ownerId,
    confirmationStatus: "CONFIRMED",
    isPaid: true,
    paymentHoldExpiresAt: null,
    stripePaymentIntentId: "pi_qa07c_confirmed_001",
  });
  const lead: MockLeadRow = {
    id: "33333333-3333-4000-8000-333333333312",
    userId: ownerId,
    appointmentId: appt.id,
    status: "PAID",
    sessionPriceCents: 20000,
    commissionPercent: 20,
  };

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [lead],
    },
    async (state) => {
      const result = await deleteAppointmentAction(appt.id);
      assert.equal(result.success, true, "agendamento CONFIRMED pago deve manter exclusao permitida");
      assert.deepEqual(state.deleteCalls, [appt.id]);
      assert.equal(state.appointments.length, 0);
      assert.equal(state.leads[0].status, "PAID", "lead PAID deve permanecer intacto apos exclusao");
    },
  );
});

test("QA-07c: outra conta tentando apagar o agendamento continua negada", async () => {
  const { deleteAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const otherUserId = "99999999-9999-4000-8000-999999999999";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000013",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: otherUserId,
      sessionEmail: "outra-conta@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await deleteAppointmentAction(appt.id);
      assert.equal(result.success, false, "outra conta nao pode excluir agendamento de terceiros");
      assert.equal(result.message, "Agendamento não encontrado.");
      assert.equal(state.deleteCalls.length, 0);
      assert.equal(state.appointments.length, 1);
    },
  );
});

test("QA-07c: updateAppointmentAction bloqueia edicao de agendamento AWAITING_PAYMENT com hold valido", async () => {
  const { updateAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const slotDate = makeFutureWeekdayDate(10);
  const parts = getUTC3Parts(slotDate);
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000020",
    userId: ownerId,
    date: slotDate,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await updateAppointmentAction(appt.id, {
        name: appt.name,
        dateFormatted: formatDateDDMMYY(slotDate),
        hour: parts.hour + 1,
        minute: 0,
        durationMinutes: 60,
        isPaid: false,
        priceCents: 20000,
        phone: appt.phone,
        notes: appt.notes,
        patientId: appt.patientId,
      });
      assert.equal(result.success, false, "nao deve permitir editar hold ativo");
      assert.equal(result.message, EXPECTED_BLOCK_MESSAGE);
      assert.equal(state.updateCalls.length, 0);
    },
  );
});

test("QA-07c: updateAppointmentAction permite editar agendamento AWAITING_PAYMENT com hold expirado", async () => {
  const { updateAppointmentAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const slotDate = makeFutureWeekdayDate(10);
  const parts = getUTC3Parts(slotDate);
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000021",
    userId: ownerId,
    date: slotDate,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() - 5 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await updateAppointmentAction(appt.id, {
        name: appt.name,
        dateFormatted: formatDateDDMMYY(slotDate),
        hour: parts.hour + 1,
        minute: 0,
        durationMinutes: 60,
        isPaid: false,
        priceCents: 20000,
        phone: appt.phone,
        notes: "Editado apos expiracao",
        patientId: appt.patientId,
      });
      assert.equal(result.success, true, "hold expirado deve continuar podendo ser editado");
      assert.equal(state.updateCalls.length, 1);
    },
  );
});

test("QA-07c: toggleAppointmentPaidAction bloqueia marcar pago em AWAITING_PAYMENT com hold valido", async () => {
  const { toggleAppointmentPaidAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000030",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await toggleAppointmentPaidAction(appt.id, true);
      assert.equal(result.success, false, "nao deve permitir alterar isPaid durante hold ativo");
      assert.equal(result.message, EXPECTED_BLOCK_MESSAGE);
      assert.equal(state.updateCalls.length, 0);
      assert.equal(state.appointments[0].isPaid, false);
    },
  );
});

test("QA-07c: toggleAppointmentPaidAction permite marcar pago em AWAITING_PAYMENT com hold expirado", async () => {
  const { toggleAppointmentPaidAction } = await import("../src/actions/appointments");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000031",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() - 5 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await toggleAppointmentPaidAction(appt.id, true);
      assert.equal(result.success, true, "hold expirado deve manter comportamento atual em toggleAppointmentPaidAction");
      assert.equal(state.updateCalls.length, 1);
      assert.equal(state.appointments[0].isPaid, true);
    },
  );
});

test("QA-07c: updateAppointmentConfirmationStatusAction bloqueia alteracao de status em AWAITING_PAYMENT com hold valido", async () => {
  const { updateAppointmentConfirmationStatusAction } = await import("../src/actions/integrations");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000040",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await updateAppointmentConfirmationStatusAction(appt.id, "CANCELLED");
      assert.equal(result.success, false, "nao deve permitir alterar status de confirmacao durante hold ativo");
      assert.equal(result.message, EXPECTED_BLOCK_MESSAGE);
      assert.equal(state.updateCalls.length, 0);
      assert.equal(state.appointments[0].confirmationStatus, "AWAITING_PAYMENT");
    },
  );
});

test("QA-07c: updateAppointmentConfirmationStatusAction permite alteracao de status em AWAITING_PAYMENT com hold expirado", async () => {
  const { updateAppointmentConfirmationStatusAction } = await import("../src/actions/integrations");
  const ownerId = "11111111-1111-4000-8000-111111111111";
  const appt = makeAppointment({
    id: "00000000-0000-4000-8000-000000000041",
    userId: ownerId,
    confirmationStatus: "AWAITING_PAYMENT",
    isPaid: false,
    paymentHoldExpiresAt: new Date(Date.now() - 5 * 60 * 1000),
  });

  await runWithMockedEnv(
    {
      sessionUserId: ownerId,
      sessionEmail: "psi-qa@example.com",
      appointments: [appt],
      leads: [],
    },
    async (state) => {
      const result = await updateAppointmentConfirmationStatusAction(appt.id, "CANCELLED");
      assert.equal(
        result.success,
        true,
        "hold expirado deve continuar podendo ter status atualizado em updateAppointmentConfirmationStatusAction",
      );
      assert.equal(state.updateCalls.length, 1);
      assert.equal(state.appointments[0].confirmationStatus, "CANCELLED");
    },
  );
});
