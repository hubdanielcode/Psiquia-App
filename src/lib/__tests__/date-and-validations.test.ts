import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUTC3Date,
  formatDateDDMMMMYYYY,
  formatHourUTC3,
  getUTC3Parts,
  getWeekDaysUTC3,
  isoDateToDDMMMMYYYY,
  parseDDMMMMYYYYToUTC3Date,
} from "../date-utils";
import { appointmentInputSchema } from "../validations";
import { getFriendlyErrorMessage } from "../friendly-errors";

test("formats and parses DD/MMMM/YYYY strictly in UTC-3", () => {
  const date = buildUTC3Date(2026, 11, 5, 14); // 05/Dezembro/2026 14:00 UTC-3 = 17:00 UTC
  assert.equal(date.toISOString(), "2026-12-05T17:00:00.000Z");
  assert.equal(formatDateDDMMMMYYYY(date), "05/Dezembro/2026");
  assert.equal(formatHourUTC3(date), "14:00h");

  const parsed = parseDDMMMMYYYYToUTC3Date("05/Dezembro/2026", 14);
  assert.ok(parsed instanceof Date);
  assert.equal(parsed.toISOString(), "2026-12-05T17:00:00.000Z");
});

test("rejects impossible calendar dates like 31/Fevereiro/2026", () => {
  const invalid = parseDDMMMMYYYYToUTC3Date("31/Fevereiro/2026", 10);
  assert.equal(invalid, null);

  const result = appointmentInputSchema.safeParse({
    name: "Maria Silva",
    dateFormatted: "31/Fevereiro/2026",
    hour: 10,
  });
  assert.equal(result.success, false);
});

test("rejects empty patient name and out-of-bounds working hours", () => {
  const emptyName = appointmentInputSchema.safeParse({
    name: "   ",
    dateFormatted: "05/Dezembro/2026",
    hour: 10,
  });
  assert.equal(emptyName.success, false);

  const tooEarly = appointmentInputSchema.safeParse({
    name: "João Souza",
    dateFormatted: "05/Dezembro/2026",
    hour: 7,
  });
  assert.equal(tooEarly.success, false);

  const tooLate = appointmentInputSchema.safeParse({
    name: "João Souza",
    dateFormatted: "05/Dezembro/2026",
    hour: 21,
  });
  assert.equal(tooLate.success, false);
});

test("accepts valid appointment at boundary hours 08:00h and 20:00h", () => {
  const eightAm = appointmentInputSchema.safeParse({
    name: "Ana Costa",
    dateFormatted: "07/Março/2026",
    hour: 8,
    isPaid: false,
  });
  assert.equal(eightAm.success, true);
  if (eightAm.success) {
    assert.ok(eightAm.data.date instanceof Date);
    assert.equal(getUTC3Parts(eightAm.data.date).hour, 8);
    assert.equal(eightAm.data.dateFormatted, "07/Março/2026");
  }

  const eightPm = appointmentInputSchema.safeParse({
    name: "Carlos Lima",
    dateFormatted: "07/Março/2026",
    hour: 20,
    isPaid: true,
  });
  assert.equal(eightPm.success, true);
  if (eightPm.success) {
    assert.equal(getUTC3Parts(eightPm.data.date).hour, 20);
  }
});

test("week helper returns 7 days starting on Monday in UTC-3", () => {
  const anchor = buildUTC3Date(2026, 11, 5, 10); // Saturday 05/12/2026
  const week = getWeekDaysUTC3(anchor);
  assert.equal(week.length, 7);
  assert.equal(week[0].weekdayShort, "Seg");
  assert.equal(week[0].isoKey, "2026-11-30");
  assert.equal(week[6].weekdayShort, "Dom");
  assert.equal(week[6].isoKey, "2026-12-06");
  assert.equal(isoDateToDDMMMMYYYY("2026-12-05"), "05/Dezembro/2026");
});

test("translates technical Prisma and network errors into friendly PT-BR messages", () => {
  const dbDown = getFriendlyErrorMessage({ code: "P1001", message: "Can't reach database server" });
  assert.ok(dbDown.includes("conectar ao servidor"));
  assert.ok(!dbDown.includes("P1001"));

  const duplicate = getFriendlyErrorMessage({ code: "P2002", message: "Unique constraint failed" });
  assert.ok(duplicate.includes("Já existe um cadastro"));
  assert.ok(!duplicate.includes("P2002"));

  const unknown = getFriendlyErrorMessage(new Error("SQLITE_BUSY: raw stack"));
  assert.ok(unknown.includes("Ops!"));
  assert.ok(!unknown.includes("SQLITE_BUSY"));
});
