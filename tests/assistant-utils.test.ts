import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_APPOINTMENT_PRICE_CENTS,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  computeFinancialSummary,
  findFreeSlotsInRange,
  formatBRL,
  formatCentsForInput,
  normalizeBrazilWhatsAppPhone,
  parseBRLInputToCents,
} from "@/modules/assistant/domain/assistant-utils";
import { buildUTC3Date } from "@/shared/datetime/date-utils";

test("normalizeBrazilWhatsAppPhone handles Brazilian, international E.164, and invalid numbers", () => {
  assert.equal(normalizeBrazilWhatsAppPhone("(11) 99999-8888"), "5511999998888");
  assert.equal(normalizeBrazilWhatsAppPhone("11 3222-4444"), "551132224444");
  assert.equal(normalizeBrazilWhatsAppPhone("011 3222-4444"), "551132224444");
  assert.equal(normalizeBrazilWhatsAppPhone("011 98765-4321"), "5511987654321");
  assert.equal(normalizeBrazilWhatsAppPhone("+55 (21) 98888-7777"), "5521988887777");
  assert.equal(normalizeBrazilWhatsAppPhone("005511999998888"), "5511999998888");
  // Exact 12-digit and 15-digit E.164 boundaries
  assert.equal(normalizeBrazilWhatsAppPhone("551132224444"), "551132224444");
  assert.equal(normalizeBrazilWhatsAppPhone("123456789012345"), "123456789012345");

  for (const invalid of ["", "   ", "12345", "999999999", "1234567890123456", "abc", null, undefined]) {
    assert.equal(normalizeBrazilWhatsAppPhone(invalid), null, `Expected ${String(invalid)} to normalize to null`);
  }
});

test("formatBRL, formatCentsForInput, and parseBRLInputToCents handle formatting, rounding, and boundaries", () => {
  assert.equal(formatBRL(0), "R$ 0,00");
  assert.equal(formatBRL(2990), "R$ 29,90");
  assert.equal(formatBRL(125050), "R$ 1.250,50");
  assert.equal(formatBRL(MAX_APPOINTMENT_PRICE_CENTS), "R$ 100.000,00");
  assert.equal(formatBRL(-1500), "-R$ 15,00");
  assert.equal(formatBRL(199.6), "R$ 2,00");
  assert.equal(formatBRL(Number.NaN), "R$ 0,00");
  assert.equal(formatBRL(Number.POSITIVE_INFINITY), "R$ 0,00");

  assert.equal(formatCentsForInput(20000), "200,00");
  assert.equal(formatCentsForInput(2990), "29,90");
  assert.equal(formatCentsForInput(0), "0,00");
  assert.equal(formatCentsForInput(-500), "0,00");
  assert.equal(formatCentsForInput(null), "");
  assert.equal(formatCentsForInput(undefined), "");
  assert.equal(formatCentsForInput(Number.NaN), "");

  assert.deepEqual(parseBRLInputToCents(null), { valid: true, cents: null });
  assert.deepEqual(parseBRLInputToCents(undefined), { valid: true, cents: null });
  assert.deepEqual(parseBRLInputToCents(""), { valid: true, cents: null });
  assert.deepEqual(parseBRLInputToCents("   "), { valid: true, cents: null });
  assert.deepEqual(parseBRLInputToCents("0"), { valid: true, cents: 0 });
  assert.deepEqual(parseBRLInputToCents("0,00"), { valid: true, cents: 0 });
  assert.deepEqual(parseBRLInputToCents("200"), { valid: true, cents: 20000 });
  assert.deepEqual(parseBRLInputToCents("200,50"), { valid: true, cents: 20050 });
  assert.deepEqual(parseBRLInputToCents("r$ 50,5"), { valid: true, cents: 5050 });
  assert.deepEqual(parseBRLInputToCents("R$ 1.250,90"), { valid: true, cents: 125090 });
  assert.deepEqual(parseBRLInputToCents("1,250.90"), { valid: true, cents: 125090 });
  assert.deepEqual(parseBRLInputToCents("150.75"), { valid: true, cents: 15075 });
  assert.deepEqual(parseBRLInputToCents("1.200"), { valid: true, cents: 120000 });
  assert.deepEqual(parseBRLInputToCents("100.000,00"), {
    valid: true,
    cents: MAX_APPOINTMENT_PRICE_CENTS,
  });

  for (const bad of ["abc", "-50", "10,123", "10,5,0", "1.2345", "1.20.000", "100.000,01", "99999999"]) {
    assert.deepEqual(parseBRLInputToCents(bad), { valid: false }, `Expected "${bad}" to be invalid BRL`);
  }
});

