import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SCHEDULE_CONFIG } from "@/modules/clinical/domain/clinic-utils";
import { mapBlockedSlotRow, mapScheduleConfigRow } from "../src/shared/schedule/schedule-mappers";
import { serializeAppointment } from "../src/shared/contracts/appointments.dto";
import { formatReceiptNumber } from "../src/shared/billing/receipt-utils";
import { getAppBaseUrl } from "../src/shared/config/app-url";
import { normalizePatientNameKey } from "../src/modules/patients/domain/patient-name";

function withEnv(vars: Record<string, string | undefined>, fn: () => void): void {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("mapScheduleConfigRow falls back to DEFAULT_SCHEDULE_CONFIG when row is null or undefined", () => {
  assert.deepEqual(mapScheduleConfigRow(null), DEFAULT_SCHEDULE_CONFIG);
  assert.deepEqual(mapScheduleConfigRow(undefined), DEFAULT_SCHEDULE_CONFIG);
});

test("mapScheduleConfigRow preserves custom values and falls back on empty workingDays", () => {
  const result = mapScheduleConfigRow({
    workStartMinutes: 420,
    workEndMinutes: 1260,
    slotDurationMinutes: 50,
    workingDays: [],
  });
  assert.equal(result.workStartMinutes, 420);
  assert.equal(result.workEndMinutes, 1260);
  assert.equal(result.slotDurationMinutes, 50);
  assert.deepEqual(result.workingDays, DEFAULT_SCHEDULE_CONFIG.workingDays);

  const customDays = mapScheduleConfigRow({
    workStartMinutes: 480,
    workEndMinutes: 1080,
    slotDurationMinutes: 45,
    workingDays: [1, 3, 5],
  });
  assert.deepEqual(customDays.workingDays, [1, 3, 5]);
});

test("mapBlockedSlotRow copies only public blocked-slot DTO fields", () => {
  const mapped = mapBlockedSlotRow({
    id: "slot-1",
    title: "Almoço",
    dayOfWeek: 2,
    dateIso: null,
    startMinutes: 720,
    endMinutes: 780,
  });
  assert.deepEqual(mapped, {
    id: "slot-1",
    title: "Almoço",
    dayOfWeek: 2,
    dateIso: null,
    startMinutes: 720,
    endMinutes: 780,
  });
});

test("serializeAppointment normalizes confirmationStatus and formats dates as ISO strings", () => {
  const date = new Date("2026-05-10T15:00:00.000Z");
  const reminder = new Date("2026-05-09T15:00:00.000Z");
  const dto = serializeAppointment({
    id: "appt-12345678",
    name: "Paciente Teste",
    date,
    durationMinutes: 50,
    isPaid: true,
    priceCents: 20000,
    phone: "5511999999999",
    notes: "Primeira sessão",
    confirmationStatus: "confirmed",
    reminderSentAt: reminder,
    googleEventId: "evt-1",
    meetLink: "https://meet.google.com/abc-defg-hij",
    whatsappCallLink: null,
    patientId: "pat-1",
    seriesId: null,
    created_at: date,
    updated_at: date,
  });

  assert.equal(dto.date, "2026-05-10T15:00:00.000Z");
  assert.equal(dto.reminderSentAt, "2026-05-09T15:00:00.000Z");
  assert.equal(dto.confirmationStatus, "CONFIRMED");
  assert.equal(dto.whatsappCallLink, null);

  const fallbackDto = serializeAppointment({
    id: "appt-2",
    name: "Sem Status",
    date,
    durationMinutes: 60,
    isPaid: false,
    priceCents: null,
    phone: null,
    notes: null,
    confirmationStatus: "UNKNOWN_VALUE",
    patientId: null,
    seriesId: null,
    created_at: date,
    updated_at: date,
  });
  assert.equal(fallbackDto.confirmationStatus, "PENDING");
  assert.equal(fallbackDto.reminderSentAt, null);
  assert.equal(fallbackDto.googleEventId, null);
});

test("formatReceiptNumber returns the 8-character uppercase prefix", () => {
  assert.equal(formatReceiptNumber("a1b2c3d4-e5f6-7890-abcd-ef1234567890"), "A1B2C3D4");
  assert.equal(formatReceiptNumber("xyz"), "XYZ");
  assert.equal(formatReceiptNumber(""), "");
});

test("normalizePatientNameKey strips accents, collapses spaces, and lowercases", () => {
  assert.equal(normalizePatientNameKey("  João   Ávila  "), "joao avila");
  assert.equal(normalizePatientNameKey("MARIA JOSÉ"), "maria jose");
  assert.equal(normalizePatientNameKey(""), "");
});

test("getAppBaseUrl prioritizes NEXT_PUBLIC_APP_URL, AUTH_URL, Vercel hosts, and localhost", () => {
  withEnv(
    {
      NEXT_PUBLIC_APP_URL: "https://psiquia.com.br///",
      AUTH_URL: "https://auth.example.com",
      VERCEL_PROJECT_PRODUCTION_URL: "prod.vercel.app",
      VERCEL_URL: "preview.vercel.app",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://psiquia.com.br");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: undefined,
      AUTH_URL: "https://auth.example.com/",
      VERCEL_PROJECT_PRODUCTION_URL: "prod.vercel.app",
      VERCEL_URL: undefined,
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://auth.example.com");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: undefined,
      AUTH_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: "prod.vercel.app",
      VERCEL_URL: "preview.vercel.app",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://prod.vercel.app");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: undefined,
      AUTH_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: undefined,
      VERCEL_URL: undefined,
    },
    () => {
      assert.equal(getAppBaseUrl(), "http://localhost:3000");
    },
  );
});
