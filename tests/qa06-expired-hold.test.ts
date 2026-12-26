import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import Stripe from "stripe";
import { prisma } from "@/shared/database/prisma";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { addDaysUTC3, buildUTC3Date, formatDateDDMMYY, getUTC3Parts } from "@/shared/datetime/date-utils";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa06_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa06_123456";
const PROF_ID = "00000000-0000-4000-8000-000000000601";
const PATIENT_A_USER_ID = "00000000-0000-4000-8000-000000000602";
const PATIENT_B_USER_ID = "00000000-0000-4000-8000-000000000603";
const EXPIRED_APPT_ID = "00000000-0000-4000-8000-000000000610";
const EXPIRED_LEAD_ID = "00000000-0000-4000-8000-000000000611";
const EXISTING_APPT_ID = "00000000-0000-4000-8000-000000000612";

const SYNTHETIC_CPF_B = "11144477735";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;
let mockedHeaders = new Headers({ "x-forwarded-for": "127.0.6.1" });
let ipSeq = 1;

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
    return { headers: async () => mockedHeaders };
  }
  if (request === "next/cache") {
    return { revalidatePath: () => {} };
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
      syncConnectAccountToDb: async () => {},
      createMarketplaceBookingCheckoutSession: async () => ({
        sessionId: "cs_qa06_new_session",
        url: "https://checkout.stripe.test/pay/cs_qa06_new_session",
        applicationFeeCents: 3000,
        expiresAt: new Date(Date.now() + 30 * 60_000),
      }),
    };
  }
  if (
    request === "@/modules/integrations/application/google-calendar-sync.application" ||
    request.endsWith("/google-calendar-sync") ||
    request.endsWith("\\google-calendar-sync")
  ) {
    return {
      pushAppointmentToGoogleCalendar: async () => ({ googleEventId: null, meetLink: null }),
      deleteAppointmentFromGoogleCalendar: async () => {},
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

interface StoredAppointment {
  id: string;
  userId: string;
  patientId: string | null;
  bookedByUserId: string | null;
  name: string;
  phone: string | null;
  date: Date;
  durationMinutes: number;
  priceCents: number | null;
  isPaid: boolean;
  confirmationStatus: string;
  confirmedAt: Date | null;
  reminderSentAt: Date | null;
  paymentHoldExpiresAt: Date | null;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  acquisitionSource: string;
  googleEventId: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  notes: string | null;
  seriesId: string | null;
  created_at: Date;
  updated_at: Date;
}

function buildFutureSlot(daysAhead = 4, hour = 10): { dateFormatted: string; hour: number; date: Date } {
  const future = addDaysUTC3(new Date(), daysAhead);
  const parts = getUTC3Parts(future);
  const date = buildUTC3Date(parts.year, parts.monthIndex, parts.day, hour, 0);
  const dateFormatted = formatDateDDMMYY(date);
  return { dateFormatted, hour, date };
}

function overlapsSlot(a: { date: Date; durationMinutes: number }, b: { date: Date; durationMinutes: number }): boolean {
  const aStart = a.date.getTime();
  const aEnd = aStart + Math.max(15, a.durationMinutes) * 60_000;
  const bStart = b.date.getTime();
  const bEnd = bStart + Math.max(15, b.durationMinutes) * 60_000;
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Simulates the PostgreSQL exclusion constraint `appointments_no_overlapping_active_slots`
 * defined in `src/prisma/rls-lockdown.sql` L47-L63:
 *   EXCLUDE USING gist ("userId" WITH =, tstzrange(date, date + make_interval(mins => GREATEST(15, "durationMinutes")), '[)') WITH &&)
 *   WHERE ("confirmationStatus" <> 'CANCELLED')
 */
function assertExclusionConstraint(
  rows: StoredAppointment[],
  candidate: { id?: string; userId: string; date: Date; durationMinutes: number; confirmationStatus: string },
) {
  if (candidate.confirmationStatus === "CANCELLED") return;
  for (const row of rows) {
    if (candidate.id && row.id === candidate.id) continue;
    if (row.userId !== candidate.userId) continue;
    if (row.confirmationStatus === "CANCELLED") continue;
    if (overlapsSlot(row, candidate)) {
      const err = new Error(
        'conflicting key value violates exclusion constraint "appointments_no_overlapping_active_slots"',
      ) as Error & { code?: string };
      err.code = "23P01";
      throw err;
    }
  }
}

function createSignedCompletedRequest(params: {
  sessionId: string;
  paymentIntentId: string;
  appointmentId: string;
  leadId: string;
  professionalUserId: string;
}): Request {
  const payload = JSON.stringify({
    id: `evt_qa06_${params.sessionId}`,
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: params.sessionId,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        payment_intent: params.paymentIntentId,
        metadata: {
          kind: "marketplace_booking",
          appointmentId: params.appointmentId,
          leadId: params.leadId,
          professionalUserId: params.professionalUserId,
        },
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

function makeExpiredHold(slotDate: Date): StoredAppointment {
  const now = new Date();
  return {
    id: EXPIRED_APPT_ID,
    userId: PROF_ID,
    patientId: "00000000-0000-4000-8000-000000000620",
    bookedByUserId: PATIENT_A_USER_ID,
    name: "Paciente A Expirado",
    phone: "5511999990001",
    date: slotDate,
    durationMinutes: 60,
    priceCents: 20000,
    isPaid: false,
    confirmationStatus: "AWAITING_PAYMENT",
    confirmedAt: null,
    reminderSentAt: null,
    paymentHoldExpiresAt: new Date(now.getTime() - 15 * 60_000), // expired 15 min ago
    stripeCheckoutSessionId: "cs_qa06_expired_A",
    stripePaymentIntentId: null,
    acquisitionSource: "MARKETPLACE",
    googleEventId: null,
    meetLink: null,
    whatsappCallLink: null,
    notes: "[Agendamento Vitrine]",
    seriesId: null,
    created_at: new Date(now.getTime() - 45 * 60_000),
    updated_at: new Date(now.getTime() - 45 * 60_000),
  };
}

function matchesAppointmentWhere(row: StoredAppointment, where: Record<string, unknown>): boolean {
  if (!where) return true;
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (where.id && typeof where.id === "object") {
    const idCond = where.id as { in?: string[]; not?: string };
    if (Array.isArray(idCond.in) && !idCond.in.includes(row.id)) return false;
    if (typeof idCond.not === "string" && row.id === idCond.not) return false;
  }
  if (typeof where.userId === "string" && row.userId !== where.userId) return false;
  if (typeof where.isPaid === "boolean" && row.isPaid !== where.isPaid) return false;
  if (typeof where.confirmationStatus === "string" && row.confirmationStatus !== where.confirmationStatus) {
    return false;
  }
  if (where.confirmationStatus && typeof where.confirmationStatus === "object") {
    const statusCond = where.confirmationStatus as { not?: string };
    if (typeof statusCond.not === "string" && row.confirmationStatus === statusCond.not) return false;
  }
  if (where.paymentHoldExpiresAt && typeof where.paymentHoldExpiresAt === "object") {
    const cond = where.paymentHoldExpiresAt as { lte?: Date; lt?: Date };
    if (cond.lte && (!row.paymentHoldExpiresAt || row.paymentHoldExpiresAt.getTime() > cond.lte.getTime())) {
      return false;
    }
    if (cond.lt && (!row.paymentHoldExpiresAt || row.paymentHoldExpiresAt.getTime() >= cond.lt.getTime())) {
      return false;
    }
  }
  return true;
}

async function withStatefulEnv(
  options: {
    initialAppointments: StoredAppointment[];
    enforceExclusionConstraint: boolean;
    directLinkBooking?: boolean;
  },
  fn: (ctx: {
    appointments: StoredAppointment[];
    leads: Array<Record<string, unknown>>;
    refundCalls: Array<{ params: Record<string, unknown>; options?: { idempotencyKey?: string } }>;
    lockCalls: number[];
  }) => Promise<void>,
) {
  const prevStripeKey = process.env.STRIPE_SECRET_KEY;
  const prevWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const appointments: StoredAppointment[] = options.initialAppointments.map((a) => ({ ...a }));
  const patients: Array<Record<string, unknown>> = [];
  const leads: Array<Record<string, unknown>> = [
    {
      id: EXPIRED_LEAD_ID,
      userId: PROF_ID,
      appointmentId: EXPIRED_APPT_ID,
      status: "PENDING_PAYMENT",
      stripePaymentIntentId: null,
    },
  ];
  const refundCalls: Array<{ params: Record<string, unknown>; options?: { idempotencyKey?: string } }> = [];
  const lockCalls: number[] = [];
  let lockChain = Promise.resolve();

  const origTransaction = prisma.$transaction;
  const origUserFindUnique = prisma.user.findUnique;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origBlockedFindMany = prisma.blockedSlot.findMany;
  const origSubFindUnique = prisma.subscription.findUnique;
  const origApptFindFirst = prisma.appointment.findFirst;
  const origApptFindUnique = prisma.appointment.findUnique;
  const origApptUpdate = prisma.appointment.update;
  const origApptDeleteMany = prisma.appointment.deleteMany;
  const origLeadDeleteMany = prisma.acquisitionLead.deleteMany;
  const stripe = getStripe();
  const origCheckoutRetrieve = stripe.checkout.sessions.retrieve;
  const origRefundCreate = stripe.refunds.create;
  const origConsoleError = console.error;

  console.error = () => {};

  (stripe.checkout.sessions as unknown as {
    retrieve: (sessionId: string) => Promise<{ id: string; payment_intent: null }>;
  }).retrieve = async (sessionId: string) => ({ id: sessionId, payment_intent: null });

  (stripe.refunds as unknown as { create: (p: Record<string, unknown>, o?: { idempotencyKey?: string }) => Promise<unknown> }).create =
    async (params, reqOptions) => {
      refundCalls.push({ params, options: reqOptions });
      return { id: `re_qa06_${refundCalls.length}` };
    };

  const makeApptDelegate = () => ({
    findUnique: async ({ where }: { where: { id: string } }) =>
      appointments.find((a) => a.id === where.id) ?? null,
    findFirst: async ({ where }: { where: Record<string, unknown> }) =>
      appointments.find((a) => matchesAppointmentWhere(a, where)) ?? null,
    findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      appointments.filter((a) => (where?.userId ? a.userId === where.userId : true)),
    count: async ({ where }: { where?: Record<string, unknown> } = {}) =>
      appointments.filter((a) => (where?.userId ? a.userId === where.userId : true)).length,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const now = new Date();
      const row: StoredAppointment = {
        id: `00000000-0000-4000-8000-00000000${String(1000 + appointments.length)}`,
        userId: String(data.userId),
        patientId: (data.patientId as string | null) ?? null,
        bookedByUserId: (data.bookedByUserId as string | null) ?? null,
        name: String(data.name),
        phone: (data.phone as string | null) ?? null,
        date: data.date as Date,
        durationMinutes: Number(data.durationMinutes ?? 60),
        priceCents: (data.priceCents as number | null) ?? null,
        isPaid: Boolean(data.isPaid ?? false),
        confirmationStatus: String(data.confirmationStatus ?? "PENDING"),
        confirmedAt: (data.confirmedAt as Date | null) ?? null,
        reminderSentAt: null,
        paymentHoldExpiresAt: (data.paymentHoldExpiresAt as Date | null) ?? null,
        stripeCheckoutSessionId: (data.stripeCheckoutSessionId as string | null) ?? null,
        stripePaymentIntentId: (data.stripePaymentIntentId as string | null) ?? null,
        acquisitionSource: String(data.acquisitionSource ?? "MANUAL"),
        googleEventId: null,
        meetLink: null,
        whatsappCallLink: (data.whatsappCallLink as string | null) ?? null,
        notes: (data.notes as string | null) ?? null,
        seriesId: (data.seriesId as string | null) ?? null,
        created_at: now,
        updated_at: now,
      };
      if (options.enforceExclusionConstraint) {
        assertExclusionConstraint(appointments, row);
      }
      appointments.push(row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const idx = appointments.findIndex((a) => a.id === where.id);
      if (idx === -1) throw new Error("Not found");
      const next: StoredAppointment = { ...appointments[idx], ...(data as Partial<StoredAppointment>), updated_at: new Date() };
      if (options.enforceExclusionConstraint) {
        assertExclusionConstraint(appointments, next);
      }
      appointments[idx] = next;
      return next;
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      let count = 0;
      for (let i = 0; i < appointments.length; i += 1) {
        if (matchesAppointmentWhere(appointments[i], where)) {
          const next: StoredAppointment = {
            ...appointments[i],
            ...(data as Partial<StoredAppointment>),
            updated_at: new Date(),
          };
          if (options.enforceExclusionConstraint) {
            assertExclusionConstraint(appointments, next);
          }
          appointments[i] = next;
          count += 1;
        }
      }
      return { count };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      let count = 0;
      for (let i = appointments.length - 1; i >= 0; i -= 1) {
        if (matchesAppointmentWhere(appointments[i], where)) {
          appointments.splice(i, 1);
          count += 1;
        }
      }
      return { count };
    },
  });

  const makePatientDelegate = () => ({
    findMany: async () => patients,
    findFirst: async () => null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const p = {
        id: `00000000-0000-4000-8000-000000002${String(patients.length).padStart(3, "0")}`,
        ...data,
        created_at: new Date(),
      };
      patients.push(p);
      return p;
    },
    updateMany: async () => ({ count: 0 }),
  });

  const makeLeadDelegate = () => ({
    findFirst: async () => null,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      const l = { id: `00000000-0000-4000-8000-000000003${String(leads.length).padStart(3, "0")}`, ...data };
      leads.push(l);
      return l;
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      let count = 0;
      for (const l of leads) {
        if (typeof where.id === "string" && l.id !== where.id) continue;
        if (typeof where.userId === "string" && l.userId !== where.userId) continue;
        if (typeof where.appointmentId === "string" && l.appointmentId !== where.appointmentId) continue;
        if (where.appointmentId && typeof where.appointmentId === "object") {
          const cond = where.appointmentId as { in?: string[] };
          if (Array.isArray(cond.in) && !cond.in.includes(String(l.appointmentId ?? ""))) continue;
        }
        if (typeof where.status === "string" && l.status !== where.status) continue;
        Object.assign(l, data);
        count += 1;
      }
      return { count };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      let count = 0;
      for (let i = leads.length - 1; i >= 0; i -= 1) {
        if (typeof where.id === "string" && leads[i].id !== where.id) continue;
        leads.splice(i, 1);
        count += 1;
      }
      return { count };
    },
  });

  const txMock = {
    $executeRaw: async (strings: TemplateStringsArray) => {
      if (strings.join("?").includes("pg_advisory_xact_lock")) {
        lockCalls.push(Date.now());
      }
      return 1;
    },
    appointment: makeApptDelegate(),
    appointmentSeries: {
      create: async ({ data }: { data: Record<string, unknown> }) => ({
        id: "00000000-0000-4000-8000-000000004001",
        ...data,
      }),
    },
    patient: makePatientDelegate(),
    acquisitionLead: makeLeadDelegate(),
  };

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    arg: ((tx: typeof txMock) => Promise<unknown>) | Array<Promise<unknown>>,
  ) => {
    if (Array.isArray(arg)) return Promise.all(arg);
    const prev = lockChain;
    let release!: () => void;
    lockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await arg(txMock);
    } finally {
      release();
    }
  };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async ({ where }: { where: { id: string } }) => {
    if (where.id === PROF_ID) {
      return {
        id: PROF_ID,
        name: "Dra. Ana Profissional",
        email: "psico.pro@psiquia.test",
        role: "PROFESSIONAL",
        scheduleConfig: {
          crpCode: "06/123456",
          professionalRegistry: "CRP 06/123456",
          crpVerificationStatus: "VERIFIED",
        },
      };
    }
    return {
      id: PATIENT_B_USER_ID,
      name: "Paciente B Novo",
      email: "paciente.b@psiquia.test",
      role: "PATIENT",
    };
  };

  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    userId: PROF_ID,
    bookingSlug: "dra-ana-qa06",
    bookingEnabled: true,
    clinicName: "Clínica Ana",
    workStartMinutes: 480,
    workEndMinutes: 1200,
    slotDurationMinutes: 60,
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    defaultBookingPriceCents: 20000,
    crpCode: "06/123456",
    professionalRegistry: "CRP 06/123456",
    crpVerificationStatus: "VERIFIED",
    directoryListed: !options.directLinkBooking,
    directoryListedAt: options.directLinkBooking ? null : new Date("2026-01-01T00:00:00.000Z"),
    commissionOptIn: !options.directLinkBooking,
    commissionTermsVersion: "2026-12-25-v2",
    stripeConnectAccountId: options.directLinkBooking ? null : "acct_qa06_ready",
    stripeConnectChargesEnabled: !options.directLinkBooking,
    stripeConnectPayoutsEnabled: !options.directLinkBooking,
    whatsappVideoCallsEnabled: false,
    defaultWhatsappCallLink: null,
    user: {
      id: PROF_ID,
      name: "Dra. Ana Profissional",
      email: "psico.pro@psiquia.test",
      role: "PROFESSIONAL",
      subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) },
      blockedSlots: [],
    },
  });

  (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => ({
    plan: "PRO",
    status: "ACTIVE",
    currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
  });
  (prisma.appointment as unknown as Record<string, unknown>).findFirst = txMock.appointment.findFirst;
  (prisma.appointment as unknown as Record<string, unknown>).findUnique = txMock.appointment.findUnique;
  (prisma.appointment as unknown as Record<string, unknown>).update = txMock.appointment.update;
  (prisma.appointment as unknown as Record<string, unknown>).deleteMany = txMock.appointment.deleteMany;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).deleteMany = txMock.acquisitionLead.deleteMany;

  try {
    await fn({ appointments, leads, refundCalls, lockCalls });
  } finally {
    (prisma as unknown as { $transaction: unknown }).$transaction = origTransaction;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
    (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = origBlockedFindMany;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    (prisma.appointment as unknown as Record<string, unknown>).findFirst = origApptFindFirst;
    (prisma.appointment as unknown as Record<string, unknown>).findUnique = origApptFindUnique;
    (prisma.appointment as unknown as Record<string, unknown>).update = origApptUpdate;
    (prisma.appointment as unknown as Record<string, unknown>).deleteMany = origApptDeleteMany;
    (prisma.acquisitionLead as unknown as Record<string, unknown>).deleteMany = origLeadDeleteMany;
    stripe.checkout.sessions.retrieve = origCheckoutRetrieve;
    stripe.refunds.create = origRefundCreate;
    console.error = origConsoleError;

    if (prevStripeKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevStripeKey;
    if (prevWebhookSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWebhookSecret;
  }
}

test("QA-06 (cenarios a+b): hold expirado nao apagado + nova reserva + webhook tardio gera double-booking no mesmo horario", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(4, 10);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: false, // banco sem constraint instalada
      directLinkBooking: true, // Paciente B agenda direto sem checkout para ficar imediatamente ativo
    },
    async ({ appointments, refundCalls }) => {
      ipSeq += 1;
      mockedHeaders = new Headers({ "x-forwarded-for": `127.0.6.${ipSeq}` });
      mockedSession = { user: { id: PATIENT_B_USER_ID, email: "paciente.b@psiquia.test" } };

      // 1. Paciente B reserva o mesmo horario apos o hold de A expirar
      const bookingRes = await createPublicBookingAction({
        slug: "dra-ana-qa06",
        phone: "11988887777",
        cpf: SYNTHETIC_CPF_B,
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
      });
      assert.equal(bookingRes.success, true, "Paciente B deve conseguir reservar horario cujo hold expirou");

      // 2. Pagamento tardio de Paciente A chega via webhook
      const webhookRes = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_expired_A",
          paymentIntentId: "pi_qa06_late_A",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );
      assert.equal(webhookRes.status, 200);

      // 3. Nunca podem existir dois agendamentos ativos/confirmados no mesmo horario
      const activeInSlot = appointments.filter(
        (a) =>
          overlapsSlot(a, { date: slot.date, durationMinutes: 60 }) &&
          a.confirmationStatus !== "CANCELLED" &&
          a.confirmationStatus !== "AWAITING_PAYMENT",
      );

      assert.equal(
        activeInSlot.length,
        1,
        `double-booking detectado: ${activeInSlot.length} agendamentos ativos no mesmo horario (${activeInSlot.map((a) => `${a.name}:${a.confirmationStatus}`).join(", ")})`,
      );
      assert.equal(
        refundCalls.length,
        1,
        "pagamento tardio sobre hold expirado ja reocupado deve acionar auto-refund",
      );
    },
  );
});

