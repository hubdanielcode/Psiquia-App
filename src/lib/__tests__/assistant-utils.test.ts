import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  computeFinancialSummary,
  findFreeSlotsInRange,
  formatBRL,
  formatCentsForInput,
  normalizeBrazilWhatsAppPhone,
  parseBRLInputToCents,
} from "../assistant-utils";
import { buildUTC3Date } from "../date-utils";

test("normalizeBrazilWhatsAppPhone handles Brazilian formats and rejects invalid numbers", () => {
  assert.equal(normalizeBrazilWhatsAppPhone("(11) 99999-8888"), "5511999998888");
  assert.equal(normalizeBrazilWhatsAppPhone("11 3222-4444"), "551132224444");
  assert.equal(normalizeBrazilWhatsAppPhone("011 98765-4321"), "5511987654321");
  assert.equal(normalizeBrazilWhatsAppPhone("+55 (21) 98888-7777"), "5521988887777");
  assert.equal(normalizeBrazilWhatsAppPhone("005511999998888"), "5511999998888");

  for (const invalid of ["", "   ", "12345", "999999999", "1234567890123456", null, undefined]) {
    assert.equal(
      normalizeBrazilWhatsAppPhone(invalid),
      null,
      `Expected ${String(invalid)} to normalize to null`
    );
  }
});

test("formatBRL, formatCentsForInput, and parseBRLInputToCents round-trip BRL currency cleanly", () => {
  assert.equal(formatBRL(0), "R$ 0,00");
  assert.equal(formatBRL(2990), "R$ 29,90");
  assert.equal(formatBRL(125050), "R$ 1.250,50");
  assert.equal(formatBRL(-1500), "-R$ 15,00");

  assert.equal(formatCentsForInput(20000), "200,00");
  assert.equal(formatCentsForInput(2990), "29,90");
  assert.equal(formatCentsForInput(null), "");

  assert.deepEqual(parseBRLInputToCents(""), { valid: true, cents: null });
  assert.deepEqual(parseBRLInputToCents("   "), { valid: true, cents: null });
  assert.deepEqual(parseBRLInputToCents("200"), { valid: true, cents: 20000 });
  assert.deepEqual(parseBRLInputToCents("200,50"), { valid: true, cents: 20050 });
  assert.deepEqual(parseBRLInputToCents("R$ 1.250,90"), { valid: true, cents: 125090 });
  assert.deepEqual(parseBRLInputToCents("150.75"), { valid: true, cents: 15075 });
  assert.deepEqual(parseBRLInputToCents("1.200"), { valid: true, cents: 120000 });

  for (const bad of ["abc", "-50", "10,123", "10,5,0", "99999999"]) {
    assert.deepEqual(
      parseBRLInputToCents(bad),
      { valid: false },
      `Expected "${bad}" to be invalid BRL`
    );
  }
});

test("buildWhatsAppMessage and buildWhatsAppUrl format UTC-3 reminders and wa.me links", () => {
  const apptDate = buildUTC3Date(2026, 11, 7, 14, 0); // 07/Dezembro/2026 14:00h UTC-3

  const confirmMsg = buildWhatsAppMessage("confirm", {
    name: "Marina",
    date: apptDate,
    priceCents: 20000,
  });
  assert.match(confirmMsg, /Marina/);
  assert.match(confirmMsg, /07\/Dezembro\/2026/);
  assert.match(confirmMsg, /14:00h/);

  const paymentWithValue = buildWhatsAppMessage("payment", {
    name: "Rafael",
    date: apptDate,
    priceCents: 25000,
  });
  assert.match(paymentWithValue, /R\$ 250,00/);
  assert.match(paymentWithValue, /Pix/);

  const paymentWithoutValue = buildWhatsAppMessage("payment", {
    name: "Rafael",
    date: apptDate,
    priceCents: null,
  });
  assert.doesNotMatch(paymentWithoutValue, /R\$/);

  const directUrl = buildWhatsAppUrl("(11) 98888-7777", "Olá!");
  assert.equal(directUrl, "https://wa.me/5511988887777?text=Ol%C3%A1!");

  const pickerUrl = buildWhatsAppUrl(null, "Olá!");
  assert.equal(pickerUrl, "https://wa.me/?text=Ol%C3%A1!");
});

test("computeFinancialSummary partitions BRL totals strictly by UTC-3 calendar month", () => {
  // Now: Dec 5, 2026 10:00 UTC-3
  const now = buildUTC3Date(2026, 11, 5, 10, 0);

  const summary = computeFinancialSummary(
    [
      // Paid in Dec 2026 (at 21:00 UTC-3 on Dec 1 -> Dec 2 UTC, still Dec in UTC-3)
      {
        id: "1",
        name: "Ana",
        date: buildUTC3Date(2026, 11, 1, 20, 0),
        isPaid: true,
        priceCents: 20000,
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
    ],
    now
  );

  assert.equal(summary.monthReceivedCents, 20000);
  assert.equal(summary.monthPendingCents, 18000);
  assert.equal(summary.totalPendingCents, 33000);
  assert.equal(summary.monthPaidCount, 2);
  assert.equal(summary.monthUnpaidCount, 1);
  assert.equal(summary.totalUnpaidCount, 2);
  assert.equal(summary.monthUnpricedCount, 1);
});

test("findFreeSlotsInRange excludes past hours today and occupied UTC-3 slots", () => {
  const start = buildUTC3Date(2026, 11, 5, 17, 30); // Dec 5, 2026 17:30 UTC-3
  const slots = findFreeSlotsInRange(
    [
      { date: buildUTC3Date(2026, 11, 5, 19, 0) }, // Occupied today at 19h
      { date: buildUTC3Date(2026, 11, 6, 8, 0) },  // Occupied tomorrow at 08h
    ],
    start,
    2
  );

  assert.equal(slots.length, 2);
  // Today after 17:30 -> 18, 20 (19 is occupied)
  assert.deepEqual(slots[0].freeHours, [18, 20]);
  // Tomorrow -> 9..20 (8 is occupied)
  assert.equal(slots[1].freeHours.includes(8), false);
  assert.equal(slots[1].freeHours[0], 9);
  assert.equal(slots[1].freeHours[slots[1].freeHours.length - 1], 20);
});
