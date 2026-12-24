import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;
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
import {
  createSignedOAuthState,
  encryptGoogleTokens,
  GOOGLE_OAUTH_NONCE_COOKIE,
} from "@/modules/integrations/infrastructure/google-calendar";
import {
  deleteAppointmentFromGoogleCalendar,
  pushAppointmentToGoogleCalendar,
  syncGoogleCalendarTwoWay,
} from "@/modules/integrations/application/google-calendar-sync.application";
import { POST as googleSyncCronPost } from "../src/app/api/cron/google-sync/route";

const googleConnectRoutePromise = import("../src/app/api/integrations/google/connect/route");
const googleCallbackRoutePromise = import("../src/app/api/integrations/google/callback/route");
const integrationsActionsPromise = import("../src/actions/integrations");
const appointmentsActionsPromise = import("../src/actions/appointments");

const EXPECTED_ULTRA_BLOCK_MESSAGE =
  "O Google Calendar e o Google Meet automático são exclusivos do Psiquia Ultra. Faça upgrade em Planos para reativar.";

const TEST_CRYPTO_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_OAUTH_STATE_SECRET = "qa09_test_oauth_state_secret_only";
const TEST_CRON_SECRET = "qa09_test_cron_secret_only";
const TEST_GOOGLE_CLIENT_ID = "qa09-test-google-client-id";
const TEST_GOOGLE_CLIENT_SECRET = "qa09-test-google-client-secret";

const PROF_A_ID = "00000000-0000-4000-8000-000000000901";
const PROF_B_ID = "00000000-0000-4000-8000-000000000902";
const APPT_A_ID = "00000000-0000-4000-8000-000000000911";
const APPT_A_WITH_MEET_ID = "00000000-0000-4000-8000-000000000912";
const APPT_SERIES_1_ID = "00000000-0000-4000-8000-000000000921";
const APPT_SERIES_2_ID = "00000000-0000-4000-8000-000000000922";
const SERIES_A_ID = "00000000-0000-4000-8000-000000000930";

interface StoredUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  scheduleConfig: {
    crpCode: string | null;
    professionalRegistry: string | null;
    crpVerificationStatus: string | null;
  } | null;
}

interface StoredSubscription {
  userId: string;
  plan: string;
  status: string;
  currentPeriodEnd: Date | null;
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
  confirmedAt?: Date | null;
  reminderSentAt: Date | null;
  googleEventId: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  patientId: string | null;
  seriesId: string | null;
  paymentHoldExpiresAt?: Date | null;
  created_at: Date;
  updated_at: Date;
}

function makeIntegration(
  userId: string,
  overrides: Partial<StoredGoogleIntegration> = {},
): StoredGoogleIntegration {
  const enc = encryptGoogleTokens(
    userId,
    `qa09-access-token-${userId}`,
    `qa09-refresh-token-${userId}`,
    TEST_CRYPTO_KEY,
  );
  return {
    id: `gint-${userId}`,
    userId,
    googleAccountEmail: `psi-${userId.slice(-4)}@example.com`,
    calendarId: "primary",
    ...enc,
    tokenExpiresAt: new Date(Date.now() + 60 * 60_000),
    syncEnabled: true,
    autoCreateMeetLinks: true,
    syncToken: null,
    lastSyncedAt: new Date(Date.now() - 2 * 60 * 60_000),
    lastSyncError: null,
    ...overrides,
  };
}

function makeProfessionalUser(id: string, email: string): StoredUser {
  return {
    id,
    name: `Psicologo ${id.slice(-3)}`,
    email,
    image: null,
    role: "PROFESSIONAL",
    scheduleConfig: {
      crpCode: "06/123456",
      professionalRegistry: "CRP 06/123456",
      crpVerificationStatus: "VERIFIED",
    },
  };
}