test("QA-06 (cenario d): hold expirado ainda no banco bloqueia reserva publica de outro paciente quando exclusion constraint esta ativa", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  const slot = buildFutureSlot(5, 11);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true, // banco com appointments_no_overlapping_active_slots instalada
      directLinkBooking: false,
    },
    async () => {
      ipSeq += 1;
      mockedHeaders = new Headers({ "x-forwarded-for": `127.0.6.${ipSeq}` });
      mockedSession = { user: { id: PATIENT_B_USER_ID, email: "paciente.b@psiquia.test" } };

      const bookingRes = await createPublicBookingAction({
        slug: "dra-ana-qa06",
        phone: "11988887777",
        cpf: SYNTHETIC_CPF_B,
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
      });

      assert.equal(
        bookingRes.success,
        true,
        `reserva publica deveria liberar o hold expirado antes de inserir, mas falhou com: "${bookingRes.message}"`,
      );
    },
  );
});

test("QA-06 (cenario c): psicologo criando agendamento manual em horario de hold expirado falha com exclusion constraint ativa", async () => {
  const { createAppointmentAction } = await import("../src/actions/appointments");

  const slot = buildFutureSlot(6, 14);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true,
    },
    async () => {
      mockedSession = { user: { id: PROF_ID, email: "psico.pro@psiquia.test" } };

      const res = await createAppointmentAction({
        name: "Paciente Manual Psicologo",
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
        durationMinutes: 60,
      });

      assert.equal(
        res.success,
        true,
        `createAppointmentAction deveria liberar o hold expirado antes de inserir, mas falhou com: "${res.message}"`,
      );
    },
  );
});

