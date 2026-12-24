import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SCHEDULE_CONFIG,
  MAX_RECURRENCE_OCCURRENCES,
  checkScheduleAvailabilityForDate,
  cleanCPF,
  findOverlappingAppointment,
  formatAppointmentConflictMessage,
  formatCPF,
  formatMinutesToHHMM,
  formatMinutesToTimeLabel,
  generateRecurrenceDates,
  generateScheduleSlots,
  getSlotBlockReason,
  isValidCPF,
  parseHHMMToMinutes,
  resolveGridRowMinutes,
} from "@/modules/clinical/domain/clinic-utils";
import {
  blockedSlotSchema,
  scheduleConfigSchema,
} from "@/modules/schedule/presentation/schemas/schedule.schema";
import {
  flexibleAppointmentInputSchema,
} from "@/modules/appointments/presentation/schemas/appointment.schema";
import {
  patientInputSchema,
} from "@/modules/patients/presentation/schemas/patient.schema";
import { buildUTC3Date, formatDateDDMMYY, getUTC3Parts } from "@/shared/datetime/date-utils";

test("CPF validation and formatting enforce Modulo-11 check digits", () => {
  assert.equal(isValidCPF("52998224725"), true);
  assert.equal(isValidCPF("529.982.247-25"), true);
  // Hits rem === 10 -> check digit 0 branch on second check digit
  assert.equal(isValidCPF("012.345.678-90"), true);
  assert.equal(isValidCPF("012.345.678-91"), false);
  assert.equal(cleanCPF("529.982.247-25"), "52998224725");
  assert.equal(formatCPF("52998224725"), "529.982.247-25");
  assert.equal(formatCPF("12345"), "12345");

  for (const invalid of ["", "11111111111", "000.000.000-00", "52998224726", "1234567890", null]) {
    assert.equal(isValidCPF(invalid), false, `Expected CPF=${String(invalid)} to be invalid`);
  }
});

test("generateScheduleSlots produces default 08:00-20:00 hourly slots and custom 30/45/50 min slots", () => {
  const defaultSlots = generateScheduleSlots(DEFAULT_SCHEDULE_CONFIG);
  assert.equal(defaultSlots.length, 13);
  assert.equal(defaultSlots[0].label, "08:00h");
  assert.equal(defaultSlots[defaultSlots.length - 1].label, "20:00h");

  const halfHourSlots = generateScheduleSlots({
    workStartMinutes: 420, // 07:00
    workEndMinutes: 540, // 09:00
    slotDurationMinutes: 30,
    workingDays: [1, 2, 3, 4, 5],
  });
  assert.deepEqual(
    halfHourSlots.map((s) => s.label),
    ["07:00h", "07:30h", "08:00h", "08:30h", "09:00h"]
  );

  // 45-min and 50-min slots (non-divisible ranges)
  const slots45 = generateScheduleSlots({
    workStartMinutes: 480, // 08:00
    workEndMinutes: 600, // 10:00
    slotDurationMinutes: 45,
    workingDays: [1, 2, 3, 4, 5],
  });
  assert.deepEqual(
    slots45.map((s) => s.label),
    ["08:00h", "08:45h", "09:30h"]
  );

  const slots50 = generateScheduleSlots({
    workStartMinutes: 480, // 08:00
    workEndMinutes: 600, // 10:00
    slotDurationMinutes: 50,
    workingDays: [1, 2, 3, 4, 5],
  });
  assert.deepEqual(
    slots50.map((s) => s.label),
    ["08:00h", "08:50h", "09:40h"]
  );

  assert.equal(formatMinutesToTimeLabel(510), "08:30h");
  assert.equal(formatMinutesToHHMM(510), "08:30");
  assert.equal(parseHHMMToMinutes("08:30"), 510);
  assert.equal(parseHHMMToMinutes("25:00"), null);

  assert.equal(resolveGridRowMinutes(510, halfHourSlots), 510); // exact match
  assert.equal(resolveGridRowMinutes(500, halfHourSlots), 510); // nearest slot
  assert.equal(resolveGridRowMinutes(540, []), null);

  // Invalid step falls back to 60 and clamps bounds to 06:00..22:00
  const clamped = generateScheduleSlots({
    workStartMinutes: 0,
    workEndMinutes: 24 * 60,
    slotDurationMinutes: 17,
    workingDays: [1],
  });
  assert.equal(clamped[0].totalMinutes, 360);
  assert.equal(clamped[clamped.length - 1].totalMinutes, 22 * 60);
});

