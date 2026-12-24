import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

let mockedSession: { user?: { id?: string; email?: string; name?: string } } | null = null;
let mockedCookies: Record<string, string> = {};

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
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
      cookies: async () => ({
        get: (name: string) =>
          name in mockedCookies ? { name, value: mockedCookies[name] } : undefined,
      }),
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
  return origLoad.call(this, request, parent, isMain);
};

import { prisma } from "@/shared/database/prisma";
import { encryptGoogleTokens } from "@/modules/integrations/infrastructure/google-calendar";
import {
  pushAppointmentToGoogleCalendar,
  syncGoogleCalendarTwoWay,
} from "@/modules/integrations/application/google-calendar-sync.application";
import { dispatchDueWhatsAppReminders } from "@/modules/integrations/application/whatsapp-dispatcher.application";
import { POST as googleSyncCronPost } from "../src/app/api/cron/google-sync/route";

const googleConnectRoutePromise = import("../src/app/api/integrations/google/connect/route");
const receiptPdfRoutePromise = import("../src/app/api/receipts/[appointmentId]/route");
const documentPdfRoutePromise = import("../src/app/api/documents/[documentId]/pdf/route");
const billingActionsPromise = import("../src/actions/billing");
const billingSummaryPromise = import("../src/modules/billing/application/billing-summary.application");
const appointmentsActionsPromise = import("../src/actions/appointments");
const integrationsActionsPromise = import("../src/actions/integrations");
const clinicalNotesActionsPromise = import("../src/actions/clinical-notes");
const clinicalDocumentsActionsPromise = import("../src/actions/clinical-documents");
const bookingActionsPromise = import("../src/actions/booking");

const TEST_CRYPTO_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_OAUTH_STATE_SECRET = "admin_plan_test_oauth_state_secret";
const TEST_CRON_SECRET = "admin_plan_test_cron_secret";
const TEST_GOOGLE_CLIENT_ID = "admin-plan-test-google-client-id";
const TEST_GOOGLE_CLIENT_SECRET = "admin-plan-test-google-client-secret";

const ADMIN_ROLE_ID = "00000000-0000-4000-8000-000000001001";
const ADMIN_EMAIL_ID = "00000000-0000-4000-8000-000000001002";
const FREE_USER_ID = "00000000-0000-4000-8000-000000001003";
const PRO_USER_ID = "00000000-0000-4000-8000-000000001004";
const PATIENT_ID = "00000000-0000-4000-8000-000000001010";
const APPT_ID = "00000000-0000-4000-8000-000000001020";
const DOC_ID = "00000000-0000-4000-8000-000000001030";

interface StoredUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: "ADMIN" | "PROFESSIONAL" | "PATIENT";
  cpf: string | null;
  scheduleConfig: {
    crpCode: string | null;
    professionalRegistry: string | null;
    crpVerificationStatus: string | null;
    clinicName?: string | null;
    professionalTitle?: string | null;
    professionalCpf?: string | null;
  } | null;
}

interface StoredSubscription {
  userId: string;
  plan: string;
  status: string;
  interval?: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd?: boolean;
  stripeCustomerId?: string;
}

interface StoredGoogleIntegration {
  id: string;
  userId: string;
  googleAccountEmail: string;
  calendarId: string;
  encryptedAccessToken: string;
  accessTokenIv: string;
  accessTokenAuthTag: string;
  encryptedRefreshToken: string;
  refreshTokenIv: string;
  refreshTokenAuthTag: string;
  tokenExpiresAt: Date;
  syncEnabled: boolean;
  autoCreateMeetLinks: boolean;
  syncToken: string | null;
  lastSyncedAt: Date | null;
  lastSyncError: string | null;
}