test("QA-06 (cenario c - remarcacao): psicologo movendo agendamento para horario de hold expirado falha com exclusion constraint ativa", async () => {
  const { updateAppointmentAction } = await import("../src/actions/appointments");

  const targetSlot = buildFutureSlot(7, 15);
  const originalSlot = buildFutureSlot(7, 17);
  const expiredHold = makeExpiredHold(targetSlot.date);
  const existingAppt: StoredAppointment = {
    ...makeExpiredHold(originalSlot.date),
    id: EXISTING_APPT_ID,
    name: "Paciente Existente Remarcado",
    confirmationStatus: "PENDING",
    paymentHoldExpiresAt: null,
    stripeCheckoutSessionId: null,
  };

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold, existingAppt],
      enforceExclusionConstraint: true,
    },
    async () => {
      mockedSession = { user: { id: PROF_ID, email: "psico.pro@psiquia.test" } };

      const res = await updateAppointmentAction(EXISTING_APPT_ID, {
        name: "Paciente Existente Remarcado",
        dateFormatted: targetSlot.dateFormatted,
        hour: targetSlot.hour,
        durationMinutes: 60,
      });

      assert.equal(
        res.success,
        true,
        `updateAppointmentAction deveria liberar o hold expirado antes de mover, mas falhou com: "${res.message}"`,
      );
    },
  );
});

