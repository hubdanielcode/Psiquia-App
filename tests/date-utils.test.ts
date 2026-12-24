import test from "node:test";
import assert from "node:assert/strict";
import {
  PT_BR_MONTHS,
  PT_BR_WEEKDAYS,
  UTC_MINUS_3_OFFSET_MS,
  WORKING_HOURS,
  addDaysUTC3,
  addMonthsUTC3,
  buildUTC3Date,
  describeRelativeTimeUTC3,
  formatDateDDMMYY,
  formatDateISOKeyUTC3,
  formatHourLabel,
  formatHourUTC3,
  getUTC3Parts,
  getWeekDaysUTC3,
  isoDateToDDMMYY,
  parseDDMMYYToUTC3Date,
} from "@/shared/datetime/date-utils";

test("working hours cover 08:00h to 20:00h with strict 1-hour intervals", () => {
  assert.equal(WORKING_HOURS.length, 13);
  assert.equal(WORKING_HOURS[0], 8);
  assert.equal(WORKING_HOURS[WORKING_HOURS.length - 1], 20);
  for (let i = 1; i < WORKING_HOURS.length; i++) {
    assert.equal(WORKING_HOURS[i] - WORKING_HOURS[i - 1], 1);
  }
  assert.equal(UTC_MINUS_3_OFFSET_MS, -3 * 60 * 60 * 1000);
  assert.equal(PT_BR_MONTHS.length, 12);
  assert.equal(PT_BR_WEEKDAYS.length, 7);
});

test("round-trips all 12 months in DD/MM/YY strictly in UTC-3", () => {
  for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
    const built = buildUTC3Date(2026, monthIndex, 15, 11, 0);
    const formatted = formatDateDDMMYY(built);
    const mm = String(monthIndex + 1).padStart(2, "0");
    assert.equal(formatted, `15/${mm}/26`);

    const parsed = parseDDMMYYToUTC3Date(formatted, 11);
    assert.ok(parsed instanceof Date);
    assert.equal(parsed.getTime(), built.getTime());
    assert.equal(formatHourUTC3(parsed), "11:00h");
  }
});

test("preserves UTC-3 calendar date across UTC midnight, date-only ISO trap, and year-end rollovers", () => {
  // 31/12/26 at 22:00 UTC-3 = 01/01/27 01:00 UTC
  const lateDec31 = buildUTC3Date(2026, 11, 31, 22, 0);
  assert.equal(lateDec31.toISOString(), "2027-01-01T01:00:00.000Z");
  assert.equal(formatDateDDMMYY(lateDec31), "31/12/26");
  assert.equal(formatDateISOKeyUTC3(lateDec31), "2026-12-31");
  assert.equal(formatHourUTC3(lateDec31), "22:00h");

  // 31/12/26 at 20:00 UTC-3 (last working slot) = 23:00 UTC same day
  const lastWorkingSlot = parseDDMMYYToUTC3Date("31/12/26", 20);
  assert.ok(lastWorkingSlot);
  assert.equal(lastWorkingSlot.toISOString(), "2026-12-31T23:00:00.000Z");
  assert.equal(formatDateDDMMYY(lastWorkingSlot), "31/12/26");

  // 01/01/27 at 00:30 UTC is still 31/12/26 21:30 UTC-3
  const earlyUtcJan1 = new Date("2027-01-01T00:30:00.000Z");
  assert.equal(formatDateDDMMYY(earlyUtcJan1), "31/12/26");
  assert.equal(formatHourUTC3(earlyUtcJan1), "21:30h");

  // Date-only ISO string trap: raw new Date("2026-12-05") is UTC midnight = Dec 04 21:00 UTC-3,
  // whereas isoDateToDDMMYY + parseDDMMYYToUTC3Date preserves 05/12/26
  const rawIsoDate = new Date("2026-12-05");
  assert.equal(formatDateDDMMYY(rawIsoDate), "04/12/26");
  assert.equal(formatHourUTC3(rawIsoDate), "21:00h");

  const safeFormatted = isoDateToDDMMYY("2026-12-05");
  assert.equal(safeFormatted, "05/12/26");
  const safeParsed = parseDDMMYYToUTC3Date(safeFormatted!, 8);
  assert.ok(safeParsed);
  assert.equal(formatDateISOKeyUTC3(safeParsed), "2026-12-05");
});

