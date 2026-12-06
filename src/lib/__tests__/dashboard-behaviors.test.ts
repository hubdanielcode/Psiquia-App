import test from "node:test";
import assert from "node:assert/strict";
import {
  WORKING_HOURS,
  buildUTC3Date,
  formatDateDDMMMMYYYY,
  formatDateISOKeyUTC3,
  formatHourUTC3,
  getUTC3Parts,
  getWeekDaysUTC3,
} from "../date-utils";
import { FREE_APPOINTMENT_LIMIT, canCreateAppointment } from "../billing";
import { cn } from "../utils";

interface MockAppointment {
  id: string;
  name: string;
  date: string;
  isPaid: boolean;
}

/**
 * Mirrors WeeklyScheduleGrid slot indexing logic (YYYY-MM-DD|HH in UTC-3)
 * and verifies boundary hours and overlapping slots.
 */
function buildSlotMap(appointments: MockAppointment[]) {
  const map = new Map<string, MockAppointment[]>();
  for (const appt of appointments) {
    const dateObj = new Date(appt.date);
    const key = `${formatDateISOKeyUTC3(dateObj)}|${getUTC3Parts(dateObj).hour}`;
    const existing = map.get(key);
    if (existing) {
      existing.push(appt);
    } else {
      map.set(key, [appt]);
    }
  }
  return map;
}

/**
 * Mirrors VirtualAssistantDrawer reminder filtering & DashboardWorkspace Pro gating rules.
 */