test("QA-06 (cenario c - serie recorrente): psicologo criando serie recorrente sobre horario de hold expirado falha com exclusion constraint ativa", async () => {
  const { createAppointmentSeriesAction } = await import("../src/actions/appointments");

  const slot = buildFutureSlot(8, 16);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true,
    },
    async () => {
      mockedSession = { user: { id: PROF_ID, email: "psico.pro@psiquia.test" } };

      const res = await createAppointmentSeriesAction({
        name: "Paciente Serie Recorrente",
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
        durationMinutes: 60,
        recurrence: {
          frequency: "WEEKLY",
          occurrences: 2,
        },
      });

      assert.equal(
        res.success,
        true,
        `createAppointmentSeriesAction deveria liberar o hold expirado antes de inserir, mas falhou com: "${res.message}"`,
      );
    },
  );
});

test("QA-06 (d1 - horario ainda livre): pagamento tardio de hold expirado confirma consulta e marca lead PAID sem estorno, sob pg_advisory_xact_lock", async () => {
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(9, 10);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true,
    },
    async ({ appointments, leads, refundCalls, lockCalls }) => {
      const webhookRes = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_expired_A",
          paymentIntentId: "pi_qa06_late_free_slot",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );

      assert.equal(webhookRes.status, 200);
      assert.equal(lockCalls.length, 1, "webhook deve adquirir pg_advisory_xact_lock antes de confirmar");
      assert.equal(refundCalls.length, 0, "horario ainda livre nao deve disparar auto-refund");

      const confirmed = appointments.find((a) => a.id === EXPIRED_APPT_ID);
      assert.ok(confirmed, "agendamento deve permanecer salvo");
      assert.equal(confirmed.confirmationStatus, "CONFIRMED");
      assert.equal(confirmed.isPaid, true);
      assert.equal(confirmed.paymentHoldExpiresAt, null);
      assert.equal(confirmed.stripePaymentIntentId, "pi_qa06_late_free_slot");

      const lead = leads.find((l) => l.id === EXPIRED_LEAD_ID);
      assert.equal(lead?.status, "PAID");
    },
  );
});

