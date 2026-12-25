import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "@/shared/database";
import {
  createAppointmentForUser,
  createAppointmentSeriesForUser,
  updateAppointmentForUser,
} from "@/modules/appointments/application/appointments-mutations.application";
import { updateAppointmentConfirmationStatusForUser } from "@/modules/integrations/application/whatsapp-automation.application";
import { createPublicBookingForUser } from "@/modules/booking/application/public-booking.application";
import { syncGoogleCalendarTwoWay } from "@/modules/integrations/application/google-calendar-sync.application";
import { syncGoogleCalendarNowForUser } from "@/modules/integrations/application/google-calendar.application";
import { encryptGoogleTokens } from "@/modules/integrations/infrastructure/google-calendar";

function makePrismaPg23P01Error() {
  return Object.assign(
    new Error(
      'Database error. Code: `23P01`. Message: `conflicting key value violates exclusion constraint "appointments_no_overlapping_active_slots"`',
    ),
    {
      name: "PrismaClientKnownRequestError",
      code: "P2039",
      meta: {
        driverAdapterError: {
          cause: {
            kind: "postgres",
            originalCode: "23P01",
            code: "23P01",
            originalMessage:
              'conflicting key value violates exclusion constraint "appointments_no_overlapping_active_slots"',
          },
        },
      },
    },
  );
}

const USER_ID = "11111111-1111-4111-8111-111111111111";
const APPT_ID = "22222222-2222-4222-8222-222222222222";
const PATIENT_ID = "33333333-3333-4333-8333-333333333333";

const BASE_SCHEDULE_CONFIG = {
  id: "cfg-1",
  userId: USER_ID,
  workStartMinutes: 8 * 60,
  workEndMinutes: 20 * 60,
  slotDurationMinutes: 60,
  workingDays: [0, 1, 2, 3, 4, 5, 6],
  bookingSlug: "dra-teste",
  bookingEnabled: true,
  clinicName: "Clínica Teste",
  professionalTitle: "Psicóloga",
  professionalRegistry: "06/123456",
  professionalCpf: null,
  defaultBookingPriceCents: 15000,
  bookingDescription: null,
  whatsappRemindersEnabled: false,
  whatsappLeadHours: 24,
  whatsappTemplateName: null,
  whatsappNeutralCopy: false,
  whatsappVideoCallsEnabled: false,
  defaultWhatsappCallLink: null,
  pixKey: null,
  pixReceiverName: null,
  pixCity: null,
  directoryListed: false,
  directoryListedAt: null,
  crpVerificationStatus: "VERIFIED",
  commissionOptIn: false,
  stripeConnectAccountId: null,
  stripeConnectChargesEnabled: false,
  stripeConnectPayoutsEnabled: false,
  user: {
    id: USER_ID,
    name: "Dra Teste",
    email: "teste@psiquia.test",
    role: "PROFESSIONAL",
    subscription: { plan: "PRO", status: "ACTIVE", currentPeriodEnd: null },
    blockedSlots: [],
  },
};

test("23P01: createAppointmentForUser retorna mensagem amigável PT-BR quando constraint de horário dispara", async () => {
  const origSub = prisma.subscription.findUnique;
  const origCfg = prisma.clinicScheduleConfig.findUnique;
  const origBlocks = prisma.blockedSlot.findMany;
  const origTx = prisma.$transaction;

  try {
    (prisma.subscription.findUnique as unknown) = async () => ({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: null });
    (prisma.clinicScheduleConfig.findUnique as unknown) = async () => BASE_SCHEDULE_CONFIG;
    (prisma.blockedSlot.findMany as unknown) = async () => [];
    (prisma.$transaction as unknown) = async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $executeRaw: async () => 1,
        appointment: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [],
          create: async () => {
            throw makePrismaPg23P01Error();
          },
        },
        patient: {
          findFirst: async () => ({ id: PATIENT_ID }),
          updateMany: async () => ({ count: 0 }),
        },
      };
      return fn(tx);
    };

    const result = await createAppointmentForUser({
      userId: USER_ID,
      isAdmin: false,
      data: {
        name: "Camila Souza",
        date: new Date("2026-12-28T13:00:00.000Z"),
        dateFormatted: "28/12/26",
        durationMinutes: 60,
        isPaid: false,
        priceCents: null,
        phone: null,
        notes: null,
        patientId: PATIENT_ID,
        usePackageCredit: false,
        whatsappCallLink: null,
      },
      hasExplicitDuration: true,
    });

    assert.equal(result.success, false);
    assert.match(result.message, /horário.*ocupado/i);
    assert.doesNotMatch(result.message, /23P01|P2039|P2010|appointments_no_overlapping/i);
  } finally {
    prisma.subscription.findUnique = origSub;
    prisma.clinicScheduleConfig.findUnique = origCfg;
    prisma.blockedSlot.findMany = origBlocks;
    prisma.$transaction = origTx;
  }
});