test("buildWhatsAppMessage and buildWhatsAppUrl format confirm, reschedule, payment templates and wa.me links", () => {
  const apptDate = buildUTC3Date(2026, 11, 7, 14, 0); // 07/12/26 14:00h UTC-3

  const confirmMsg = buildWhatsAppMessage("confirm", {
    name: "Marina Oliveira Costa",
    date: apptDate,
    priceCents: 20000,
  });
  assert.match(confirmMsg, /Olá Marina,/);
  assert.doesNotMatch(confirmMsg, /Oliveira/);
  assert.match(confirmMsg, /07\/12\/26/);
  assert.match(confirmMsg, /14:00h/);
  assert.match(confirmMsg, /confirmar/i);

  const rescheduleMsg = buildWhatsAppMessage("reschedule", {
    name: "Lucas Pereira",
    date: apptDate.toISOString(),
  });
  assert.match(rescheduleMsg, /Olá Lucas,/);
  assert.doesNotMatch(rescheduleMsg, /Pereira/);
  assert.match(rescheduleMsg, /07\/12\/26/);
  assert.match(rescheduleMsg, /14:00h/);
  assert.match(rescheduleMsg, /reagendar/i);

  const paymentWithValue = buildWhatsAppMessage("payment", {
    name: "Rafael Mendes",
    date: apptDate,
    priceCents: 25000,
  });
  assert.match(paymentWithValue, /Olá Rafael,/);
  assert.doesNotMatch(paymentWithValue, /Mendes/);
  assert.match(paymentWithValue, /R\$ 250,00/);
  assert.match(paymentWithValue, /Pix/);

  const paymentWithoutValue = buildWhatsAppMessage("payment", {
    name: "Rafael",
    date: apptDate,
    priceCents: null,
  });
  assert.doesNotMatch(paymentWithoutValue, /R\$/);

  const paymentZeroValue = buildWhatsAppMessage("payment", {
    name: "Rafael",
    date: apptDate,
    priceCents: 0,
  });
  assert.doesNotMatch(paymentZeroValue, /R\$/);

  const directUrl = buildWhatsAppUrl("(11) 98888-7777", "Olá & confirmação?");
  assert.equal(directUrl, "https://wa.me/5511988887777?text=Ol%C3%A1%20%26%20confirma%C3%A7%C3%A3o%3F");

  // Null or invalid phone falls back to contact picker URL
  assert.equal(buildWhatsAppUrl(null, "Olá!"), "https://wa.me/?text=Ol%C3%A1!");
  assert.equal(buildWhatsAppUrl("123", "Olá!"), "https://wa.me/?text=Ol%C3%A1!");
});