test("QA-06 (d1 - horario ja ocupado com hold ainda no banco): pagamento tardio apaga hold vencido, cancela lead e dispara auto-refund com idempotencyKey", async () => {
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(10, 14);
  const expiredHold = makeExpiredHold(slot.date);
  const competingActive: StoredAppointment = {
    ...makeExpiredHold(slot.date),
    id: EXISTING_APPT_ID,
    name: "Paciente B Ocupante",
    bookedByUserId: PATIENT_B_USER_ID,
    confirmationStatus: "PENDING",
    isPaid: false,
    paymentHoldExpiresAt: null,
    stripeCheckoutSessionId: null,
  };

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold, competingActive],
      enforceExclusionConstraint: false, // simula banco sem constraint onde ambos ja coexistem
    },
    async ({ appointments, leads, refundCalls, lockCalls }) => {
      const webhookRes = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_expired_A",
          paymentIntentId: "pi_qa06_late_taken_slot",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );

      assert.equal(webhookRes.status, 200);
      assert.equal(lockCalls.length, 1, "webhook deve adquirir pg_advisory_xact_lock");
      assert.equal(
        appointments.some((a) => a.id === EXPIRED_APPT_ID),
        false,
        "hold vencido conflitante deve ser apagado",
      );
      assert.equal(appointments.length, 1, "apenas o agendamento de Paciente B deve permanecer");
      assert.equal(appointments[0].id, EXISTING_APPT_ID);

      const lead = leads.find((l) => l.id === EXPIRED_LEAD_ID);
      assert.equal(lead?.status, "CANCELLED");

      assert.equal(refundCalls.length, 1);
      assert.equal(refundCalls[0].params.payment_intent, "pi_qa06_late_taken_slot");
      assert.equal(refundCalls[0].options?.idempotencyKey, "psiquia-expired-refund-cs_qa06_expired_A");
    },
  );
});