interface StoredAppointment {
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
  confirmedAt: Date | null;
  reminderSentAt: Date | null;
  googleEventId: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  patientId: string | null;
  seriesId: string | null;
  paymentHoldExpiresAt: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface StoredScheduleConfig {
  id: string;
  userId: string;
  workStartMinutes: number;
  workEndMinutes: number;
  slotDurationMinutes: number;
  workingDays: number[];
  bookingEnabled: boolean;
  bookingSlug: string | null;
  clinicName: string | null;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  defaultBookingPriceCents: number | null;
  bookingDescription: string | null;
  pixKey: string | null;
  pixReceiverName: string | null;
  pixCity: string | null;
  whatsappRemindersEnabled: boolean;
  whatsappLeadHours: number;
  whatsappTemplateName: string | null;
  whatsappNeutralCopy: boolean;
  whatsappVideoCallsEnabled: boolean;
  defaultWhatsappCallLink: string | null;
  crpCode: string | null;
  crpVerificationStatus: string | null;
  updated_at: Date;
}

function makeIntegration(userId: string): StoredGoogleIntegration {
  const enc = encryptGoogleTokens(userId, `access-${userId}`, `refresh-${userId}`);
  return {
    id: `gint-${userId.slice(-4)}`,
    userId,
    googleAccountEmail: `cal-${userId.slice(-4)}@example.com`,
    calendarId: "primary",
    ...enc,
    tokenExpiresAt: new Date(Date.now() + 60 * 60_000),
    syncEnabled: true,
    autoCreateMeetLinks: true,
    syncToken: null,
    lastSyncedAt: new Date(Date.now() - 2 * 60 * 60_000),
    lastSyncError: null,
  };
}

function makeScheduleConfig(userId: string, overrides: Partial<StoredScheduleConfig> = {}): StoredScheduleConfig {
  return {
    id: `cfg-${userId.slice(-4)}`,
    userId,
    workStartMinutes: 480,
    workEndMinutes: 1200,
    slotDurationMinutes: 60,
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    bookingEnabled: false,
    bookingSlug: null,
    clinicName: "Clínica QA",
    professionalTitle: "Psicólogo(a)",
    professionalRegistry: "06/123456",
    professionalCpf: "52998224725",
    defaultBookingPriceCents: 20000,
    bookingDescription: null,
    pixKey: null,
    pixReceiverName: null,
    pixCity: null,
    whatsappRemindersEnabled: true,
    whatsappLeadHours: 24,
    whatsappTemplateName: null,
    whatsappNeutralCopy: false,
    whatsappVideoCallsEnabled: false,
    defaultWhatsappCallLink: null,
    crpCode: "06/123456",
    crpVerificationStatus: "VERIFIED",
    updated_at: new Date(),
    ...overrides,
  };
}

function makeAppointment(id: string, userId: string, overrides: Partial<StoredAppointment> = {}): StoredAppointment {
  const now = new Date();
  return {
    id,
    userId,
    name: "Paciente Teste",
    date: new Date(Date.now() + 2 * 60 * 60_000),
    durationMinutes: 60,
    isPaid: true,
    priceCents: 20000,
    phone: "5511999990000",
    notes: null,
    confirmationStatus: "PENDING",
    confirmedAt: null,
    reminderSentAt: null,
    googleEventId: null,
    meetLink: null,
    whatsappCallLink: null,
    patientId: PATIENT_ID,
    seriesId: null,
    paymentHoldExpiresAt: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function matchesSubscriptionFilter(
  sub: StoredSubscription | undefined,
  filter: Record<string, unknown> | undefined,
): boolean {
  if (!filter) return true;
  if (!sub) return false;
  if (typeof filter.plan === "string" && sub.plan !== filter.plan) return false;
  if (typeof filter.status === "string" && sub.status !== filter.status) return false;
  if (
    typeof filter.status === "object" &&
    filter.status !== null &&
    "in" in filter.status &&
    Array.isArray((filter.status as { in: unknown[] }).in)
  ) {
    if (!(filter.status as { in: unknown[] }).in.includes(sub.status)) return false;
  }
  if ("currentPeriodEnd" in filter) {
    const cpe = filter.currentPeriodEnd;
    if (cpe === null && sub.currentPeriodEnd !== null) return false;
    if (
      typeof cpe === "object" &&
      cpe !== null &&
      "gte" in cpe &&
      (cpe as { gte?: unknown }).gte instanceof Date
    ) {
      const cutoff = (cpe as { gte: Date }).gte;
      if (!sub.currentPeriodEnd || sub.currentPeriodEnd.getTime() < cutoff.getTime()) return false;
    }
  }
  if (Array.isArray(filter.OR)) {
    const anySubOr = (filter.OR as Array<Record<string, unknown>>).some((subClause) =>
      matchesSubscriptionFilter(sub, subClause),
    );
    if (!anySubOr) return false;
  }
  return true;
}

function matchesUserFilter(
  u: StoredUser | undefined,
  sub: StoredSubscription | undefined,
  userFilter: Record<string, unknown> | undefined,
): boolean {
  if (!userFilter) return true;
  if (typeof userFilter.role === "string" && u?.role !== userFilter.role) return false;
  if (typeof userFilter.email === "object" && userFilter.email !== null && "in" in userFilter.email) {
    const emailFilter = userFilter.email as { in: string[]; mode?: string };
    const candidate = u?.email ?? "";
    const matched =
      emailFilter.mode === "insensitive"
        ? emailFilter.in.some((e) => e.toLowerCase() === candidate.toLowerCase())
        : emailFilter.in.includes(candidate);
    if (!matched) return false;
  }
  if (
    typeof userFilter.subscription === "object" &&
    userFilter.subscription !== null &&
    !matchesSubscriptionFilter(sub, userFilter.subscription as Record<string, unknown>)
  ) {
    return false;
  }
  if (Array.isArray(userFilter.OR)) {
    const matchesAny = (userFilter.OR as Array<Record<string, unknown>>).some((clause) =>
      matchesUserFilter(u, sub, clause),
    );
    if (!matchesAny) return false;
  }
  return true;
}

function matchesIntegrationWhere(
  g: StoredGoogleIntegration,
  users: StoredUser[],
  subscriptions: StoredSubscription[],
  where: Record<string, unknown> | undefined,
): boolean {
  if (!where) return true;
  if (typeof where.syncEnabled === "boolean" && g.syncEnabled !== where.syncEnabled) return false;
  const u = users.find((user) => user.id === g.userId);
  const sub = subscriptions.find((s) => s.userId === g.userId);
  if (
    typeof where.user === "object" &&
    where.user !== null &&
    !matchesUserFilter(u, sub, where.user as Record<string, unknown>)
  ) {
    return false;
  }
  if (typeof where.NOT === "object" && where.NOT !== null) {
    if (matchesIntegrationWhere(g, users, subscriptions, where.NOT as Record<string, unknown>)) {
      return false;
    }
  }
  return true;
}

interface HarnessState {
  users: StoredUser[];
  subscriptions: StoredSubscription[];
  integrations: StoredGoogleIntegration[];
  appointments: StoredAppointment[];
  scheduleConfigs: StoredScheduleConfig[];
  appointmentCountByUser: Record<string, number>;
  googleApiCalls: Array<{ method: string; url: string }>;
}

async function withHarness(
  buildInitial: () => Partial<HarnessState>,
  fn: (state: HarnessState) => Promise<void>,
): Promise<void> {
  const prevEnv = {
    CLINICAL_NOTES_ENCRYPTION_KEY: process.env.CLINICAL_NOTES_ENCRYPTION_KEY,
    GOOGLE_OAUTH_STATE_SECRET: process.env.GOOGLE_OAUTH_STATE_SECRET,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    ADMIN_EMAILS: process.env.ADMIN_EMAILS,
    WHATSAPP_CLOUD_API_TOKEN: process.env.WHATSAPP_CLOUD_API_TOKEN,
    WHATSAPP_PHONE_NUMBER_ID: process.env.WHATSAPP_PHONE_NUMBER_ID,
  };

  process.env.CLINICAL_NOTES_ENCRYPTION_KEY = TEST_CRYPTO_KEY;
  process.env.GOOGLE_OAUTH_STATE_SECRET = TEST_OAUTH_STATE_SECRET;
  process.env.NEXTAUTH_SECRET = TEST_OAUTH_STATE_SECRET;
  process.env.CRON_SECRET = TEST_CRON_SECRET;
  process.env.GOOGLE_CLIENT_ID = TEST_GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_SECRET = TEST_GOOGLE_CLIENT_SECRET;
  process.env.NEXT_PUBLIC_APP_URL = "https://qa.psiquia.test";
  process.env.ADMIN_EMAILS = "admin.email@psiquia.test";
  delete process.env.WHATSAPP_CLOUD_API_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;

  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);
  const defaultUsers: StoredUser[] = [
    {
      id: ADMIN_ROLE_ID,
      name: "Admin por Cargo",
      email: "admin.role@psiquia.test",
      image: null,
      role: "ADMIN",
      cpf: "52998224725",
      scheduleConfig: {
        crpCode: null,
        professionalRegistry: null,
        crpVerificationStatus: null,
        clinicName: "Clínica Admin Cargo",
        professionalTitle: "Admin",
        professionalCpf: "52998224725",
      },
    },
    {
      id: ADMIN_EMAIL_ID,
      name: "Admin por Email",
      email: "admin.email@psiquia.test",
      image: null,
      role: "PROFESSIONAL",
      cpf: "52998224725",
      scheduleConfig: {
        crpCode: null,
        professionalRegistry: null,
        crpVerificationStatus: null,
        clinicName: "Clínica Admin Email",
        professionalTitle: "Admin",
        professionalCpf: "52998224725",
      },
    },
    {
      id: FREE_USER_ID,
      name: "Psicólogo Free",
      email: "free@psiquia.test",
      image: null,
      role: "PROFESSIONAL",
      cpf: "52998224725",
      scheduleConfig: {
        crpCode: "06/200002",
        professionalRegistry: "CRP 06/200002",
        crpVerificationStatus: "VERIFIED",
        clinicName: "Clínica Free",
        professionalTitle: "Psicólogo",
        professionalCpf: "52998224725",
      },
    },
    {
      id: PRO_USER_ID,
      name: "Psicólogo Pro",
      email: "pro@psiquia.test",
      image: null,
      role: "PROFESSIONAL",
      cpf: "52998224725",
      scheduleConfig: {
        crpCode: "06/300003",
        professionalRegistry: "06/300003",
        crpVerificationStatus: "VERIFIED",
        clinicName: "Clínica Pro",
        professionalTitle: "Psicólogo",
        professionalCpf: "52998224725",
      },
    },
  ];

  const initial = buildInitial();
  const state: HarnessState = {
    users: initial.users ?? defaultUsers,
    subscriptions: initial.subscriptions ?? [
      { userId: PRO_USER_ID, plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd },
    ],
    integrations: initial.integrations ?? [],
    appointments: initial.appointments ?? [],
    scheduleConfigs: initial.scheduleConfigs ?? [],
    appointmentCountByUser: initial.appointmentCountByUser ?? {},
    googleApiCalls: [],
  };

  const prismaRecord = prisma as unknown as Record<string, unknown>;
  const origModels = {
    user: prismaRecord.user,
    subscription: prismaRecord.subscription,
    googleCalendarIntegration: prismaRecord.googleCalendarIntegration,
    appointment: prismaRecord.appointment,
    appointmentSeries: prismaRecord.appointmentSeries,
    patient: prismaRecord.patient,
    clinicScheduleConfig: prismaRecord.clinicScheduleConfig,
    blockedSlot: prismaRecord.blockedSlot,
    clinicalNote: prismaRecord.clinicalNote,
    clinicalDocument: prismaRecord.clinicalDocument,
    whatsAppReminderLog: prismaRecord.whatsAppReminderLog,
    $transaction: prismaRecord.$transaction,
    $executeRaw: prismaRecord.$executeRaw,
  };

  const origFetch = globalThis.fetch;

  const txProxy = {
    $executeRaw: async () => 1,
    appointment: {
      count: async (args: { where: { userId: string } }) => {
        if (args.where.userId in state.appointmentCountByUser) {
          return state.appointmentCountByUser[args.where.userId];
        }
        return state.appointments.filter((a) => a.userId === args.where.userId).length;
      },
      findMany: async (args: { where: { userId: string } }) =>
        state.appointments.filter((a) => a.userId === args.where.userId),
      deleteMany: async () => ({ count: 0 }),
      create: async (args: { data: Record<string, unknown> }) => {
        const created = makeAppointment(
          `00000000-0000-4000-8000-${String(state.appointments.length + 1).padStart(12, "0")}`,
          String(args.data.userId),
          {
            name: String(args.data.name ?? "Paciente"),
            date: args.data.date instanceof Date ? args.data.date : new Date(),
            durationMinutes: Number(args.data.durationMinutes ?? 60),
            isPaid: Boolean(args.data.isPaid),
            priceCents: typeof args.data.priceCents === "number" ? args.data.priceCents : null,
            phone: typeof args.data.phone === "string" ? args.data.phone : null,
          },
        );
        state.appointments.push(created);
        return created;
      },
    },
    appointmentSeries: {
      create: async (args: { data: Record<string, unknown> }) => ({
        id: "00000000-0000-4000-8000-000000009999",
        ...args.data,
      }),
    },
    patient: {
      findFirst: async () => ({ id: PATIENT_ID, name: "Paciente Teste", phone: "5511999990000", cpf: "56789012303", email: "pac@test.com" }),
      findMany: async () => [],
      create: async () => ({ id: PATIENT_ID }),
      updateMany: async () => ({ count: 0 }),
    },
  };

  prismaRecord.$transaction = async (callback: (tx: typeof txProxy) => Promise<unknown>) =>
    callback(txProxy);
  prismaRecord.$executeRaw = async () => 1;

  prismaRecord.user = {
    findUnique: async (args: { where: { id?: string; email?: string } }) => {
      if (args.where.id) return state.users.find((u) => u.id === args.where.id) ?? null;
      if (args.where.email) {
        return state.users.find((u) => u.email.toLowerCase() === args.where.email?.toLowerCase()) ?? null;
      }
      return null;
    },
  };

  prismaRecord.subscription = {
    findUnique: async (args: { where: { userId?: string } }) =>
      state.subscriptions.find((s) => s.userId === args.where.userId) ?? null,
  };

  prismaRecord.googleCalendarIntegration = {
    findUnique: async (args: { where: { userId?: string } }) =>
      state.integrations.find((g) => g.userId === args.where.userId) ?? null,
    findMany: async (args?: { where?: Record<string, unknown>; take?: number }) => {
      const matched = state.integrations.filter((g) =>
        matchesIntegrationWhere(g, state.users, state.subscriptions, args?.where),
      );
      const sliced = typeof args?.take === "number" ? matched.slice(0, args.take) : matched;
      return sliced.map((g) => {
        const u = state.users.find((user) => user.id === g.userId);
        const sub = state.subscriptions.find((s) => s.userId === g.userId) ?? null;
        return {
          ...g,
          user: {
            role: u?.role ?? "PROFESSIONAL",
            email: u?.email ?? "unknown@psiquia.test",
            subscription: sub,
          },
        };
      });
    },
    count: async (args?: { where?: Record<string, unknown> }) =>
      state.integrations.filter((g) =>
        matchesIntegrationWhere(g, state.users, state.subscriptions, args?.where),
      ).length,
    update: async (args: { where: { id?: string; userId?: string }; data: Partial<StoredGoogleIntegration> }) => {
      const found = state.integrations.find(
        (g) => (args.where.id && g.id === args.where.id) || (args.where.userId && g.userId === args.where.userId),
      );
      if (!found) throw new Error("Integration not found");
      Object.assign(found, args.data);
      return found;
    },
  };

  prismaRecord.appointment = {
    count: async (args: { where: { userId: string } }) => {
      if (args.where.userId in state.appointmentCountByUser) {
        return state.appointmentCountByUser[args.where.userId];
      }
      return state.appointments.filter((a) => a.userId === args.where.userId).length;
    },
    findFirst: async (args: { where: { id?: string; userId?: string } }) => {
      const found =
        state.appointments.find(
          (a) =>
            (!args.where.id || a.id === args.where.id) &&
            (!args.where.userId || a.userId === args.where.userId),
        ) ?? null;
      return found ? { ...found, patient: { cpf: "56789012303", email: "pac@test.com" } } : null;
    },
    findUnique: async (args: { where: { id?: string } }) =>
      state.appointments.find((a) => a.id === args.where.id) ?? null,
    findMany: async (args?: { where?: { userId?: string } }) => {
      const rows = args?.where?.userId
        ? state.appointments.filter((a) => a.userId === args.where?.userId)
        : state.appointments;
      return rows.map((a) => ({ ...a, patient: { phone: a.phone } }));
    },
    update: async (args: { where: { id: string }; data: Partial<StoredAppointment> }) => {
      const found = state.appointments.find((a) => a.id === args.where.id);
      if (!found) throw new Error("Appointment not found");
      Object.assign(found, args.data);
      return found;
    },
    updateMany: async () => ({ count: 0 }),
  };

  prismaRecord.patient = {
    findFirst: async () => ({ id: PATIENT_ID, email: "pac@test.com", phone: "5511999990000" }),
  };

  prismaRecord.clinicScheduleConfig = {
    findUnique: async (args: { where: { userId?: string } }) =>
      state.scheduleConfigs.find((c) => c.userId === args.where.userId) ?? null,
    findMany: async (args?: { where?: { userId?: string; whatsappRemindersEnabled?: boolean } }) =>
      state.scheduleConfigs
        .filter((c) => {
          if (args?.where?.userId && c.userId !== args.where.userId) return false;
          if (args?.where?.whatsappRemindersEnabled && !c.whatsappRemindersEnabled) return false;
          return true;
        })
        .map((c) => {
          const u = state.users.find((user) => user.id === c.userId);
          const sub = state.subscriptions.find((s) => s.userId === c.userId) ?? null;
          return {
            ...c,
            user: {
              role: u?.role ?? "PROFESSIONAL",
              email: u?.email ?? "unknown@psiquia.test",
              subscription: sub,
            },
          };
        }),
    upsert: async (args: { where: { userId: string }; create: Partial<StoredScheduleConfig>; update: Partial<StoredScheduleConfig> }) => {
      const existing = state.scheduleConfigs.find((c) => c.userId === args.where.userId);
      if (existing) {
        Object.assign(existing, args.update);
        return existing;
      }
      const created = makeScheduleConfig(args.where.userId, args.create);
      state.scheduleConfigs.push(created);
      return created;
    },
  };

  prismaRecord.blockedSlot = {
    findMany: async () => [],
  };

  prismaRecord.clinicalNote = {
    findMany: async () => [],
  };

  prismaRecord.clinicalDocument = {
    findMany: async () => [],
    findFirst: async () => null,
  };

  prismaRecord.whatsAppReminderLog = {
    findMany: async () => [],
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.startsWith("https://www.googleapis.com/calendar/v3/")) {
      state.googleApiCalls.push({ method, url });
      if (method === "POST") {
        return new Response(
          JSON.stringify({
            id: "g-evt-admin-created",
            hangoutLink: "https://meet.google.com/adm-test-meet",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (method === "GET") {
        return new Response(
          JSON.stringify({ items: [], nextSyncToken: "sync-tok-admin" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
    }
    throw new Error(`Unexpected fetch: ${method} ${url}`);
  }) as typeof fetch;

  try {
    await fn(state);
  } finally {
    mockedSession = null;
    mockedCookies = {};
    globalThis.fetch = origFetch;
    Object.assign(prismaRecord, origModels);
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  }
}

test("Admin por cargo e por e-mail sem assinatura usa pushAppointmentToGoogleCalendar; nao-admin Pro continua bloqueado", async () => {
  await withHarness(
    () => ({
      integrations: [
        makeIntegration(ADMIN_ROLE_ID),
        makeIntegration(ADMIN_EMAIL_ID),
        makeIntegration(PRO_USER_ID),
      ],
      appointments: [
        makeAppointment(APPT_ID, ADMIN_ROLE_ID),
        makeAppointment("00000000-0000-4000-8000-000000001021", ADMIN_EMAIL_ID),
        makeAppointment("00000000-0000-4000-8000-000000001022", PRO_USER_ID),
      ],
    }),
    async (state) => {
      const roleRes = await pushAppointmentToGoogleCalendar(ADMIN_ROLE_ID, state.appointments[0]);
      assert.equal(roleRes.googleEventId, "g-evt-admin-created");
      assert.equal(roleRes.meetLink, "https://meet.google.com/adm-test-meet");

      const emailRes = await pushAppointmentToGoogleCalendar(ADMIN_EMAIL_ID, state.appointments[1]);
      assert.equal(emailRes.googleEventId, "g-evt-admin-created");
      assert.equal(emailRes.meetLink, "https://meet.google.com/adm-test-meet");

      const callsBeforePro = state.googleApiCalls.length;
      const proRes = await pushAppointmentToGoogleCalendar(PRO_USER_ID, state.appointments[2]);
      assert.equal(proRes.googleEventId, null);
      assert.equal(proRes.meetLink, null);
      assert.equal(state.googleApiCalls.length, callsBeforePro);
    },
  );
});

test("Admin por cargo e por e-mail sem assinatura usa syncGoogleCalendarTwoWay, syncGoogleCalendarNowAction e generateAppointmentMeetLinkAction; nao-admin Pro continua bloqueado", async () => {
  await withHarness(
    () => ({
      integrations: [
        makeIntegration(ADMIN_ROLE_ID),
        makeIntegration(ADMIN_EMAIL_ID),
        makeIntegration(PRO_USER_ID),
      ],
      appointments: [
        makeAppointment(APPT_ID, ADMIN_ROLE_ID),
        makeAppointment("00000000-0000-4000-8000-000000001021", ADMIN_EMAIL_ID),
        makeAppointment("00000000-0000-4000-8000-000000001022", PRO_USER_ID),
      ],
    }),
    async (state) => {
      const { syncGoogleCalendarNowAction } = await integrationsActionsPromise;
      const { generateAppointmentMeetLinkAction } = await appointmentsActionsPromise;
      // Admin por cargo
      mockedSession = { user: { id: ADMIN_ROLE_ID, email: "admin.role@psiquia.test" } };
      const syncRole = await syncGoogleCalendarNowAction();
      assert.equal(syncRole.success, true, syncRole.message);

      const meetRole = await generateAppointmentMeetLinkAction(APPT_ID);
      assert.equal(meetRole.success, true, meetRole.message);
      assert.equal(meetRole.data?.meetLink, "https://meet.google.com/adm-test-meet");

      // Admin por e-mail
      mockedSession = { user: { id: ADMIN_EMAIL_ID, email: "admin.email@psiquia.test" } };
      const syncEmail = await syncGoogleCalendarNowAction();
      assert.equal(syncEmail.success, true, syncEmail.message);

      const meetEmail = await generateAppointmentMeetLinkAction("00000000-0000-4000-8000-000000001021");
      assert.equal(meetEmail.success, true, meetEmail.message);
      assert.equal(meetEmail.data?.meetLink, "https://meet.google.com/adm-test-meet");

      // Não-admin Pro continua bloqueado
      mockedSession = { user: { id: PRO_USER_ID, email: "pro@psiquia.test" } };
      const syncPro = await syncGoogleCalendarNowAction();
      assert.equal(syncPro.success, false);
      assert.match(syncPro.message, /Ultra/i);

      await assert.rejects(() => syncGoogleCalendarTwoWay(PRO_USER_ID), /Ultra/i);

      const meetPro = await generateAppointmentMeetLinkAction("00000000-0000-4000-8000-000000001022");
      assert.equal(meetPro.success, false);
      assert.match(meetPro.message, /Ultra/i);

      assert.ok(state.googleApiCalls.length >= 2);
    },
  );
});

test("Cron /api/cron/google-sync sincroniza Admin por cargo e Admin por e-mail sem assinatura e pula nao-admin Pro", async () => {
  await withHarness(
    () => ({
      integrations: [
        makeIntegration(ADMIN_ROLE_ID),
        makeIntegration(ADMIN_EMAIL_ID),
        makeIntegration(PRO_USER_ID),
      ],
    }),
    async () => {
      const req = new Request("https://qa.psiquia.test/api/cron/google-sync", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      });
      const res = await googleSyncCronPost(req);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { ok: boolean; syncedAccounts: number; failedAccounts: number };
      assert.equal(body.ok, true);
      assert.equal(body.syncedAccounts, 2);
      assert.equal(body.failedAccounts, 0);
    },
  );
});

test("Admin por cargo e por e-mail sem assinatura tem acesso completo as demais features de plano (limite 25, series, billing, prontuario, documentos, recibo, link publico, WhatsApp, Google OAuth); nao-admin sem plano continua bloqueado", async () => {
  await withHarness(
    () => ({
      appointmentCountByUser: {
        [ADMIN_ROLE_ID]: 30,
        [ADMIN_EMAIL_ID]: 30,
        [FREE_USER_ID]: 25,
      },
      integrations: [
        makeIntegration(ADMIN_ROLE_ID),
        makeIntegration(ADMIN_EMAIL_ID),
        makeIntegration(PRO_USER_ID),
      ],
      scheduleConfigs: [
        makeScheduleConfig(ADMIN_ROLE_ID, { whatsappRemindersEnabled: true }),
        makeScheduleConfig(ADMIN_EMAIL_ID, { whatsappRemindersEnabled: true }),
        makeScheduleConfig(PRO_USER_ID, { whatsappRemindersEnabled: true }),
      ],
      appointments: [
        makeAppointment(APPT_ID, ADMIN_ROLE_ID, { isPaid: true, priceCents: 20000 }),
        makeAppointment("00000000-0000-4000-8000-000000001021", ADMIN_EMAIL_ID, { isPaid: true, priceCents: 20000 }),
        makeAppointment("00000000-0000-4000-8000-000000001022", FREE_USER_ID, { isPaid: true, priceCents: 20000 }),
      ],
    }),
    async () => {
      const { getBillingSummaryForUserId } = await billingSummaryPromise;
      const { createAppointmentAction, createAppointmentSeriesAction } = await appointmentsActionsPromise;
      const { getClinicalNotesForPatientAction } = await clinicalNotesActionsPromise;
      const { listClinicalDocumentsForPatientAction } = await clinicalDocumentsActionsPromise;
      const { updateBookingAndFiscalProfileAction } = await bookingActionsPromise;
      const { updateWhatsAppAutomationSettingsAction, updateGoogleCalendarSettingsAction } =
        await integrationsActionsPromise;
      const { GET: googleConnectGet } = await googleConnectRoutePromise;
      const { GET: receiptPdfGet } = await receiptPdfRoutePromise;
      const { GET: documentPdfGet } = await documentPdfRoutePromise;
      // 1. Billing summary
      const roleBilling = await getBillingSummaryForUserId(ADMIN_ROLE_ID);
      assert.equal(roleBilling.plan, "ULTRA");
      assert.equal(roleBilling.isPro, true);
      assert.equal(roleBilling.isUltra, true);
      assert.equal(roleBilling.appointmentLimit, null);
      assert.equal(roleBilling.canCreateAppointment, true);
      assert.equal(roleBilling.canUseAssistant, true);
      assert.equal(roleBilling.canUseAutomations, true);

      const emailBilling = await getBillingSummaryForUserId(ADMIN_EMAIL_ID);
      assert.equal(emailBilling.plan, "ULTRA");
      assert.equal(emailBilling.isPro, true);
      assert.equal(emailBilling.isUltra, true);
      assert.equal(emailBilling.appointmentLimit, null);
      assert.equal(emailBilling.canCreateAppointment, true);

      const freeBilling = await getBillingSummaryForUserId(FREE_USER_ID);
      assert.equal(freeBilling.plan, "FREE");
      assert.equal(freeBilling.isPro, false);
      assert.equal(freeBilling.isUltra, false);
      assert.equal(freeBilling.appointmentLimit, 25);
      assert.equal(freeBilling.canCreateAppointment, false);

      // 2. Limite de 25 agendamentos + séries recorrentes
      for (const admin of [
        { id: ADMIN_ROLE_ID, email: "admin.role@psiquia.test" },
        { id: ADMIN_EMAIL_ID, email: "admin.email@psiquia.test" },
      ]) {
        mockedSession = { user: admin };
        const single = await createAppointmentAction({
          name: "Paciente Admin",
          dateFormatted: "28/12/26",
          hour: 10,
          minute: 0,
        });
        assert.equal(single.success, true, single.message);

        const series = await createAppointmentSeriesAction({
          name: "Paciente Serie Admin",
          dateFormatted: "29/12/26",
          hour: 11,
          minute: 0,
          recurrence: { frequency: "WEEKLY", occurrences: 2 },
        });
        assert.equal(series.success, true, series.message);

        // Prontuário criptografado
        const notes = await getClinicalNotesForPatientAction(PATIENT_ID);
        assert.equal(notes.success, true, notes.message);

        // Documentos CFP
        const docs = await listClinicalDocumentsForPatientAction(PATIENT_ID);
        assert.equal(docs.success, true, docs.message);

        // Link público de agendamento
        const bookingSave = await updateBookingAndFiscalProfileAction({
          bookingEnabled: true,
          bookingSlug: `admin-slug-${admin.id.slice(-4)}`,
          clinicName: "Clínica Admin",
          professionalTitle: "Psicólogo",
          professionalRegistry: "CRP 06/123456",
          professionalCpf: "52998224725",
          defaultBookingPriceCents: 20000,
          bookingDescription: null,
        });
        assert.equal(bookingSave.success, true, bookingSave.message);

        // WhatsApp automação + Google Calendar settings
        const waSave = await updateWhatsAppAutomationSettingsAction({
          whatsappRemindersEnabled: true,
          whatsappLeadHours: 24,
        });
        assert.equal(waSave.success, true, waSave.message);

        const gcalSave = await updateGoogleCalendarSettingsAction({
          syncEnabled: true,
          autoCreateMeetLinks: true,
        });
        assert.equal(gcalSave.success, true, gcalSave.message);

        // Google OAuth connect
        const connectRes = await googleConnectGet();
        assert.equal(connectRes.status, 307);
        assert.match(connectRes.headers.get("location") ?? "", /^https:\/\/accounts\.google\.com\//);

        // Document PDF route (chega até 404 porque o doc não existe, sem 403 de plano)
        const docPdfRes = await documentPdfGet(new Request("https://qa.psiquia.test/api/documents/pdf"), {
          params: Promise.resolve({ documentId: DOC_ID }),
        });
        assert.equal(docPdfRes.status, 404);
      }

      // Recibo PDF para Admin por cargo (200) e Admin por e-mail (200)
      mockedSession = { user: { id: ADMIN_ROLE_ID, email: "admin.role@psiquia.test" } };
      const roleReceipt = await receiptPdfGet(new Request("https://qa.psiquia.test/api/receipts"), {
        params: Promise.resolve({ appointmentId: APPT_ID }),
      });
      assert.equal(roleReceipt.status, 200);

      mockedSession = { user: { id: ADMIN_EMAIL_ID, email: "admin.email@psiquia.test" } };
      const emailReceipt = await receiptPdfGet(new Request("https://qa.psiquia.test/api/receipts"), {
        params: Promise.resolve({ appointmentId: "00000000-0000-4000-8000-000000001021" }),
      });
      assert.equal(emailReceipt.status, 200);

      // WhatsApp dispatcher conta os 2 admins e pula Pro não-admin
      const waSummary = await dispatchDueWhatsAppReminders();
      assert.equal(waSummary.checkedClinics, 2);

      // 3. Não-admin Free continua bloqueado em tudo de Pro
      mockedSession = { user: { id: FREE_USER_ID, email: "free@psiquia.test" } };
      const freeSingle = await createAppointmentAction({
        name: "Paciente Free",
        dateFormatted: "28/12/26",
        hour: 14,
        minute: 0,
      });
      assert.equal(freeSingle.success, false);
      assert.match(freeSingle.message, /25/);

      const freeSeries = await createAppointmentSeriesAction({
        name: "Paciente Serie Free",
        dateFormatted: "29/12/26",
        hour: 15,
        minute: 0,
        recurrence: { frequency: "WEEKLY", occurrences: 2 },
      });
      assert.equal(freeSeries.success, false);

      const freeNotes = await getClinicalNotesForPatientAction(PATIENT_ID);
      assert.equal(freeNotes.success, false);

      const freeDocs = await listClinicalDocumentsForPatientAction(PATIENT_ID);
      assert.equal(freeDocs.success, false);

      const freeBooking = await updateBookingAndFiscalProfileAction({
        bookingEnabled: true,
        bookingSlug: "free-slug-blocked",
        clinicName: "Clínica Free",
        professionalTitle: "Psicólogo",
        professionalRegistry: "CRP 06/200002",
        professionalCpf: "52998224725",
        defaultBookingPriceCents: 20000,
        bookingDescription: null,
      });
      assert.equal(freeBooking.success, false);

      const freeReceipt = await receiptPdfGet(new Request("https://qa.psiquia.test/api/receipts"), {
        params: Promise.resolve({ appointmentId: "00000000-0000-4000-8000-000000001022" }),
      });
      assert.equal(freeReceipt.status, 403);

      const freeDocPdf = await documentPdfGet(new Request("https://qa.psiquia.test/api/documents/pdf"), {
        params: Promise.resolve({ documentId: DOC_ID }),
      });
      assert.equal(freeDocPdf.status, 403);

      // 4. Não-admin Pro continua bloqueado em tudo de Ultra
      mockedSession = { user: { id: PRO_USER_ID, email: "pro@psiquia.test" } };
      const proWa = await updateWhatsAppAutomationSettingsAction({
        whatsappRemindersEnabled: true,
        whatsappLeadHours: 24,
      });
      assert.equal(proWa.success, false);
      assert.match(proWa.message, /Ultra/i);

      const proGcal = await updateGoogleCalendarSettingsAction({
        syncEnabled: true,
        autoCreateMeetLinks: true,
      });
      assert.equal(proGcal.success, false);
      assert.match(proGcal.message, /Ultra/i);

      const proConnect = await googleConnectGet();
      assert.equal(proConnect.status, 307);
      assert.match(proConnect.headers.get("location") ?? "", /google=pro_required/);
    },
  );
});