test("handles leap years accurately and rejects impossible calendar dates", () => {
  assert.ok(parseDDMMYYToUTC3Date("29/02/24", 10) instanceof Date);
  assert.ok(parseDDMMYYToUTC3Date("29/02/28", 10) instanceof Date);
  assert.ok(parseDDMMYYToUTC3Date("29/02/00", 10) instanceof Date);
  assert.equal(parseDDMMYYToUTC3Date("29/02/26", 10), null);
  assert.equal(parseDDMMYYToUTC3Date("31/04/26", 10), null);
  assert.equal(parseDDMMYYToUTC3Date("31/06/26", 10), null);
  assert.equal(parseDDMMYYToUTC3Date("00/01/26", 10), null);
  assert.equal(parseDDMMYYToUTC3Date("32/01/26", 10), null);
  assert.equal(parseDDMMYYToUTC3Date("05/13/26", 10), null);
  assert.equal(parseDDMMYYToUTC3Date("05/00/26", 10), null);

  assert.equal(isoDateToDDMMYY("2024-02-29"), "29/02/24");
  assert.equal(isoDateToDDMMYY("2028-02-29"), "29/02/28");
  assert.equal(isoDateToDDMMYY("2026-02-29"), null);
  assert.equal(isoDateToDDMMYY("2026-04-31"), null);
  assert.equal(isoDateToDDMMYY("2026-13-01"), null);
  assert.equal(isoDateToDDMMYY("20260-12-05"), null);
  assert.equal(isoDateToDDMMYY("not-a-date"), null);
});

test("accepts 0..23 general hours, trims whitespace, and rejects malformed or legacy inputs", () => {
  const trimmed = parseDDMMYYToUTC3Date("  07/03/26  ", 9);
  assert.ok(trimmed instanceof Date);
  assert.equal(formatDateDDMMYY(trimmed), "07/03/26");

  // General-purpose parser allows 0..23 hours and 0..59 minutes (8..20 restriction lives in Zod schema)
  const midnight = parseDDMMYYToUTC3Date("07/03/26", 0);
  const lateNight = parseDDMMYYToUTC3Date("07/03/26", 23, 59);
  assert.ok(midnight && getUTC3Parts(midnight).hour === 0 && getUTC3Parts(midnight).minute === 0);
  assert.ok(lateNight && getUTC3Parts(lateNight).hour === 23 && getUTC3Parts(lateNight).minute === 59);

  // Single-digit day, 4-digit year, legacy DD/MMMM/YYYY, invalid hours & minutes
  assert.equal(parseDDMMYYToUTC3Date("7/03/26", 9), null);
  assert.equal(parseDDMMYYToUTC3Date("07/3/26", 9), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/2026", 9), null);
  assert.equal(parseDDMMYYToUTC3Date("07/Março/2026", 9), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/26", -1), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/26", 24), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/26", 10.5), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/26", 10, -1), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/26", 10, 60), null);
  assert.equal(parseDDMMYYToUTC3Date("07/03/26", 10, 15.5), null);
});

test("getWeekDaysUTC3 aligns weeks Monday-to-Sunday across Sunday anchors and year boundaries", () => {
  // Sunday 06/12/26 -> week of Mon 30/11/26 .. Sun 06/12/26
  const sunday = buildUTC3Date(2026, 11, 6, 10);
  const weekFromSunday = getWeekDaysUTC3(sunday);
  assert.equal(weekFromSunday.length, 7);
  assert.equal(weekFromSunday[0].weekdayShort, "Seg");
  assert.equal(weekFromSunday[0].weekdayFull, "Segunda-feira");
  assert.equal(weekFromSunday[0].isoKey, "2026-11-30");
  assert.equal(weekFromSunday[6].weekdayShort, "Dom");
  assert.equal(weekFromSunday[6].weekdayFull, "Domingo");
  assert.equal(weekFromSunday[6].isoKey, "2026-12-06");
  assert.equal(weekFromSunday[6].dayNumber, "06");
  assert.equal(weekFromSunday[6].monthShort, "Dez");

  // Monday 30/11/26 -> same week
  const monday = buildUTC3Date(2026, 10, 30, 8);
  const weekFromMonday = getWeekDaysUTC3(monday);
  assert.equal(weekFromMonday[0].isoKey, "2026-11-30");
  assert.equal(weekFromMonday[6].isoKey, "2026-12-06");

  // Cross-year week containing Thursday 31/12/26 -> Mon 28/12/26 .. Sun 03/01/27
  const dec31 = buildUTC3Date(2026, 11, 31, 12);
  const crossYearWeek = getWeekDaysUTC3(dec31);
  assert.equal(crossYearWeek[0].isoKey, "2026-12-28");
  assert.equal(crossYearWeek[0].formatted, "28/12/26");
  assert.equal(crossYearWeek[6].isoKey, "2027-01-03");
  assert.equal(crossYearWeek[6].formatted, "03/01/27");
  assert.equal(crossYearWeek[6].dayNumber, "03");
  assert.equal(crossYearWeek[6].monthShort, "Jan");
});