test("23P01: createAppointmentSeriesForUser faz rollback atômico sem gravação parcial quando uma ocorrência colide", async () => {
  const origSub = prisma.subscription.findUnique;
  const origCfg = prisma.clinicScheduleConfig.findUnique;
  const origBlocks = prisma.blockedSlot.findMany;
  const origPatient = prisma.patient.findFirst;
  const origTx = prisma.$transaction;

  let committedSeries = false;
  let committedAppointments = 0;

  try {
    (prisma.subscription.findUnique as unknown) = async () => ({ plan: "PRO", status: "ACTIVE", currentPeriodEnd: null });
    (prisma.clinicScheduleConfig.findUnique as unknown) = async () => BASE_SCHEDULE_CONFIG;
    (prisma.blockedSlot.findMany as unknown) = async () => [];
    (prisma.patient.findFirst as unknown) = async () => ({ id: PATIENT_ID });
    (prisma.$transaction as unknown) = async (fn: (tx: unknown) => Promise<unknown>) => {
      let stagedSeries = false;
      let stagedAppointments = 0;
      const tx = {
        $executeRaw: async () => 1,
        appointmentSeries: {
          create: async () => {
            stagedSeries = true;
            return { id: "series-1" };
          },
        },
        appointment: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [],
          create: async () => {
            stagedAppointments += 1;
            if (stagedAppointments === 2) {
              // Simulated DB rollback on error inside $transaction
              stagedSeries = false;
              stagedAppointments = 0;
              throw makePrismaPg23P01Error();
            }
            return { id: `appt-${stagedAppointments}` };
          },
        },
      };
      const out = await fn(tx);
      committedSeries = stagedSeries;
      committedAppointments = stagedAppointments;
      return out;
    };

    const result = await createAppointmentSeriesForUser({
      userId: USER_ID,
      isAdmin: false,
      data: {
        name: "Camila Souza",
        date: new Date("2026-12-28T13:00:00.000Z"),
        dateFormatted: "28/12/26",
        durationMinutes: 60,
        isPaid: false,
        priceCents: null,
        phone: null,
        notes: null,
        patientId: PATIENT_ID,
        usePackageCredit: false,
        whatsappCallLink: null,
        recurrence: { frequency: "WEEKLY", occurrences: 3 },
      },
      hasExplicitDuration: true,
    });

    assert.equal(result.success, false);
    assert.equal(committedSeries, false);
    assert.equal(committedAppointments, 0);
    assert.match(result.message, /horário.*ocupado/i);
  } finally {
    prisma.subscription.findUnique = origSub;
    prisma.clinicScheduleConfig.findUnique = origCfg;
    prisma.blockedSlot.findMany = origBlocks;
    prisma.patient.findFirst = origPatient;
    prisma.$transaction = origTx;
  }
});