test("QA-06 (d1 - sem professionalUserId no metadata): rele agendamento apos adquirir pg_advisory_xact_lock e nao confirma com estado antigo", async () => {
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(11, 15);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true,
    },
    async ({ appointments, refundCalls, lockCalls }) => {
      // Intercepta $transaction para simular que outra transacao apagou o hold exatamente antes do lock ser adquirido
      const origTx = prisma.$transaction;
      (prisma as unknown as { $transaction: unknown }).$transaction = async (
        cb: (tx: Record<string, unknown>) => Promise<unknown>,
      ) =>
        (origTx as (fn: (tx: Record<string, unknown>) => Promise<unknown>) => Promise<unknown>)(async (tx) => {
          const origExec = tx.$executeRaw as (s: TemplateStringsArray) => Promise<number>;
          tx.$executeRaw = async (s: TemplateStringsArray) => {
            const res = await origExec(s);
            // Simula remocao concorrente concluida antes de a transacao atual ganhar o lock
            appointments.length = 0;
            return res;
          };
          return cb(tx);
        });

      const payload = JSON.stringify({
        id: "evt_qa06_no_prof_meta",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_qa06_expired_A",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            payment_intent: "pi_qa06_stale_read",
            metadata: {
              kind: "marketplace_booking",
              appointmentId: EXPIRED_APPT_ID,
              leadId: EXPIRED_LEAD_ID,
            },
          },
        },
      });
      const sig = Stripe.webhooks.generateTestHeaderString({
        payload,
        secret: TEST_WEBHOOK_SECRET,
      });

      const res = await POST(
        new Request("http://localhost:3000/api/stripe/webhook", {
          method: "POST",
          headers: { "content-type": "application/json", "stripe-signature": sig },
          body: payload,
        }),
      );

      assert.equal(res.status, 200);
      assert.equal(lockCalls.length, 1, "deve adquirir lock mesmo sem professionalUserId no metadata");
      assert.equal(refundCalls.length, 1, "ao reler apos o lock e encontrar hold ausente, deve acionar auto-refund");
      assert.equal(refundCalls[0].options?.idempotencyKey, "psiquia-expired-refund-cs_qa06_expired_A");
    },
  );
});

test("QA-06 (contorno - hold ativo nao expirado): nova reserva e acao manual nao apagam hold dentro da janela de 30 min nem cancelam lead", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");
  const { createAppointmentAction } = await import("../src/actions/appointments");

  const slot = buildFutureSlot(12, 11);
  const activeHold: StoredAppointment = {
    ...makeExpiredHold(slot.date),
    paymentHoldExpiresAt: new Date(Date.now() + 20 * 60_000), // ainda ativo por 20 min
  };

  await withStatefulEnv(
    {
      initialAppointments: [activeHold],
      enforceExclusionConstraint: true,
      directLinkBooking: false,
    },
    async ({ appointments, leads }) => {
      ipSeq += 1;
      mockedHeaders = new Headers({ "x-forwarded-for": `127.0.6.${ipSeq}` });
      mockedSession = { user: { id: PATIENT_B_USER_ID, email: "paciente.b@psiquia.test" } };

      const publicRes = await createPublicBookingAction({
        slug: "dra-ana-qa06",
        phone: "11988887777",
        cpf: SYNTHETIC_CPF_B,
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
      });
      assert.equal(publicRes.success, false, "hold ativo deve bloquear outra reserva publica");

      mockedSession = { user: { id: PROF_ID, email: "psico.pro@psiquia.test" } };
      const manualRes = await createAppointmentAction({
        name: "Paciente Manual Bloqueado",
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
        durationMinutes: 60,
      });
      assert.equal(manualRes.success, false, "hold ativo deve bloquear criacao manual no mesmo horario");

      assert.equal(appointments.length, 1, "hold ativo nao pode ser removido");
      assert.equal(appointments[0].id, EXPIRED_APPT_ID);
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "PENDING_PAYMENT");
    },
  );
});

test("QA-06 (cenario e - duas reservas simultaneas): pg_advisory_xact_lock serializa concorrencia e apenas uma reserva ocupa o horario", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");

  const slot = buildFutureSlot(13, 10);

  await withStatefulEnv(
    {
      initialAppointments: [],
      enforceExclusionConstraint: true,
      directLinkBooking: false,
    },
    async ({ appointments, lockCalls }) => {
      ipSeq += 1;
      mockedHeaders = new Headers({ "x-forwarded-for": `127.0.6.${ipSeq}` });
      mockedSession = { user: { id: PATIENT_B_USER_ID, email: "paciente.b@psiquia.test" } };

      const [res1, res2] = await Promise.all([
        createPublicBookingAction({
          slug: "dra-ana-qa06",
          phone: "11988887777",
          cpf: SYNTHETIC_CPF_B,
          dateFormatted: slot.dateFormatted,
          hour: slot.hour,
        }),
        createPublicBookingAction({
          slug: "dra-ana-qa06",
          phone: "11988887777",
          cpf: SYNTHETIC_CPF_B,
          dateFormatted: slot.dateFormatted,
          hour: slot.hour,
        }),
      ]);

      const successes = [res1, res2].filter((r) => r.success);
      const failures = [res1, res2].filter((r) => !r.success);

      assert.equal(lockCalls.length, 2, "ambas as transacoes devem adquirir pg_advisory_xact_lock");
      assert.equal(successes.length, 1, "exatamente uma reserva simultanea deve vencer");
      assert.equal(failures.length, 1, "a segunda reserva simultanea deve ser rejeitada por conflito");
      assert.equal(appointments.length, 1, "nunca devem existir dois holds no mesmo horario");
    },
  );
});

test("QA-06 (cenario f - reentrega apos liberacao): reentrega de checkout.session.completed usa mesma idempotencyKey e trata charge_already_refunded como 200", async () => {
  const { createPublicBookingAction } = await import("../src/actions/booking");
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(14, 10);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true,
      directLinkBooking: true,
    },
    async ({ appointments, refundCalls }) => {
      ipSeq += 1;
      mockedHeaders = new Headers({ "x-forwarded-for": `127.0.6.${ipSeq}` });
      mockedSession = { user: { id: PATIENT_B_USER_ID, email: "paciente.b@psiquia.test" } };

      const bookingRes = await createPublicBookingAction({
        slug: "dra-ana-qa06",
        phone: "11988887777",
        cpf: SYNTHETIC_CPF_B,
        dateFormatted: slot.dateFormatted,
        hour: slot.hour,
      });
      assert.equal(bookingRes.success, true);

      // 1a entrega: estorna com sucesso
      const firstDelivery = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_redelivery",
          paymentIntentId: "pi_qa06_redelivery",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );
      assert.equal(firstDelivery.status, 200);

      // Na 2a entrega, Stripe devolve charge_already_refunded
      const stripe = getStripe();
      (stripe.refunds as unknown as { create: (p: Record<string, unknown>, o?: { idempotencyKey?: string }) => Promise<unknown> }).create =
        async (params, reqOptions) => {
          refundCalls.push({ params, options: reqOptions });
          const err = new Error("Charge already refunded") as Error & { code?: string };
          err.code = "charge_already_refunded";
          throw err;
        };

      const secondDelivery = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_redelivery",
          paymentIntentId: "pi_qa06_redelivery",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );
      assert.equal(secondDelivery.status, 200);
      assert.equal(refundCalls.length, 2);
      assert.equal(refundCalls[0].options?.idempotencyKey, "psiquia-expired-refund-cs_qa06_redelivery");
      assert.equal(refundCalls[1].options?.idempotencyKey, "psiquia-expired-refund-cs_qa06_redelivery");
      assert.equal(appointments.length, 1, "reentrega nao pode recriar nem duplicar consulta");
    },
  );
});