test("getSlotBlockReason detects inactive weekdays, recurring weekly blocks, and specific holiday dates", () => {
  const config = {
    workStartMinutes: 480,
    workEndMinutes: 1080,
    slotDurationMinutes: 60,
    workingDays: [1, 2, 3, 4, 5], // Mon-Fri only
  };

  const blocks = [
    {
      id: "b1",
      title: "Almoço",
      dayOfWeek: 1, // Monday
      dateIso: null,
      startMinutes: 720, // 12:00
      endMinutes: 780, // 13:00
    },
    {
      id: "b2",
      title: "Natal",
      dayOfWeek: null,
      dateIso: "2026-12-25",
      startMinutes: 0,
      endMinutes: 1440,
    },
  ];

  // Sunday (dayOfWeek 0) -> blocked as inactive weekday
  assert.equal(
    getSlotBlockReason("2026-12-06", 0, 540, 60, config, blocks),
    "Dia sem atendimento"
  );

  // Monday 12:00 -> Almoço
  assert.equal(
    getSlotBlockReason("2026-12-07", 1, 720, 60, config, blocks),
    "Almoço"
  );

  // Monday 13:00 -> open (non-overlapping boundary)
  assert.equal(
    getSlotBlockReason("2026-12-07", 1, 780, 60, config, blocks),
    null
  );

  // Friday Dec 25 -> Natal
  assert.equal(
    getSlotBlockReason("2026-12-25", 5, 600, 60, config, blocks),
    "Natal"
  );

  // checkScheduleAvailabilityForDate validates concrete UTC-3 Dates end-to-end
  assert.ok(
    checkScheduleAvailabilityForDate(
      buildUTC3Date(2026, 11, 6, 10, 0), // Sunday 10:00
      60,
      config,
      blocks
    )?.includes("Domingo")
  );
  assert.ok(
    checkScheduleAvailabilityForDate(
      buildUTC3Date(2026, 11, 7, 19, 0), // Monday 19:00 (> 18:00 workEnd)
      60,
      config,
      blocks
    )?.includes("fora do seu expediente")
  );
  assert.ok(
    checkScheduleAvailabilityForDate(
      buildUTC3Date(2026, 11, 7, 12, 0), // Monday 12:00 (Almoço)
      60,
      config,
      blocks
    )?.includes("Almoço")
  );
  assert.ok(
    checkScheduleAvailabilityForDate(
      buildUTC3Date(2026, 11, 25, 10, 0), // Friday Dec 25 (Natal)
      60,
      config,
      blocks
    )?.includes("Natal")
  );
  assert.equal(
    checkScheduleAvailabilityForDate(
      buildUTC3Date(2026, 11, 7, 14, 0), // Monday 14:00 (open)
      60,
      config,
      blocks
    ),
    null
  );
});

test("findOverlappingAppointment blocks exact/partial overlaps, allows adjacent slots, and excludes self on edit", () => {
  const existing = [
    {
      id: "appt-1",
      name: "Marina Silva",
      date: buildUTC3Date(2026, 11, 4, 10, 0), // 04/Dez/2026 10:00 (30m -> 10:00..10:30)
      durationMinutes: 30,
    },
    {
      id: "appt-2",
      name: "Carlos Souza",
      date: buildUTC3Date(2026, 11, 4, 11, 0), // 04/Dez/2026 11:00 (60m -> 11:00..12:00)
      durationMinutes: 60,
    },
  ];

  // Exact same slot on 04/12 at 10:00 -> conflict with Marina Silva
  const exactConflict = findOverlappingAppointment(
    buildUTC3Date(2026, 11, 4, 10, 0),
    30,
    existing
  );
  assert.equal(exactConflict?.id, "appt-1");
  assert.ok(
    formatAppointmentConflictMessage(exactConflict!).includes("Marina Silva")
  );
  assert.ok(
    formatAppointmentConflictMessage(exactConflict!).includes("10:00h")
  );

  // Partial overlap: 10:30 for 60m (10:30..11:30) overlaps Carlos at 11:00..12:00
  const partialConflict = findOverlappingAppointment(
    buildUTC3Date(2026, 11, 4, 10, 30),
    60,
    existing
  );
  assert.equal(partialConflict?.id, "appt-2");

  // Adjacent non-overlapping slot: 10:30 for 30m (10:30..11:00) fits cleanly between 10:00..10:30 and 11:00..12:00
  assert.equal(
    findOverlappingAppointment(
      buildUTC3Date(2026, 11, 4, 10, 30),
      30,
      existing
    ),
    null
  );

  // Editing appt-1 itself (extending 10:00 from 30m to 60m) must exclude appt-1
  assert.equal(
    findOverlappingAppointment(
      buildUTC3Date(2026, 11, 4, 10, 0),
      60,
      existing,
      "appt-1"
    ),
    null
  );

  // Moving appt-1 onto Carlos's 11:00 slot still conflicts with appt-2
  assert.equal(
    findOverlappingAppointment(
      buildUTC3Date(2026, 11, 4, 11, 0),
      30,
      existing,
      "appt-1"
    )?.id,
    "appt-2"
  );
});