test("23P01: updateAppointmentForUser (remarcação) retorna mensagem clara PT-BR quando horário está ocupado", async () => {
  const origFind = prisma.appointment.findFirst;
  const origCfg = prisma.clinicScheduleConfig.findUnique;
  const origBlocks = prisma.blockedSlot.findMany;
  const origTx = prisma.$transaction;

  try {
    (prisma.appointment.findFirst as unknown) = async () => ({
      id: APPT_ID,
      userId: USER_ID,
      patientId: PATIENT_ID,
      name: "Camila Souza",
      date: new Date("2026-12-28T13:00:00.000Z"),
      durationMinutes: 60,
      confirmationStatus: "PENDING",
      isPaid: false,
      paymentHoldExpiresAt: null,
    });
    (prisma.clinicScheduleConfig.findUnique as unknown) = async () => BASE_SCHEDULE_CONFIG;
    (prisma.blockedSlot.findMany as unknown) = async () => [];
    (prisma.$transaction as unknown) = async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $executeRaw: async () => 1,
        appointment: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [],
          update: async () => {
            throw makePrismaPg23P01Error();
          },
        },
      };
      return fn(tx);
    };

    const result = await updateAppointmentForUser({
      userId: USER_ID,
      id: APPT_ID,
      data: {
        name: "Camila Souza",
        date: new Date("2026-12-28T14:00:00.000Z"),
        dateFormatted: "28/12/26",
        durationMinutes: 60,
        isPaid: false,
        priceCents: null,
        phone: null,
        notes: null,
        patientId: PATIENT_ID,
        usePackageCredit: false,
        whatsappCallLink: null,
      },
      hasExplicitDuration: false,
      hasExplicitPatientId: false,
      hasExplicitWhatsappCallLink: false,
    });

    assert.equal(result.success, false);
    assert.match(result.message, /horário.*ocupado/i);
  } finally {
    prisma.appointment.findFirst = origFind;
    prisma.clinicScheduleConfig.findUnique = origCfg;
    prisma.blockedSlot.findMany = origBlocks;
    prisma.$transaction = origTx;
  }
});

test("23P01: updateAppointmentConfirmationStatusForUser (reativação de cancelado) retorna mensagem clara PT-BR", async () => {
  const origFind = prisma.appointment.findFirst;
  const origUpdate = prisma.appointment.update;

  try {
    (prisma.appointment.findFirst as unknown) = async () => ({
      id: APPT_ID,
      userId: USER_ID,
      confirmationStatus: "CANCELLED",
      isPaid: false,
      paymentHoldExpiresAt: null,
      googleEventId: null,
    });
    (prisma.appointment.update as unknown) = async () => {
      throw makePrismaPg23P01Error();
    };

    const result = await updateAppointmentConfirmationStatusForUser(USER_ID, APPT_ID, "CONFIRMED");
    assert.equal(result.success, false);
    assert.match(result.message, /horário.*ocupado/i);
  } finally {
    prisma.appointment.findFirst = origFind;
    prisma.appointment.update = origUpdate;
  }
});

test("23P01: createPublicBookingForUser retorna mensagem amigável quando constraint dispara", async () => {
  const origCfg = prisma.clinicScheduleConfig.findUnique;
  const origBlocks = prisma.blockedSlot.findMany;
  const origTx = prisma.$transaction;

  try {
    (prisma.clinicScheduleConfig.findUnique as unknown) = async () => BASE_SCHEDULE_CONFIG;
    (prisma.blockedSlot.findMany as unknown) = async () => [];
    (prisma.$transaction as unknown) = async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        $executeRaw: async () => 1,
        appointment: {
          updateMany: async () => ({ count: 0 }),
          findMany: async () => [],
          create: async () => {
            throw makePrismaPg23P01Error();
          },
        },
        patient: {
          findMany: async () => [],
          create: async () => ({ id: PATIENT_ID }),
        },
      };
      return fn(tx);
    };

    const out = await createPublicBookingForUser({
      bookingUserId: "44444444-4444-4444-8444-444444444444",
      bookingUserEmail: "paciente@psiquia.test",
      verifiedFullName: "Paciente Teste",
      data: {
        slug: "dra-teste",
        name: "Paciente Teste",
        cpf: "56789012303",
        phone: "11999999999",
        date: new Date("2026-12-28T13:00:00.000Z"),
        dateFormatted: "28/12/26",
        hour: 10,
        minute: 0,
        notes: null,
      },
    });

    assert.equal(out.result.success, false);
    assert.match(out.result.message, /horário.*ocupado/i);
  } finally {
    prisma.clinicScheduleConfig.findUnique = origCfg;
    prisma.blockedSlot.findMany = origBlocks;
    prisma.$transaction = origTx;
  }
});