test("addDaysUTC3 shifts dates forward and backward while preserving UTC-3 clock time", () => {
  const jan1 = buildUTC3Date(2027, 0, 1, 9, 30);
  const prevDay = addDaysUTC3(jan1, -1);
  assert.equal(formatDateISOKeyUTC3(prevDay), "2026-12-31");
  assert.equal(getUTC3Parts(prevDay).hour, 9);
  assert.equal(getUTC3Parts(prevDay).minute, 30);

  const feb28Leap = buildUTC3Date(2024, 1, 28, 14, 0);
  const feb29Leap = addDaysUTC3(feb28Leap, 1);
  assert.equal(formatDateISOKeyUTC3(feb29Leap), "2024-02-29");
  assert.equal(getUTC3Parts(feb29Leap).hour, 14);
});

test("addMonthsUTC3 shifts months in UTC-3 with month-end clamping and year rollover", () => {
  const jan31 = buildUTC3Date(2026, 0, 31, 20, 15);
  assert.equal(formatDateISOKeyUTC3(addMonthsUTC3(jan31, 1)), "2026-02-28");
  assert.equal(formatDateISOKeyUTC3(addMonthsUTC3(jan31, 2)), "2026-03-31");
  assert.equal(formatDateISOKeyUTC3(addMonthsUTC3(jan31, 3)), "2026-04-30");
  assert.equal(getUTC3Parts(addMonthsUTC3(jan31, 1)).hour, 20);
  assert.equal(getUTC3Parts(addMonthsUTC3(jan31, 1)).minute, 15);

  const dec15 = buildUTC3Date(2026, 11, 15, 21, 0);
  assert.equal(formatDateISOKeyUTC3(addMonthsUTC3(dec15, 1)), "2027-01-15");
  assert.equal(formatDateISOKeyUTC3(addMonthsUTC3(dec15, -1)), "2026-11-15");
});

test("describeRelativeTimeUTC3 formats imminent, started, today, tomorrow, past, and future sessions", () => {
  const now = buildUTC3Date(2026, 11, 5, 10, 0);

  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 10, 0), now),
    "Começa agora"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 10, 1), now),
    "Começa agora"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 10, 25), now),
    "Começa em 25 min"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 10, 59), now),
    "Começa em 59 min"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 11, 0), now),
    "Hoje às 11:00h (em 1h)"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 9, 59), now),
    "Hoje às 09:59h (já iniciada)"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 9, 45), now),
    "Hoje às 09:45h (já iniciada)"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 5, 13, 0), now),
    "Hoje às 13:00h (em 3h)"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 6, 8, 0), now),
    "Amanhã às 08:00h"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 10, 15, 0), now),
    "10/12/26 às 15:00h"
  );
  assert.equal(
    describeRelativeTimeUTC3(buildUTC3Date(2026, 11, 4, 14, 0), now),
    "04/12/26 às 14:00h"
  );
});

test("formatHourLabel and formatHourUTC3 pad hours and minutes cleanly", () => {
  assert.equal(formatHourLabel(8), "08:00h");
  assert.equal(formatHourLabel(8, 30), "08:30h");
  assert.equal(formatHourLabel(9, 5), "09:05h");
  assert.equal(formatHourLabel(12), "12:00h");
  assert.equal(formatHourLabel(20), "20:00h");

  assert.equal(formatHourUTC3(buildUTC3Date(2026, 11, 5, 8, 5)), "08:05h");
  assert.equal(formatHourUTC3(buildUTC3Date(2026, 11, 5, 14, 30)), "14:30h");
});