test("generateRecurrenceDates builds WEEKLY, BIWEEKLY, and MONTHLY UTC-3 dates accurately", () => {
  const start = buildUTC3Date(2026, 11, 28, 14, 30); // 28/12/26 14:30 UTC-3

  const weekly = generateRecurrenceDates(start, "WEEKLY", 3);
  assert.equal(weekly.length, 3);
  assert.equal(formatDateDDMMYY(weekly[0]), "28/12/26");
  assert.equal(formatDateDDMMYY(weekly[1]), "04/01/27");
  assert.equal(formatDateDDMMYY(weekly[2]), "11/01/27");
  assert.equal(getUTC3Parts(weekly[2]).hour, 14);
  assert.equal(getUTC3Parts(weekly[2]).minute, 30);

  const biweekly = generateRecurrenceDates(start, "BIWEEKLY", 2);
  assert.equal(formatDateDDMMYY(biweekly[1]), "11/01/27");

  // Monthly anchored to Jan 31 clamps Feb to 28 and restores Mar 31 & Apr 30
  const jan31 = buildUTC3Date(2026, 0, 31, 19, 0);
  const monthly = generateRecurrenceDates(jan31, "MONTHLY", 4);
  assert.equal(monthly.length, 4);
  assert.equal(formatDateDDMMYY(monthly[0]), "31/01/26");
  assert.equal(formatDateDDMMYY(monthly[1]), "28/02/26");
  assert.equal(formatDateDDMMYY(monthly[2]), "31/03/26");
  assert.equal(formatDateDDMMYY(monthly[3]), "30/04/26");
  assert.equal(getUTC3Parts(monthly[1]).hour, 19);
  assert.equal(getUTC3Parts(monthly[1]).minute, 0);

  // Leap year Feb 29 clamping
  const leapStart = buildUTC3Date(2028, 0, 31, 10, 0);
  const leapMonthly = generateRecurrenceDates(leapStart, "MONTHLY", 2);
  assert.equal(formatDateDDMMYY(leapMonthly[1]), "29/02/28");

  const capped = generateRecurrenceDates(start, "WEEKLY", 99);
  assert.equal(capped.length, MAX_RECURRENCE_OCCURRENCES);
});

test("Phase 1 Zod schemas validate patients, schedule config, blocked slots, and flexible appointments", () => {
  const validPatient = patientInputSchema.safeParse({
    name: "  Marina Albuquerque ",
    phone: "(11) 99999-8888",
    email: "MARINA@Example.com",
    cpf: "529.982.247-25",
    defaultPriceCents: 22000,
    packageCredits: 4,
  });
  assert.equal(validPatient.success, true);
  if (validPatient.success) {
    assert.equal(validPatient.data.cpf, "52998224725");
    assert.equal(validPatient.data.email, "marina@example.com");
    assert.equal(validPatient.data.packageTotal, 4);
  }

  assert.equal(
    patientInputSchema.safeParse({ name: "Teste", cpf: "111.111.111-11" }).success,
    false
  );

  assert.equal(
    scheduleConfigSchema.safeParse({
      workStartMinutes: 480,
      workEndMinutes: 1080,
      slotDurationMinutes: 50,
      workingDays: [1, 2, 3, 4, 5],
    }).success,
    true
  );
  assert.equal(
    scheduleConfigSchema.safeParse({
      workStartMinutes: 600,
      workEndMinutes: 540,
      slotDurationMinutes: 60,
      workingDays: [1],
    }).success,
    false
  );

  assert.equal(
    blockedSlotSchema.safeParse({
      title: "Almoço",
      dayOfWeek: 1,
      startMinutes: 720,
      endMinutes: 780,
    }).success,
    true
  );
  assert.equal(
    blockedSlotSchema.safeParse({
      title: "Sem dia",
      startMinutes: 720,
      endMinutes: 780,
    }).success,
    false
  );

  const flex = flexibleAppointmentInputSchema.safeParse({
    name: "Bruno Matias",
    dateFormatted: "07/12/26",
    hour: 7,
    minute: 30,
    durationMinutes: 45,
    isPaid: true,
    recurrence: { frequency: "WEEKLY", occurrences: 4 },
  });
  assert.equal(flex.success, true);
  if (flex.success) {
    assert.equal(flex.data.durationMinutes, 45);
    assert.equal(getUTC3Parts(flex.data.date).hour, 7);
    assert.equal(getUTC3Parts(flex.data.date).minute, 30);
    assert.equal(flex.data.recurrence?.occurrences, 4);
  }
});