test("Google Sync: syncGoogleCalendarNowForUser avisa em PT-BR quantos eventos e quais (data/hora UTC-3) foram ignorados por conflito", async () => {
  const origIntegration = prisma.googleCalendarIntegration.findUnique;
  const origIntegrationUpdate = prisma.googleCalendarIntegration.update;
  const origSub = prisma.subscription.findUnique;
  const origUser = prisma.user.findUnique;
  const origCfg = prisma.clinicScheduleConfig.findUnique;
  const origBlocks = prisma.blockedSlot.findMany;
  const origAppts = prisma.appointment.findMany;
  const origApptCreate = prisma.appointment.create;
  const origFetch = globalThis.fetch;
  const origEncKey = process.env.CLINICAL_NOTES_ENCRYPTION_KEY;

  try {
    process.env.CLINICAL_NOTES_ENCRYPTION_KEY = "a".repeat(64);
    (prisma.subscription.findUnique as unknown) = async () => ({
      plan: "ULTRA",
      status: "ACTIVE",
      currentPeriodEnd: null,
    });
    const enc = encryptGoogleTokens(USER_ID, "access-token", "refresh-token");
    (prisma.googleCalendarIntegration.findUnique as unknown) = async () => ({
      id: "gcal-1",
      userId: USER_ID,
      calendarId: "primary",
      ...enc,
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      syncEnabled: true,
      autoCreateMeetLinks: false,
      syncToken: null,
    });
    (prisma.googleCalendarIntegration.update as unknown) = async () => ({});
    (prisma.user.findUnique as unknown) = async () => ({ role: "PROFESSIONAL", email: "teste@psiquia.test" });
    (prisma.clinicScheduleConfig.findUnique as unknown) = async () => BASE_SCHEDULE_CONFIG;
    (prisma.blockedSlot.findMany as unknown) = async () => [];
    (prisma.appointment.findMany as unknown) = async () => [];
    (prisma.appointment.create as unknown) = async () => {
      throw makePrismaPg23P01Error();
    };
    (globalThis.fetch as unknown) = async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              id: "gcal-evt-1",
              summary: "Consulta Conflitante",
              start: { dateTime: "2026-12-28T10:00:00-03:00" },
              end: { dateTime: "2026-12-28T11:00:00-03:00" },
              status: "confirmed",
            },
          ],
          nextSyncToken: "next-tok-1",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const res = await syncGoogleCalendarNowForUser(USER_ID, false);
    assert.equal(res.success, true);
    assert.equal(res.data?.skippedCount, 1);
    assert.equal(res.data?.conflictSkipped?.length, 1);
    assert.match(res.message, /1 evento\(s\).*conflito/i);
    assert.match(res.message, /28\/12\/26/);
    assert.match(res.message, /10:00/);
  } finally {
    prisma.googleCalendarIntegration.findUnique = origIntegration;
    prisma.googleCalendarIntegration.update = origIntegrationUpdate;
    prisma.subscription.findUnique = origSub;
    prisma.user.findUnique = origUser;
    prisma.clinicScheduleConfig.findUnique = origCfg;
    prisma.blockedSlot.findMany = origBlocks;
    prisma.appointment.findMany = origAppts;
    prisma.appointment.create = origApptCreate;
    globalThis.fetch = origFetch;
    if (origEncKey === undefined) delete process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
    else process.env.CLINICAL_NOTES_ENCRYPTION_KEY = origEncKey;
  }
});