function makeAppointment(
  id: string,
  userId: string,
  overrides: Partial<StoredAppointment> = {},
): StoredAppointment {
  const now = new Date();
  return {
    id,
    userId,
    name: "Paciente Teste",
    date: new Date(Date.now() + 24 * 60 * 60_000),
    durationMinutes: 50,
    isPaid: false,
    priceCents: 20000,
    phone: "5511999990000",
    notes: null,
    confirmationStatus: "PENDING",
    confirmedAt: null,
    reminderSentAt: null,
    googleEventId: null,
    meetLink: null,
    whatsappCallLink: null,
    patientId: null,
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
      if (!sub.currentPeriodEnd || sub.currentPeriodEnd.getTime() < cutoff.getTime()) {
        return false;
      }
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
  if (typeof where.syncEnabled === "boolean" && g.syncEnabled !== where.syncEnabled) {
    return false;
  }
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

async function withMockedGoogleEnv(
  seed: {
    users: StoredUser[];
    subscriptions: StoredSubscription[];
    integrations: StoredGoogleIntegration[];
    appointments?: StoredAppointment[];
    failGoogleDelete?: boolean;
  },
  fn: (ctx: {
    users: StoredUser[];
    subscriptions: StoredSubscription[];
    integrations: StoredGoogleIntegration[];
    appointments: StoredAppointment[];
    fetchCalls: Array<{ url: string; method: string }>;
    consoleWarns: unknown[][];
    consoleErrors: unknown[][];
    integrationUpdates: number;
    setSession: (session: { user?: { id?: string; email?: string } } | null) => void;
    setCookies: (cookies: Record<string, string>) => void;
  }) => Promise<void>,
) {
  const prevEnv = {
    CLINICAL_NOTES_ENCRYPTION_KEY: process.env.CLINICAL_NOTES_ENCRYPTION_KEY,
    GOOGLE_OAUTH_STATE_SECRET: process.env.GOOGLE_OAUTH_STATE_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  };

  process.env.CLINICAL_NOTES_ENCRYPTION_KEY = TEST_CRYPTO_KEY;
  process.env.GOOGLE_OAUTH_STATE_SECRET = TEST_OAUTH_STATE_SECRET;
  process.env.GOOGLE_CLIENT_ID = TEST_GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_SECRET = TEST_GOOGLE_CLIENT_SECRET;
  process.env.CRON_SECRET = TEST_CRON_SECRET;
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

  const users = seed.users.map((u) => ({
    ...u,
    scheduleConfig: u.scheduleConfig ? { ...u.scheduleConfig } : null,
  }));
  const subscriptions = seed.subscriptions.map((s) => ({ ...s }));
  const integrations = seed.integrations.map((g) => ({ ...g }));
  const appointments = (seed.appointments ?? []).map((a) => ({ ...a }));
  const fetchCalls: Array<{ url: string; method: string }> = [];
  const consoleWarns: unknown[][] = [];
  const consoleErrors: unknown[][] = [];
  const state = { integrationUpdates: 0 };

  const origFetch = globalThis.fetch;
  const origTransaction = prisma.$transaction;
  const origUserFindUnique = prisma.user.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const origGoogleFindUnique = prisma.googleCalendarIntegration.findUnique;
  const origGoogleFindMany = prisma.googleCalendarIntegration.findMany;
  const origGoogleCount = prisma.googleCalendarIntegration.count;
  const origGoogleUpdate = prisma.googleCalendarIntegration.update;
  const origGoogleCreate = prisma.googleCalendarIntegration.create;
  const origGoogleDeleteMany = prisma.googleCalendarIntegration.deleteMany;
  const origApptFindFirst = prisma.appointment.findFirst;
  const origApptFindUnique = prisma.appointment.findUnique;
  const origApptFindMany = prisma.appointment.findMany;
  const origApptUpdate = prisma.appointment.update;
  const origApptDelete = prisma.appointment.delete;
  const origApptDeleteMany = prisma.appointment.deleteMany;
  const origLeadUpdateMany = prisma.acquisitionLead.updateMany;
  const origScheduleFindUnique = prisma.clinicScheduleConfig.findUnique;
  const origBlockedFindMany = prisma.blockedSlot.findMany;
  const origPatientFindFirst = prisma.patient.findFirst;
  const origConsoleError = console.error;
  const origConsoleWarn = console.warn;

  console.error = (...args: unknown[]) => {
    consoleErrors.push(args);
  };
  console.warn = (...args: unknown[]) => {
    consoleWarns.push(args);
  };

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    fetchCalls.push({ url, method });

    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(
        JSON.stringify({
          access_token: "qa09-fresh-access-token",
          refresh_token: "qa09-fresh-refresh-token",
          expires_in: 3600,
          scope: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url.startsWith("https://www.googleapis.com/oauth2/v2/userinfo")) {
      return new Response(JSON.stringify({ email: "psi-oauth@example.com" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.startsWith("https://www.googleapis.com/calendar/v3/calendars/")) {
      if (method === "DELETE") {
        if (seed.failGoogleDelete) {
          return new Response(JSON.stringify({ error: "Google unavailable" }), {
            status: 503,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(null, { status: 204 });
      }
      if (method === "POST" || method === "PATCH") {
        return new Response(
          JSON.stringify({
            id: "g-evt-qa09-001",
            hangoutLink: "https://meet.google.com/qa09-test-room",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (method === "GET") {
        return new Response(
          JSON.stringify({
            items: [],
            nextSyncToken: "sync-token-qa09-next",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
    }

    throw new Error(`Unexpected fetch in QA-09 test: ${method} ${url}`);
  }) as typeof fetch;

  const apptDeleteMock = async ({ where }: { where: { id: string } }) => {
    const idx = appointments.findIndex((a) => a.id === where.id);
    if (idx === -1) throw new Error("Appointment not found");
    const [removed] = appointments.splice(idx, 1);
    return removed;
  };

  const apptDeleteManyMock = async ({
    where,
  }: {
    where?: { userId?: string; id?: { in?: string[] } };
  }) => {
    const ids = where?.id?.in ? new Set(where.id.in) : null;
    let count = 0;
    for (let i = appointments.length - 1; i >= 0; i -= 1) {
      const a = appointments[i];
      if (where?.userId !== undefined && a.userId !== where.userId) continue;
      if (ids && !ids.has(a.id)) continue;
      appointments.splice(i, 1);
      count += 1;
    }
    return { count };
  };

  const leadUpdateManyMock = async () => ({ count: 0 });

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    arg: ((tx: unknown) => Promise<unknown>) | Array<Promise<unknown>>,
  ) => {
    if (Array.isArray(arg)) return Promise.all(arg);
    const txMock = {
      appointment: {
        delete: apptDeleteMock,
        deleteMany: apptDeleteManyMock,
      },
      acquisitionLead: {
        updateMany: leadUpdateManyMock,
      },
    };
    return arg(txMock);
  };

  (prisma.user as unknown as Record<string, unknown>).findUnique = async ({
    where,
  }: {
    where: { id?: string; email?: string };
  }) => {
    return (
      users.find((u) => {
        if (where.id !== undefined && u.id !== where.id) return false;
        if (where.email !== undefined && u.email !== where.email) return false;
        return true;
      }) ?? null
    );
  };

  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async ({
    where,
  }: {
    where: { userId?: string };
  }) => {
    return subscriptions.find((s) => s.userId === where.userId) ?? null;
  };

  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findUnique = async ({
    where,
  }: {
    where: { userId?: string; id?: string };
  }) => {
    return (
      integrations.find((g) => {
        if (where.userId !== undefined && g.userId !== where.userId) return false;
        if (where.id !== undefined && g.id !== where.id) return false;
        return true;
      }) ?? null
    );
  };

  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findMany = async ({
    where,
    orderBy,
    take,
  }: {
    where?: Record<string, unknown>;
    orderBy?: { lastSyncedAt?: "asc" | "desc" };
    take?: number;
  }) => {
    let rows = integrations.filter((g) => matchesIntegrationWhere(g, users, subscriptions, where));

    if (orderBy?.lastSyncedAt === "asc") {
      rows = [...rows].sort(
        (a, b) => (a.lastSyncedAt?.getTime() ?? 0) - (b.lastSyncedAt?.getTime() ?? 0),
      );
    } else if (orderBy?.lastSyncedAt === "desc") {
      rows = [...rows].sort(
        (a, b) => (b.lastSyncedAt?.getTime() ?? 0) - (a.lastSyncedAt?.getTime() ?? 0),
      );
    }

    if (typeof take === "number") {
      rows = rows.slice(0, take);
    }

    return rows.map((g) => {
      const u = users.find((user) => user.id === g.userId);
      const sub = subscriptions.find((s) => s.userId === g.userId) ?? null;
      return {
        ...g,
        user: {
          role: u?.role ?? "PROFESSIONAL",
          email: u?.email ?? "unknown@example.com",
          subscription: sub
            ? {
                plan: sub.plan,
                status: sub.status,
                currentPeriodEnd: sub.currentPeriodEnd,
              }
            : null,
        },
      };
    });
  };

  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).count = async ({
    where,
  }: {
    where?: Record<string, unknown>;
  } = {}) => {
    return integrations.filter((g) => matchesIntegrationWhere(g, users, subscriptions, where)).length;
  };

  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).update = async ({
    where,
    data,
  }: {
    where: { id?: string; userId?: string };
    data: Partial<StoredGoogleIntegration>;
  }) => {
    state.integrationUpdates += 1;
    const found = integrations.find((g) => {
      if (where.id !== undefined && g.id !== where.id) return false;
      if (where.userId !== undefined && g.userId !== where.userId) return false;
      return true;
    });
    if (!found) throw new Error("Integration not found");
    Object.assign(found, data);
    return { ...found };
  };

  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).create = async ({
    data,
  }: {
    data: Omit<StoredGoogleIntegration, "id" | "syncToken" | "lastSyncedAt" | "lastSyncError">;
  }) => {
    const created: StoredGoogleIntegration = {
      id: `gint-created-${integrations.length + 1}`,
      syncToken: null,
      lastSyncedAt: null,
      lastSyncError: null,
      ...data,
    };
    integrations.push(created);
    return { ...created };
  };

  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).deleteMany = async ({
    where,
  }: {
    where: { userId: string };
  }) => {
    let count = 0;
    for (let i = integrations.length - 1; i >= 0; i -= 1) {
      if (integrations[i].userId === where.userId) {
        integrations.splice(i, 1);
        count += 1;
      }
    }
    return { count };
  };

  (prisma.appointment as unknown as Record<string, unknown>).findFirst = async ({
    where,
  }: {
    where: { id?: string; userId?: string };
  }) => {
    return (
      appointments.find((a) => {
        if (where.id !== undefined && a.id !== where.id) return false;
        if (where.userId !== undefined && a.userId !== where.userId) return false;
        return true;
      }) ?? null
    );
  };

  (prisma.appointment as unknown as Record<string, unknown>).findUnique = async ({
    where,
  }: {
    where: { id: string };
  }) => {
    return appointments.find((a) => a.id === where.id) ?? null;
  };

  (prisma.appointment as unknown as Record<string, unknown>).findMany = async ({
    where,
  }: {
    where?: { userId?: string; seriesId?: string; date?: { gte?: Date } };
  }) => {
    return appointments
      .filter((a) => {
        if (where?.userId !== undefined && a.userId !== where.userId) return false;
        if (where?.seriesId !== undefined && a.seriesId !== where.seriesId) return false;
        if (where?.date?.gte && a.date.getTime() < where.date.gte.getTime()) return false;
        return true;
      })
      .map((a) => ({ ...a }));
  };

  (prisma.appointment as unknown as Record<string, unknown>).update = async ({
    where,
    data,
  }: {
    where: { id: string };
    data: Partial<StoredAppointment>;
  }) => {
    const found = appointments.find((a) => a.id === where.id);
    if (!found) throw new Error("Appointment not found");
    Object.assign(found, data);
    return { ...found };
  };

  (prisma.appointment as unknown as Record<string, unknown>).delete = apptDeleteMock;
  (prisma.appointment as unknown as Record<string, unknown>).deleteMany = apptDeleteManyMock;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).updateMany = leadUpdateManyMock;
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => null;
  (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.patient as unknown as Record<string, unknown>).findFirst = async () => null;

  try {
    await fn({
      users,
      subscriptions,
      integrations,
      appointments,
      fetchCalls,
      consoleWarns,
      consoleErrors,
      get integrationUpdates() {
        return state.integrationUpdates;
      },
      setSession: (session) => {
        mockedSession = session;
      },
      setCookies: (cookies) => {
        mockedCookies = cookies;
      },
    });
  } finally {
    globalThis.fetch = origFetch;
    (prisma as unknown as { $transaction: unknown }).$transaction = origTransaction;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findUnique =
      origGoogleFindUnique;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findMany =
      origGoogleFindMany;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).count =
      origGoogleCount;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).update =
      origGoogleUpdate;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).create =
      origGoogleCreate;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).deleteMany =
      origGoogleDeleteMany;
    (prisma.appointment as unknown as Record<string, unknown>).findFirst = origApptFindFirst;
    (prisma.appointment as unknown as Record<string, unknown>).findUnique = origApptFindUnique;
    (prisma.appointment as unknown as Record<string, unknown>).findMany = origApptFindMany;
    (prisma.appointment as unknown as Record<string, unknown>).update = origApptUpdate;
    (prisma.appointment as unknown as Record<string, unknown>).delete = origApptDelete;
    (prisma.appointment as unknown as Record<string, unknown>).deleteMany = origApptDeleteMany;
    (prisma.acquisitionLead as unknown as Record<string, unknown>).updateMany = origLeadUpdateMany;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique =
      origScheduleFindUnique;
    (prisma.blockedSlot as unknown as Record<string, unknown>).findMany = origBlockedFindMany;
    (prisma.patient as unknown as Record<string, unknown>).findFirst = origPatientFindFirst;
    console.error = origConsoleError;
    console.warn = origConsoleWarn;
    mockedSession = null;
    mockedCookies = {};

    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("QA-09: Ultra ativo usa Calendar e Meet normalmente em todos os caminhos", async () => {
  const { GET: googleConnectGet } = await googleConnectRoutePromise;
  const { updateGoogleCalendarSettingsAction, syncGoogleCalendarNowAction } =
    await integrationsActionsPromise;
  const { generateAppointmentMeetLinkAction } = await appointmentsActionsPromise;

  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);
  const appt = makeAppointment(APPT_A_ID, PROF_A_ID);

  await withMockedGoogleEnv(
    {
      users: [makeProfessionalUser(PROF_A_ID, "ultra@example.com")],
      subscriptions: [
        { userId: PROF_A_ID, plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: futureEnd },
      ],
      integrations: [makeIntegration(PROF_A_ID)],
      appointments: [appt],
    },
    async (ctx) => {
      ctx.setSession({ user: { id: PROF_A_ID, email: "ultra@example.com" } });

      // 1. OAuth connect
      const connectRes = await googleConnectGet();
      assert.equal(connectRes.status, 307);
      assert.match(connectRes.headers.get("location") ?? "", /^https:\/\/accounts\.google\.com\//);

      // 2. Settings action
      const settingsRes = await updateGoogleCalendarSettingsAction({
        syncEnabled: true,
        autoCreateMeetLinks: true,
      });
      assert.equal(settingsRes.success, true);

      // 3. Generate Meet link action
      const meetRes = await generateAppointmentMeetLinkAction(APPT_A_ID);
      assert.equal(meetRes.success, true);
      assert.equal(meetRes.data?.meetLink, "https://meet.google.com/qa09-test-room");

      // 4. Delete event in Google Calendar
      await deleteAppointmentFromGoogleCalendar(PROF_A_ID, "g-evt-qa09-001");
      assert.equal(
        ctx.fetchCalls.some((c) => c.method === "DELETE" && c.url.includes("g-evt-qa09-001")),
        true,
      );

      // 5. Manual two-way sync
      const syncRes = await syncGoogleCalendarNowAction();
      assert.equal(syncRes.success, true);

      // 6. Cron sync (sem conta pulada -> sem log de skip)
      const cronRes = await googleSyncCronPost(
        new Request("http://localhost:3000/api/cron/google-sync", {
          method: "POST",
          headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        }),
      );
      assert.equal(cronRes.status, 200);
      const cronJson = (await cronRes.json()) as { ok: boolean; syncedAccounts: number };
      assert.equal(cronJson.ok, true);
      assert.equal(cronJson.syncedAccounts, 1);
      assert.equal(ctx.consoleWarns.length, 0);
    },
  );
});

for (const downgradedCase of [
  {
    label: "downgrade para Pro ativo",
    subscription: {
      userId: PROF_A_ID,
      plan: "PRO",
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() + 15 * 24 * 60 * 60_000),
    },
  },
  {
    label: "downgrade para Free",
    subscription: {
      userId: PROF_A_ID,
      plan: "FREE",
      status: "INACTIVE",
      currentPeriodEnd: null,
    },
  },
  {
    label: "Ultra cancelado (CANCELED)",
    subscription: {
      userId: PROF_A_ID,
      plan: "ULTRA",
      status: "CANCELED",
      currentPeriodEnd: new Date(Date.now() + 10 * 24 * 60 * 60_000),
    },
  },
  {
    label: "Ultra vencido alem da tolerancia de 24h",
    subscription: {
      userId: PROF_A_ID,
      plan: "ULTRA",
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() - 25 * 60 * 60_000),
    },
  },
]) {
  test(`QA-09: ${downgradedCase.label} bloqueia criar, atualizar, sincronizar e gerar Meet em TODOS os caminhos`, async () => {
    const { GET: googleConnectGet } = await googleConnectRoutePromise;
    const { GET: googleCallbackGet } = await googleCallbackRoutePromise;
    const { updateGoogleCalendarSettingsAction, syncGoogleCalendarNowAction } =
      await integrationsActionsPromise;
    const { generateAppointmentMeetLinkAction } = await appointmentsActionsPromise;

    const apptWithoutMeet = makeAppointment(APPT_A_ID, PROF_A_ID);
    const apptWithExistingMeet = makeAppointment(APPT_A_WITH_MEET_ID, PROF_A_ID, {
      googleEventId: "g-evt-old",
      meetLink: "https://meet.google.com/old-meet-room",
    });

    await withMockedGoogleEnv(
      {
        users: [makeProfessionalUser(PROF_A_ID, "downgraded@example.com")],
        subscriptions: [downgradedCase.subscription],
        integrations: [makeIntegration(PROF_A_ID)],
        appointments: [apptWithoutMeet, apptWithExistingMeet],
      },
      async (ctx) => {
        ctx.setSession({ user: { id: PROF_A_ID, email: "downgraded@example.com" } });

        // 1. pushAppointmentToGoogleCalendar (criar e atualizar) nao chama Google API
        const pushedCreate = await pushAppointmentToGoogleCalendar(PROF_A_ID, apptWithoutMeet);
        assert.equal(pushedCreate.googleEventId, null);
        assert.equal(pushedCreate.meetLink, null);

        const pushedUpdate = await pushAppointmentToGoogleCalendar(PROF_A_ID, apptWithExistingMeet);
        assert.equal(pushedUpdate.googleEventId, "g-evt-old");
        assert.equal(pushedUpdate.meetLink, "https://meet.google.com/old-meet-room");

        // 2. syncGoogleCalendarTwoWay lanca erro de plano Ultra
        await assert.rejects(() => syncGoogleCalendarTwoWay(PROF_A_ID), /Ultra/i);

        // 3. OAuth connect bloqueia e redireciona
        const connectRes = await googleConnectGet();
        assert.equal(connectRes.status, 307);
        assert.match(connectRes.headers.get("location") ?? "", /google=pro_required/);

        // 4. OAuth callback bloqueia e redireciona sem trocar code
        const nonce = "qa09nonce123";
        const state = createSignedOAuthState(
          `${PROF_A_ID}:${nonce}`,
          Date.now(),
          TEST_OAUTH_STATE_SECRET,
        );
        ctx.setCookies({ [GOOGLE_OAUTH_NONCE_COOKIE]: nonce });
        const callbackRes = await googleCallbackGet(
          new Request(
            `http://localhost:3000/api/integrations/google/callback?code=qa09-code&state=${encodeURIComponent(state)}`,
          ),
        );
        assert.equal(callbackRes.status, 307);
        assert.match(callbackRes.headers.get("location") ?? "", /google=pro_required/);

        // 5. Cron nao sincroniza conta rebaixada
        const cronRes = await googleSyncCronPost(
          new Request("http://localhost:3000/api/cron/google-sync", {
            method: "POST",
            headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
          }),
        );
        assert.equal(cronRes.status, 200);
        const cronJson = (await cronRes.json()) as { syncedAccounts: number; failedAccounts: number };
        assert.equal(cronJson.syncedAccounts, 0);
        assert.equal(cronJson.failedAccounts, 0);

        // 6. updateGoogleCalendarSettingsAction DEVE bloquear com mensagem (a) sem alterar o banco
        const updatesBefore = ctx.integrationUpdates;
        const settingsRes = await updateGoogleCalendarSettingsAction({
          syncEnabled: true,
          autoCreateMeetLinks: true,
        });
        assert.equal(
          settingsRes.success,
          false,
          "updateGoogleCalendarSettingsAction nao pode permitir alterar configuracoes apos downgrade",
        );
        assert.equal(settingsRes.message, EXPECTED_ULTRA_BLOCK_MESSAGE);
        assert.equal(ctx.integrationUpdates, updatesBefore);

        // 7. syncGoogleCalendarNowAction DEVE retornar mensagem (a)
        const manualSyncRes = await syncGoogleCalendarNowAction();
        assert.equal(manualSyncRes.success, false);
        assert.equal(
          manualSyncRes.message,
          EXPECTED_ULTRA_BLOCK_MESSAGE,
          "syncGoogleCalendarNowAction nao pode mascarar bloqueio de plano como erro generico",
        );

        // 8. generateAppointmentMeetLinkAction DEVE bloquear com mensagem (a) (sem e com meetLink antigo)
        const meetResWithout = await generateAppointmentMeetLinkAction(APPT_A_ID);
        assert.equal(meetResWithout.success, false);
        assert.equal(
          meetResWithout.message,
          EXPECTED_ULTRA_BLOCK_MESSAGE,
          "generateAppointmentMeetLinkAction deve informar bloqueio de plano Ultra quando nao ha meetLink",
        );

        const meetResWithExisting = await generateAppointmentMeetLinkAction(APPT_A_WITH_MEET_ID);
        assert.equal(meetResWithExisting.success, false);
        assert.equal(
          meetResWithExisting.message,
          EXPECTED_ULTRA_BLOCK_MESSAGE,
          "generateAppointmentMeetLinkAction nao pode retornar success=true apos downgrade mesmo com meetLink antigo",
        );

        // Nenhuma chamada HTTP ao Google pode ter sido feita nos caminhos bloqueados
        assert.equal(ctx.fetchCalls.length, 0);
      },
    );
  });
}

test("QA-09 (d): sem Ultra, cancelar e apagar consulta (single e serie) removem evento no Google inclusive renovando token", async () => {
  const { updateAppointmentConfirmationStatusAction } = await integrationsActionsPromise;
  const { deleteAppointmentAction } = await appointmentsActionsPromise;

  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);
  const apptCancel = makeAppointment(APPT_A_ID, PROF_A_ID, {
    googleEventId: "g-evt-cancel-no-ultra",
  });
  const apptDeleteSingle = makeAppointment(APPT_A_WITH_MEET_ID, PROF_A_ID, {
    googleEventId: "g-evt-delete-single-no-ultra",
  });
  const seriesBaseDate = new Date(Date.now() + 48 * 60 * 60_000);
  const apptSeries1 = makeAppointment(APPT_SERIES_1_ID, PROF_A_ID, {
    date: seriesBaseDate,
    seriesId: SERIES_A_ID,
    googleEventId: "g-evt-series-1",
  });
  const apptSeries2 = makeAppointment(APPT_SERIES_2_ID, PROF_A_ID, {
    date: new Date(seriesBaseDate.getTime() + 7 * 24 * 60 * 60_000),
    seriesId: SERIES_A_ID,
    googleEventId: "g-evt-series-2",
  });

  await withMockedGoogleEnv(
    {
      users: [makeProfessionalUser(PROF_A_ID, "pro-downgraded@example.com")],
      // Plano PRO (sem Ultra)
      subscriptions: [
        { userId: PROF_A_ID, plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd },
      ],
      // Token expirado para provar que renova o token so para apagar o evento
      integrations: [
        makeIntegration(PROF_A_ID, {
          tokenExpiresAt: new Date(Date.now() - 10 * 60_000),
        }),
      ],
      appointments: [apptCancel, apptDeleteSingle, apptSeries1, apptSeries2],
    },
    async (ctx) => {
      ctx.setSession({ user: { id: PROF_A_ID, email: "pro-downgraded@example.com" } });

      // 1. Cancelar via status -> apaga evento no Google (e renova token expirado)
      const cancelRes = await updateAppointmentConfirmationStatusAction(APPT_A_ID, "CANCELLED");
      assert.equal(cancelRes.success, true);
      assert.equal(ctx.appointments.find((a) => a.id === APPT_A_ID)?.confirmationStatus, "CANCELLED");
      assert.equal(
        ctx.fetchCalls.some((c) => c.url.startsWith("https://oauth2.googleapis.com/token")),
        true,
        "deve renovar token expirado para remover evento no Google ao cancelar sem Ultra",
      );
      assert.equal(
        ctx.fetchCalls.some(
          (c) => c.method === "DELETE" && c.url.includes("g-evt-cancel-no-ultra"),
        ),
        true,
        "cancelar consulta sem Ultra deve remover o evento correspondente no Google Calendar",
      );

      // 2. Apagar consulta unica -> apaga evento no Google
      const deleteSingleRes = await deleteAppointmentAction(APPT_A_WITH_MEET_ID, "single");
      assert.equal(deleteSingleRes.success, true);
      assert.equal(
        ctx.fetchCalls.some(
          (c) => c.method === "DELETE" && c.url.includes("g-evt-delete-single-no-ultra"),
        ),
        true,
        "apagar consulta unica sem Ultra deve remover o evento no Google Calendar",
      );

      // 3. Apagar serie futura -> apaga todos os eventos futuros da serie no Google
      const deleteSeriesRes = await deleteAppointmentAction(APPT_SERIES_1_ID, "future");
      assert.equal(deleteSeriesRes.success, true);
      assert.equal(
        ctx.fetchCalls.some((c) => c.method === "DELETE" && c.url.includes("g-evt-series-1")),
        true,
      );
      assert.equal(
        ctx.fetchCalls.some((c) => c.method === "DELETE" && c.url.includes("g-evt-series-2")),
        true,
      );
    },
  );
});

test("QA-09 (d): falha no Google nao impede cancelamento ou exclusao no app, e sem integracao nao faz chamada", async () => {
  const { updateAppointmentConfirmationStatusAction } = await integrationsActionsPromise;
  const { deleteAppointmentAction } = await appointmentsActionsPromise;

  // Caso 1: Google retorna 503 ao apagar -> app cancela e apaga normalmente
  await withMockedGoogleEnv(
    {
      users: [makeProfessionalUser(PROF_A_ID, "free-fail@example.com")],
      subscriptions: [{ userId: PROF_A_ID, plan: "FREE", status: "INACTIVE", currentPeriodEnd: null }],
      integrations: [makeIntegration(PROF_A_ID)],
      appointments: [
        makeAppointment(APPT_A_ID, PROF_A_ID, { googleEventId: "g-evt-fail-cancel" }),
        makeAppointment(APPT_A_WITH_MEET_ID, PROF_A_ID, { googleEventId: "g-evt-fail-delete" }),
      ],
      failGoogleDelete: true,
    },
    async (ctx) => {
      ctx.setSession({ user: { id: PROF_A_ID, email: "free-fail@example.com" } });

      const cancelRes = await updateAppointmentConfirmationStatusAction(APPT_A_ID, "CANCELLED");
      assert.equal(cancelRes.success, true);
      assert.equal(ctx.appointments.find((a) => a.id === APPT_A_ID)?.confirmationStatus, "CANCELLED");

      const deleteRes = await deleteAppointmentAction(APPT_A_WITH_MEET_ID, "single");
      assert.equal(deleteRes.success, true);
      assert.equal(ctx.appointments.some((a) => a.id === APPT_A_WITH_MEET_ID), false);
      assert.equal(
        ctx.fetchCalls.filter((c) => c.method === "DELETE").length,
        2,
        "deve ter tentado remover ambos os eventos no Google",
      );
    },
  );

  // Caso 2: sem integracao conectada -> zero chamadas HTTP ao Google
  await withMockedGoogleEnv(
    {
      users: [makeProfessionalUser(PROF_A_ID, "free-noint@example.com")],
      subscriptions: [{ userId: PROF_A_ID, plan: "FREE", status: "INACTIVE", currentPeriodEnd: null }],
      integrations: [],
      appointments: [
        makeAppointment(APPT_A_ID, PROF_A_ID, { googleEventId: "g-evt-orphan" }),
        makeAppointment(APPT_A_WITH_MEET_ID, PROF_A_ID, { googleEventId: "g-evt-orphan-2" }),
      ],
    },
    async (ctx) => {
      ctx.setSession({ user: { id: PROF_A_ID, email: "free-noint@example.com" } });

      const cancelRes = await updateAppointmentConfirmationStatusAction(APPT_A_ID, "CANCELLED");
      assert.equal(cancelRes.success, true);

      const deleteRes = await deleteAppointmentAction(APPT_A_WITH_MEET_ID, "single");
      assert.equal(deleteRes.success, true);

      assert.equal(ctx.fetchCalls.length, 0, "sem integracao conectada nao pode fazer chamada ao Google");
    },
  );
});

test("QA-09 (c): cron google-sync nao sofre starvation e registra um unico log resumido saneado quando pula contas vencidas", async () => {
  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);
  const expiredPastGrace = new Date(Date.now() - 30 * 60 * 60_000);
  const users: StoredUser[] = [];
  const subscriptions: StoredSubscription[] = [];
  const integrations: StoredGoogleIntegration[] = [];

  // 20 contas Pro (rebaixadas) com lastSyncedAt bem antigo (ocupam o topo da fila asc se nao houver filtro)
  for (let i = 1; i <= 20; i += 1) {
    const uid = `00000000-0000-4000-8000-0000000010${String(i).padStart(2, "0")}`;
    users.push(makeProfessionalUser(uid, `pro-${i}@example.com`));
    subscriptions.push({
      userId: uid,
      plan: "PRO",
      status: "ACTIVE",
      currentPeriodEnd: futureEnd,
    });
    integrations.push(
      makeIntegration(uid, {
        lastSyncedAt: new Date(Date.now() - (50 + i) * 60 * 60_000),
      }),
    );
  }

  // 1 conta Ultra vencida alem da tolerancia de 24h (ainda com status ACTIVE no banco -> pulada no loop)
  users.push(makeProfessionalUser(PROF_B_ID, "expired-ultra@example.com"));
  subscriptions.push({
    userId: PROF_B_ID,
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: expiredPastGrace,
  });
  integrations.push(
    makeIntegration(PROF_B_ID, {
      lastSyncedAt: new Date(Date.now() - 30 * 60_000),
    }),
  );

  // 1 conta Ultra ativa valida
  users.push(makeProfessionalUser(PROF_A_ID, "ultra-legit@example.com"));
  subscriptions.push({
    userId: PROF_A_ID,
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: futureEnd,
  });
  integrations.push(
    makeIntegration(PROF_A_ID, {
      lastSyncedAt: new Date(Date.now() - 10 * 60_000),
    }),
  );

  await withMockedGoogleEnv({ users, subscriptions, integrations }, async (ctx) => {
    const cronRes = await googleSyncCronPost(
      new Request("http://localhost:3000/api/cron/google-sync", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
    );
    assert.equal(cronRes.status, 200);
    const cronJson = (await cronRes.json()) as { syncedAccounts: number; failedAccounts: number };
    assert.equal(
      cronJson.syncedAccounts,
      1,
      "20 contas rebaixadas com syncEnabled=true nao podem impedir a sincronizacao de uma conta Ultra ativa",
    );
    assert.equal(ctx.fetchCalls.length > 0, true);

    // Deve emitir exatamente 1 log resumido saneado para a conta vencida pulada
    assert.equal(ctx.consoleWarns.length, 1, "cron deve registrar um log resumido quando houver conta pulada");
    const serialized = JSON.stringify(ctx.consoleWarns);
    assert.match(serialized, /skippedCount/);
    assert.match(serialized, /subscription_not_ultra_or_expired/);
    assert.doesNotMatch(
      serialized,
      new RegExp(`${PROF_B_ID}|expired-ultra@example\\.com|qa09-access-token|qa09-refresh-token|Paciente`, "i"),
    );
  });
});

test("QA-09: outra conta continua negada no callback OAuth, Meet, cancelamento e exclusao", async () => {
  const { GET: googleCallbackGet } = await googleCallbackRoutePromise;
  const { updateAppointmentConfirmationStatusAction } = await integrationsActionsPromise;
  const { generateAppointmentMeetLinkAction, deleteAppointmentAction } =
    await appointmentsActionsPromise;
  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);

  await withMockedGoogleEnv(
    {
      users: [
        makeProfessionalUser(PROF_A_ID, "prof-a@example.com"),
        makeProfessionalUser(PROF_B_ID, "prof-b@example.com"),
      ],
      subscriptions: [
        { userId: PROF_A_ID, plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: futureEnd },
        { userId: PROF_B_ID, plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: futureEnd },
      ],
      integrations: [makeIntegration(PROF_A_ID), makeIntegration(PROF_B_ID)],
      appointments: [
        makeAppointment(APPT_A_ID, PROF_A_ID, { googleEventId: "g-evt-owner-a" }),
      ],
    },
    async (ctx) => {
      // Logado como Profissional B
      ctx.setSession({ user: { id: PROF_B_ID, email: "prof-b@example.com" } });

      // 1. Profissional B tenta gerar Meet no agendamento do Profissional A
      const meetRes = await generateAppointmentMeetLinkAction(APPT_A_ID);
      assert.equal(meetRes.success, false);
      assert.match(meetRes.message, /não encontrado/i);

      // 2. Profissional B tenta cancelar agendamento do Profissional A
      const cancelRes = await updateAppointmentConfirmationStatusAction(APPT_A_ID, "CANCELLED");
      assert.equal(cancelRes.success, false);
      assert.match(cancelRes.message, /não encontrado/i);

      // 3. Profissional B tenta apagar agendamento do Profissional A
      const deleteRes = await deleteAppointmentAction(APPT_A_ID, "single");
      assert.equal(deleteRes.success, false);
      assert.match(deleteRes.message, /não encontrado/i);

      // 4. Profissional B tenta usar OAuth state assinado para Profissional A
      const nonce = "qa09-cross-account-nonce";
      const stateForA = createSignedOAuthState(
        `${PROF_A_ID}:${nonce}`,
        Date.now(),
        TEST_OAUTH_STATE_SECRET,
      );
      ctx.setCookies({ [GOOGLE_OAUTH_NONCE_COOKIE]: nonce });
      const callbackRes = await googleCallbackGet(
        new Request(
          `http://localhost:3000/api/integrations/google/callback?code=qa09-code&state=${encodeURIComponent(stateForA)}`,
        ),
      );
      assert.equal(callbackRes.status, 307);
      assert.match(callbackRes.headers.get("location") ?? "", /google=invalid_state/);

      assert.equal(ctx.fetchCalls.length, 0);
    },
  );
});

test("QA-09 (cron fila): 20 contas Ultra ACTIVE/TRIALING vencidas ha >24h nao ocupam vagas de contas Ultra validas (inclusive currentPeriodEnd nulo)", async () => {
  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);
  const expiredPastGrace = new Date(Date.now() - 25 * 60 * 60_000);
  const users: StoredUser[] = [];
  const subscriptions: StoredSubscription[] = [];
  const integrations: StoredGoogleIntegration[] = [];

  // 20 contas Ultra ACTIVE/TRIALING vencidas alem das 24h com lastSyncedAt bem antigo
  for (let i = 1; i <= 20; i += 1) {
    const uid = `00000000-0000-4000-8000-0000000020${String(i).padStart(2, "0")}`;
    users.push(makeProfessionalUser(uid, `expired-ultra-${i}@example.com`));
    subscriptions.push({
      userId: uid,
      plan: "ULTRA",
      status: i % 2 === 0 ? "TRIALING" : "ACTIVE",
      currentPeriodEnd: expiredPastGrace,
    });
    integrations.push(
      makeIntegration(uid, {
        lastSyncedAt: new Date(Date.now() - (80 + i) * 60 * 60_000),
      }),
    );
  }

  // 1 conta Ultra valida com currentPeriodEnd futuro
  users.push(makeProfessionalUser(PROF_A_ID, "ultra-future@example.com"));
  subscriptions.push({
    userId: PROF_A_ID,
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: futureEnd,
  });
  integrations.push(
    makeIntegration(PROF_A_ID, {
      lastSyncedAt: new Date(Date.now() - 10 * 60_000),
    }),
  );

  // 1 conta Ultra valida com currentPeriodEnd nulo (regra de resolveActivePlan)
  users.push(makeProfessionalUser(PROF_B_ID, "ultra-null-end@example.com"));
  subscriptions.push({
    userId: PROF_B_ID,
    plan: "ULTRA",
    status: "ACTIVE",
    currentPeriodEnd: null,
  });
  integrations.push(
    makeIntegration(PROF_B_ID, {
      lastSyncedAt: new Date(Date.now() - 5 * 60_000),
    }),
  );

  await withMockedGoogleEnv({ users, subscriptions, integrations }, async (ctx) => {
    const cronRes = await googleSyncCronPost(
      new Request("http://localhost:3000/api/cron/google-sync", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
      }),
    );
    assert.equal(cronRes.status, 200);
    const cronJson = (await cronRes.json()) as { syncedAccounts: number; failedAccounts: number };
    assert.equal(
      cronJson.syncedAccounts,
      2,
      "20 contas Ultra vencidas ha >24h nao podem ocupar vagas de contas Ultra validas",
    );
    assert.equal(cronJson.failedAccounts, 0);
    assert.equal(ctx.consoleWarns.length, 1);
    const payload = ctx.consoleWarns[0]?.[1] as { skippedCount?: number; reason?: string } | undefined;
    assert.equal(payload?.skippedCount, 20);
    assert.equal(payload?.reason, "subscription_not_ultra_or_expired");
  });
});

test("QA-09 (cron contagem): skippedCount inclui TODAS as contas com syncEnabled=true puladas (Pro, Free, cancelada, sem assinatura, vencida) sem ocupar vagas", async () => {
  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);
  const expiredPastGrace = new Date(Date.now() - 30 * 60 * 60_000);
  const uidPro = "00000000-0000-4000-8000-000000003001";
  const uidFree = "00000000-0000-4000-8000-000000003002";
  const uidCanceled = "00000000-0000-4000-8000-000000003003";
  const uidNoSub = "00000000-0000-4000-8000-000000003004";
  const uidExpired = "00000000-0000-4000-8000-000000003005";
  const uidPausedPro = "00000000-0000-4000-8000-000000003006";

  await withMockedGoogleEnv(
    {
      users: [
        makeProfessionalUser(uidPro, "pro@example.com"),
        makeProfessionalUser(uidFree, "free@example.com"),
        makeProfessionalUser(uidCanceled, "canceled@example.com"),
        makeProfessionalUser(uidNoSub, "nosub@example.com"),
        makeProfessionalUser(uidExpired, "expired@example.com"),
        makeProfessionalUser(uidPausedPro, "paused-pro@example.com"),
        makeProfessionalUser(PROF_A_ID, "ultra-ok@example.com"),
      ],
      subscriptions: [
        { userId: uidPro, plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd },
        { userId: uidFree, plan: "FREE", status: "INACTIVE", currentPeriodEnd: null },
        { userId: uidCanceled, plan: "ULTRA", status: "CANCELED", currentPeriodEnd: futureEnd },
        // uidNoSub nao tem linha em subscriptions
        { userId: uidExpired, plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: expiredPastGrace },
        { userId: uidPausedPro, plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd },
        { userId: PROF_A_ID, plan: "ULTRA", status: "ACTIVE", currentPeriodEnd: futureEnd },
      ],
      integrations: [
        makeIntegration(uidPro, { syncEnabled: true }),
        makeIntegration(uidFree, { syncEnabled: true }),
        makeIntegration(uidCanceled, { syncEnabled: true }),
        makeIntegration(uidNoSub, { syncEnabled: true }),
        makeIntegration(uidExpired, { syncEnabled: true }),
        makeIntegration(uidPausedPro, { syncEnabled: false }),
        makeIntegration(PROF_A_ID, { syncEnabled: true }),
      ],
    },
    async (ctx) => {
      const cronRes = await googleSyncCronPost(
        new Request("http://localhost:3000/api/cron/google-sync", {
          method: "POST",
          headers: { authorization: `Bearer ${TEST_CRON_SECRET}` },
        }),
      );
      assert.equal(cronRes.status, 200);
      const cronJson = (await cronRes.json()) as { syncedAccounts: number; failedAccounts: number };
      assert.equal(cronJson.syncedAccounts, 1);
      assert.equal(cronJson.failedAccounts, 0);

      assert.equal(ctx.consoleWarns.length, 1, "deve emitir um unico log resumido");
      const payload = ctx.consoleWarns[0]?.[1] as { skippedCount?: number; reason?: string } | undefined;
      assert.equal(
        payload?.skippedCount,
        5,
        "skippedCount deve contar todas as 5 contas inelegiveis com syncEnabled=true (ignorando syncEnabled=false)",
      );
      assert.equal(payload?.reason, "subscription_not_ultra_or_expired");
      const serialized = JSON.stringify(ctx.consoleWarns);
      assert.doesNotMatch(
        serialized,
        new RegExp(`${uidPro}|${uidFree}|${uidCanceled}|${uidNoSub}|${uidExpired}|@example\\.com|qa09-access-token`, "i"),
      );
    },
  );
});

test("QA-09 (syncEnabled): com sincronizacao pausada (false) cancelar/apagar NAO chama Google; com ligada (true) apaga mesmo sem Ultra", async () => {
  const { updateAppointmentConfirmationStatusAction } = await integrationsActionsPromise;
  const { deleteAppointmentAction } = await appointmentsActionsPromise;
  const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60_000);

  // Caso 1: syncEnabled = false -> NAO chama Google ao cancelar nem ao apagar
  await withMockedGoogleEnv(
    {
      users: [makeProfessionalUser(PROF_A_ID, "pro-paused@example.com")],
      subscriptions: [{ userId: PROF_A_ID, plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd }],
      integrations: [makeIntegration(PROF_A_ID, { syncEnabled: false })],
      appointments: [
        makeAppointment(APPT_A_ID, PROF_A_ID, { googleEventId: "g-evt-paused-cancel" }),
        makeAppointment(APPT_A_WITH_MEET_ID, PROF_A_ID, { googleEventId: "g-evt-paused-delete" }),
      ],
    },
    async (ctx) => {
      ctx.setSession({ user: { id: PROF_A_ID, email: "pro-paused@example.com" } });

      const cancelRes = await updateAppointmentConfirmationStatusAction(APPT_A_ID, "CANCELLED");
      assert.equal(cancelRes.success, true);

      const deleteRes = await deleteAppointmentAction(APPT_A_WITH_MEET_ID, "single");
      assert.equal(deleteRes.success, true);

      assert.equal(
        ctx.fetchCalls.length,
        0,
        "com syncEnabled=false, cancelar ou apagar consulta nao pode chamar o Google Calendar",
      );
    },
  );

  // Caso 2: syncEnabled = true (sem Ultra) -> apaga evento no Google ao cancelar e ao apagar
  await withMockedGoogleEnv(
    {
      users: [makeProfessionalUser(PROF_A_ID, "pro-enabled@example.com")],
      subscriptions: [{ userId: PROF_A_ID, plan: "PRO", status: "ACTIVE", currentPeriodEnd: futureEnd }],
      integrations: [makeIntegration(PROF_A_ID, { syncEnabled: true })],
      appointments: [
        makeAppointment(APPT_A_ID, PROF_A_ID, { googleEventId: "g-evt-enabled-cancel" }),
        makeAppointment(APPT_A_WITH_MEET_ID, PROF_A_ID, { googleEventId: "g-evt-enabled-delete" }),
      ],
    },
    async (ctx) => {
      ctx.setSession({ user: { id: PROF_A_ID, email: "pro-enabled@example.com" } });

      const cancelRes = await updateAppointmentConfirmationStatusAction(APPT_A_ID, "CANCELLED");
      assert.equal(cancelRes.success, true);

      const deleteRes = await deleteAppointmentAction(APPT_A_WITH_MEET_ID, "single");
      assert.equal(deleteRes.success, true);

      assert.equal(
        ctx.fetchCalls.filter((c) => c.method === "DELETE").length,
        2,
        "com syncEnabled=true, cancelar e apagar consulta sem Ultra devem apagar os eventos no Google",
      );
    },
  );
});