function computeAssistantReminders(
  appointments: MockAppointment[],
  now: Date,
  canUseAssistant = true
) {
  const todayKey = formatDateISOKeyUTC3(now);
  const windowStart = now.getTime() - 30 * 60 * 1000;
  const windowEnd = now.getTime() + 7 * 24 * 60 * 60 * 1000;

  const upcomingReminders = appointments
    .filter((a) => {
      const ts = new Date(a.date).getTime();
      return ts >= windowStart && ts <= windowEnd;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const paymentReminders = appointments
    .filter((a) => !a.isPaid)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const todayAppointments = appointments.filter(
    (a) => formatDateISOKeyUTC3(new Date(a.date)) === todayKey
  );

  const headerPendingCount = canUseAssistant
    ? upcomingReminders.length + paymentReminders.length
    : 0;

  return {
    upcomingReminders,
    paymentReminders,
    todayAppointments,
    headerPendingCount,
  };
}

/**
 * Mirrors BillingPanel usage bar calculation.
 */
function computeBillingUsagePercent(isPro: boolean, appointmentCount: number): number {
  return isPro
    ? 100
    : Math.min(100, Math.round((appointmentCount / FREE_APPOINTMENT_LIMIT) * 100));
}

test("weekly schedule grid places boundary hours and overlapping appointments in exact UTC-3 cells", () => {
  const weekDays = getWeekDaysUTC3(buildUTC3Date(2026, 11, 5, 10)); // Mon 30/11 .. Sun 06/12
  const mondayIso = weekDays[0].isoKey;
  const sundayIso = weekDays[6].isoKey;

  const appointments: MockAppointment[] = [
    {
      id: "1",
      name: "Paciente 08h",
      date: buildUTC3Date(2026, 10, 30, 8, 0).toISOString(),
      isPaid: false,
    },
    {
      id: "2",
      name: "Paciente 08h Conflito",
      date: buildUTC3Date(2026, 10, 30, 8, 0).toISOString(),
      isPaid: true,
    },
    {
      id: "3",
      name: "Paciente 20h Domingo",
      date: buildUTC3Date(2026, 11, 6, 20, 0).toISOString(),
      isPaid: false,
    },
  ];

  const slotMap = buildSlotMap(appointments);

  assert.equal(slotMap.get(`${mondayIso}|8`)?.length, 2);
  assert.equal(slotMap.get(`${sundayIso}|20`)?.length, 1);
  assert.equal(slotMap.get(`${sundayIso}|20`)?.[0].name, "Paciente 20h Domingo");

  // Every working hour row exists from 8..20
  assert.equal(WORKING_HOURS.includes(8), true);
  assert.equal(WORKING_HOURS.includes(20), true);
});

test("virtual assistant separates upcoming session reminders (next 7d + 30m grace), unpaid reminders, and gates badge for Free tier", () => {
  const now = buildUTC3Date(2026, 11, 5, 10, 0); // 05/Dezembro/2026 10:00 UTC-3

  const appointments: MockAppointment[] = [
    // Started 20 min ago -> INCLUDED in upcoming (within 30m grace) and unpaid
    {
      id: "just-started",
      name: "Ana Grace",
      date: buildUTC3Date(2026, 11, 5, 9, 40).toISOString(),
      isPaid: false,
    },
    // Started 2 hours ago -> EXCLUDED from upcoming, INCLUDED in unpaid payments
    {
      id: "past-unpaid",
      name: "Bruno Passado",
      date: buildUTC3Date(2026, 11, 5, 8, 0).toISOString(),
      isPaid: false,
    },
    // Tomorrow -> INCLUDED in upcoming, EXCLUDED from unpaid (already paid)
    {
      id: "tomorrow-paid",
      name: "Carla Amanhã",
      date: buildUTC3Date(2026, 11, 6, 15, 0).toISOString(),
      isPaid: true,
    },
    // 10 days from now -> EXCLUDED from 7-day upcoming, INCLUDED in unpaid
    {
      id: "far-future",
      name: "Diego Futuro",
      date: buildUTC3Date(2026, 11, 15, 11, 0).toISOString(),
      isPaid: false,
    },
  ];

  const proResult = computeAssistantReminders(appointments, now, true);
  assert.deepEqual(
    proResult.upcomingReminders.map((a) => a.id),
    ["just-started", "tomorrow-paid"]
  );
  assert.deepEqual(
    proResult.paymentReminders.map((a) => a.id),
    ["past-unpaid", "just-started", "far-future"]
  );
  assert.deepEqual(
    proResult.todayAppointments.map((a) => a.id),
    ["just-started", "past-unpaid"]
  );
  assert.equal(proResult.headerPendingCount, 5);

  // Free user never shows Assistant pending count badge
  const freeResult = computeAssistantReminders(appointments, now, false);
  assert.equal(freeResult.headerPendingCount, 0);
});

test("dashboard freemium usage bar and creation gate match FREE_APPOINTMENT_LIMIT", () => {
  assert.equal(computeBillingUsagePercent(false, 0), 0);
  assert.equal(computeBillingUsagePercent(false, 12), 48);
  assert.equal(computeBillingUsagePercent(false, 25), 100);
  assert.equal(computeBillingUsagePercent(false, 35), 100);
  assert.equal(computeBillingUsagePercent(true, 0), 100);

  assert.equal(canCreateAppointment(false, FREE_APPOINTMENT_LIMIT - 1), true);
  assert.equal(canCreateAppointment(false, FREE_APPOINTMENT_LIMIT), false);
  assert.equal(canCreateAppointment(true, FREE_APPOINTMENT_LIMIT + 100), true);
});

test("payment reminder message formats patient name, DD/MMMM/YYYY date, and UTC-3 time", () => {
  const dateObj = buildUTC3Date(2026, 11, 5, 14, 0);
  const text = `Olá Maria Silva, tudo bem? Passando para lembrar do pagamento referente à sua sessão do dia ${formatDateDDMMMMYYYY(
    dateObj
  )} às ${formatHourUTC3(dateObj)}. Qualquer dúvida estou à disposição!`;

  assert.ok(text.includes("Maria Silva"));
  assert.ok(text.includes("05/Dezembro/2026"));
  assert.ok(text.includes("14:00h"));
});

test("cn utility merges Tailwind classes, handles arrays/objects, and resolves conflicting utilities", () => {
  assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
  assert.equal(cn("text-sm", false && "font-bold", undefined, null, "text-lg"), "text-lg");
  assert.equal(cn(["rounded-lg", { "bg-red-500": true, hidden: false }]), "rounded-lg bg-red-500");
  assert.equal(cn(), "");
});