test("QA-06 (defesa em profundidade - SQLSTATE 23P01): isScheduleConflictDatabaseError e getFriendlyErrorMessage tratam erro direto e encapsulado em Prisma sem vazar codigos", async () => {
  const { getFriendlyErrorMessage, isScheduleConflictDatabaseError } = await import("@/shared/errors/friendly-errors");

  const variants: unknown[] = [
    Object.assign(new Error("exclusion violation"), { code: "23P01" }),
    { code: "P2010", meta: { code: "23P01", message: "exclusion_violation" } },
    {
      code: "P2010",
      meta: { driverAdapterError: { cause: { originalCode: "23P01" } } },
    },
    { cause: { code: "23P01" } },
    new Error('conflicting key value violates exclusion constraint "appointments_no_overlapping_active_slots"'),
  ];

  for (const err of variants) {
    assert.equal(isScheduleConflictDatabaseError(err), true);
    const msg = getFriendlyErrorMessage(err, "Fallback genérico");
    assert.match(msg, /horário acabou de ser ocupado/i);
    assert.ok(!msg.includes("23P01"), "mensagem amigavel nao deve vazar SQLSTATE");
    assert.ok(!msg.includes("P2010"), "mensagem amigavel nao deve vazar codigo Prisma");
    assert.ok(!msg.includes("appointments_no_overlapping_active_slots"), "mensagem amigavel nao deve vazar nome da constraint");
  }

  assert.equal(isScheduleConflictDatabaseError(new Error("outro erro qualquer")), false);
  assert.equal(isScheduleConflictDatabaseError({ code: "P2002" }), false);
});

test("QA-06 (ajuste 1 - slot_taken com paymentIntentId nulo): nao pode apagar o hold nem cancelar o lead sem haver como estornar", async () => {
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(15, 14);
  const expiredHold = makeExpiredHold(slot.date);
  const competingActive: StoredAppointment = {
    ...makeExpiredHold(slot.date),
    id: EXISTING_APPT_ID,
    name: "Paciente B Ocupante",
    bookedByUserId: PATIENT_B_USER_ID,
    confirmationStatus: "PENDING",
    isPaid: false,
    paymentHoldExpiresAt: null,
    stripeCheckoutSessionId: null,
  };

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold, competingActive],
      enforceExclusionConstraint: false,
    },
    async ({ appointments, leads, refundCalls }) => {
      const payload = JSON.stringify({
        id: "evt_qa06_slot_taken_no_pi",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_qa06_expired_A",
            object: "checkout.session",
            mode: "payment",
            payment_status: "paid",
            payment_intent: null,
            metadata: {
              kind: "marketplace_booking",
              appointmentId: EXPIRED_APPT_ID,
              leadId: EXPIRED_LEAD_ID,
              professionalUserId: PROF_ID,
            },
          },
        },
      });
      const sig = Stripe.webhooks.generateTestHeaderString({
        payload,
        secret: TEST_WEBHOOK_SECRET,
      });

      const loggedErrors: string[] = [];
      const prevErr = console.error;
      console.error = (...args: unknown[]) => {
        loggedErrors.push(args.map((a) => String(a)).join(" "));
      };
      let res: Response;
      try {
        res = await POST(
          new Request("http://localhost:3000/api/stripe/webhook", {
            method: "POST",
            headers: { "content-type": "application/json", "stripe-signature": sig },
            body: payload,
          }),
        );
      } finally {
        console.error = prevErr;
      }

      assert.equal(res.status, 500, "slot_taken sem paymentIntentId deve responder 500 fail-closed");
      const bodyText = await res.text();
      const combinedLogs = `${bodyText}\n${loggedErrors.join("\n")}`;
      assert.ok(!combinedLogs.includes("cs_qa06_expired_A"), "log/resposta nao pode vazar session id");
      assert.ok(!combinedLogs.includes(EXPIRED_APPT_ID), "log/resposta nao pode vazar appointmentId");
      assert.ok(!combinedLogs.includes(EXPIRED_LEAD_ID), "log/resposta nao pode vazar leadId");
      assert.ok(!combinedLogs.includes(PROF_ID), "log/resposta nao pode vazar professionalUserId");

      assert.equal(refundCalls.length, 0, "sem paymentIntentId nao ha estorno possivel");
      assert.equal(
        appointments.some((a) => a.id === EXPIRED_APPT_ID),
        true,
        `hold pago nao pode ser apagado silenciosamente sem estorno (status HTTP=${res.status})`,
      );
      assert.equal(
        leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status,
        "PENDING_PAYMENT",
        "lead nao pode ser cancelado quando nao houve estorno",
      );
    },
  );
});