test("computeFinancialSummary partitions BRL totals strictly by UTC-3 calendar month and handles edge cases", () => {
  const now = buildUTC3Date(2026, 11, 5, 10, 0); // Dec 5, 2026 10:00 UTC-3

  // Empty agenda -> all zeros
  assert.deepEqual(computeFinancialSummary([], now), {
    monthReceivedCents: 0,
    monthPendingCents: 0,
    totalPendingCents: 0,
    monthPaidCount: 0,
    monthUnpaidCount: 0,
    totalUnpaidCount: 0,
    monthUnpricedCount: 0,
  });

  const summary = computeFinancialSummary(
    [
      // Paid in Dec 2026 (20:00 UTC-3 on Dec 1 -> 23:00 UTC Dec 1)
      {
        id: "1",
        name: "Ana",
        date: buildUTC3Date(2026, 11, 1, 20, 0).toISOString(),
        isPaid: true,
        priceCents: 20000,
      },
      // Paid on Dec 31 22:00 UTC-3 -> Jan 1 01:00 UTC (must stay in Dec 2026!)
      {
        id: "1b",
        name: "Eva",
        date: buildUTC3Date(2026, 11, 31, 22, 0),
        isPaid: true,
        priceCents: 0, // Explicitly 0 -> NOT counted in monthUnpricedCount
      },
      // Unpaid in Dec 2026
      {
        id: "2",
        name: "Bruno",
        date: buildUTC3Date(2026, 11, 10, 15, 0),
        isPaid: false,
        priceCents: 18000,
      },
      // Unpriced in Dec 2026
      {
        id: "3",
        name: "Carla",
        date: buildUTC3Date(2026, 11, 12, 9, 0),
        isPaid: true,
        priceCents: null,
      },
      // Unpaid from previous month (Nov 30, 2026 22:00 UTC-3 -> Dec 1 01:00 UTC, must stay Nov in UTC-3!)
      {
        id: "4",
        name: "Diego",
        date: buildUTC3Date(2026, 10, 30, 22, 0),
        isPaid: false,
        priceCents: 15000,
      },
      // Paid from previous month -> excluded from both current month and totalPending
      {
        id: "5",
        name: "Fábio",
        date: buildUTC3Date(2026, 10, 15, 11, 0),
        isPaid: true,
        priceCents: 30000,
      },
    ],
    now,
  );

  assert.equal(summary.monthReceivedCents, 20000);
  assert.equal(summary.monthPendingCents, 18000);
  assert.equal(summary.totalPendingCents, 33000);
  assert.equal(summary.monthPaidCount, 3);
  assert.equal(summary.monthUnpaidCount, 1);
  assert.equal(summary.totalUnpaidCount, 2);
  assert.equal(summary.monthUnpricedCount, 1);
});

test("findFreeSlotsInRange handles boundary hours, days=0, occupied slots, and year rollovers", () => {
  // days = 0 returns empty array
  assert.deepEqual(findFreeSlotsInRange([], buildUTC3Date(2026, 11, 5, 10, 0), 0), []);

  // Before working hours (06:00) -> all 13 hours (8..20) open today
  const earlySlots = findFreeSlotsInRange([], buildUTC3Date(2026, 11, 5, 6, 0), 1);
  assert.equal(earlySlots[0].freeHours.length, 13);
  assert.equal(earlySlots[0].freeHours[0], 8);
  assert.equal(earlySlots[0].freeHours[12], 20);

  // At 20:00 -> no slots left today; next day crosses year boundary Dec 31 -> Jan 1
  const yearEndSlots = findFreeSlotsInRange([{ date: buildUTC3Date(2027, 0, 1, 8, 0).toISOString() }], buildUTC3Date(2026, 11, 31, 20, 0), 2);
  assert.deepEqual(yearEndSlots[0].freeHours, []);
  assert.equal(yearEndSlots[0].dateFormatted, "31/12/26");
  assert.equal(yearEndSlots[0].weekdayShort, "Qui");
  assert.equal(yearEndSlots[1].dateFormatted, "01/01/27");
  assert.equal(yearEndSlots[1].weekdayShort, "Sex");
  assert.equal(yearEndSlots[1].freeHours[0], 9);

  // Mid-day with occupied slots
  const start = buildUTC3Date(2026, 11, 5, 17, 30); // Dec 5, 2026 17:30 UTC-3
  const slots = findFreeSlotsInRange(
    [
      { date: buildUTC3Date(2026, 11, 5, 19, 0) }, // Occupied today at 19h
      { date: buildUTC3Date(2026, 11, 6, 8, 0) }, // Occupied tomorrow at 08h
    ],
    start,
    2,
  );

  assert.equal(slots.length, 2);
  assert.deepEqual(slots[0].freeHours, [18, 20]);
  assert.equal(slots[1].freeHours.includes(8), false);
  assert.equal(slots[1].freeHours[0], 9);
  assert.equal(slots[1].freeHours[slots[1].freeHours.length - 1], 20);
});