test("QA-06 (regressao QA-14b): apos 1A preservar o hold, proxima reserva apaga hold vencido e reenvio sem paymentIntentId cai em missing e responde 500 fail-closed", async () => {
  const { createAppointmentAction } = await import("../src/actions/appointments");
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(15, 16);
  const otherSlot = buildFutureSlot(16, 16);
  const expiredHold = makeExpiredHold(slot.date);
  const competingActive: StoredAppointment = {
    ...makeExpiredHold(slot.date),
    id: EXISTING_APPT_ID,
    name: "Paciente B Ocupante",
    bookedByUserId: PATIENT_B_USER_ID,
    confirmationStatus: "PENDING",
    isPaid: false,
    paymentHoldExpiresAt: null,
    stripeCheckoutSessionId: null,
  };

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold, competingActive],
      enforceExclusionConstraint: false,
    },
    async ({ appointments, leads, refundCalls }) => {
      const makeNoPiRequest = () => {
        const payload = JSON.stringify({
          id: "evt_qa06_slot_taken_no_pi_retry",
          object: "event",
          type: "checkout.session.completed",
          data: {
            object: {
              id: "cs_qa06_expired_A",
              object: "checkout.session",
              mode: "payment",
              payment_status: "paid",
              payment_intent: null,
              metadata: {
                kind: "marketplace_booking",
                appointmentId: EXPIRED_APPT_ID,
                leadId: EXPIRED_LEAD_ID,
                professionalUserId: PROF_ID,
              },
            },
          },
        });
        const sig = Stripe.webhooks.generateTestHeaderString({
          payload,
          secret: TEST_WEBHOOK_SECRET,
        });
        return new Request("http://localhost:3000/api/stripe/webhook", {
          method: "POST",
          headers: { "content-type": "application/json", "stripe-signature": sig },
          body: payload,
        });
      };

      // 1. Primeira tentativa: 1A preserva hold e responde 500
      const firstRes = await POST(makeNoPiRequest());
      assert.equal(firstRes.status, 500);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), true);

      // 2. Proxima reserva do mesmo psicologo (em outro horario) libera holds vencidos
      mockedSession = { user: { id: PROF_ID, email: "psico.pro@psiquia.test" } };
      const nextBooking = await createAppointmentAction({
        name: "Outro Paciente Dia Seguinte",
        dateFormatted: otherSlot.dateFormatted,
        hour: otherSlot.hour,
        durationMinutes: 60,
      });
      assert.equal(nextBooking.success, true);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), false, "hold vencido foi removido pela proxima reserva");
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "CANCELLED");

      // 3. Reenvio da Stripe agora encontra hold ausente (missing) com paymentIntentId nulo e retrieve nulo -> 500 fail-closed (QA-14b)
      const retryRes = await POST(makeNoPiRequest());
      assert.equal(retryRes.status, 500);
      assert.equal(refundCalls.length, 0);
    },
  );
});

test("QA-06 (ajuste 2a - already_paid manual): profissional marca isPaid manualmente antes do webhook -> 200 sem estorno e sem sobrescrever", async () => {
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(16, 10);
  const manuallyPaidAppt: StoredAppointment = {
    ...makeExpiredHold(slot.date),
    isPaid: true,
    confirmationStatus: "PENDING",
    confirmedAt: null,
    paymentHoldExpiresAt: null,
  };

  await withStatefulEnv(
    {
      initialAppointments: [manuallyPaidAppt],
      enforceExclusionConstraint: true,
    },
    async ({ appointments, leads, refundCalls, lockCalls }) => {
      const res = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_expired_A",
          paymentIntentId: "pi_qa06_manual_paid",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );

      assert.equal(res.status, 200);
      assert.equal(lockCalls.length, 1);
      assert.equal(refundCalls.length, 0, "NUNCA estornar automaticamente quando isPaid ja foi marcado manualmente");
      const current = appointments.find((a) => a.id === EXPIRED_APPT_ID);
      assert.ok(current);
      assert.equal(current.isPaid, true);
      assert.equal(current.confirmationStatus, "PENDING", "ramo already_paid nao deve sobrescrever o agendamento");
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "PENDING_PAYMENT");
    },
  );
});

test("QA-06 (ajuste 2b - already_paid reentrega): reentrega do mesmo checkout.session.completed apos confirmado cai em already_paid sem estorno nem alteracao", async () => {
  const { POST } = await import("../src/app/api/stripe/webhook/route");

  const slot = buildFutureSlot(17, 11);
  const expiredHold = makeExpiredHold(slot.date);

  await withStatefulEnv(
    {
      initialAppointments: [expiredHold],
      enforceExclusionConstraint: true,
    },
    async ({ appointments, leads, refundCalls, lockCalls }) => {
      const first = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_expired_A",
          paymentIntentId: "pi_qa06_confirm_once",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );
      assert.equal(first.status, 200);

      const confirmedAfterFirst = appointments.find((a) => a.id === EXPIRED_APPT_ID);
      assert.ok(confirmedAfterFirst);
      assert.equal(confirmedAfterFirst.confirmationStatus, "CONFIRMED");
      assert.equal(confirmedAfterFirst.isPaid, true);
      const firstConfirmedAt = confirmedAfterFirst.confirmedAt?.getTime();
      assert.ok(firstConfirmedAt);

      // Reentrega identica do mesmo evento
      const second = await POST(
        createSignedCompletedRequest({
          sessionId: "cs_qa06_expired_A",
          paymentIntentId: "pi_qa06_confirm_once",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        }),
      );
      assert.equal(second.status, 200);
      assert.equal(lockCalls.length, 2);
      assert.equal(refundCalls.length, 0, "reentrega de evento ja confirmado nao deve disparar estorno");

      const afterSecond = appointments.find((a) => a.id === EXPIRED_APPT_ID);
      assert.equal(afterSecond?.confirmedAt?.getTime(), firstConfirmedAt, "confirmedAt nao deve ser sobrescrito na reentrega");
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "PAID");
    },
  );
});
