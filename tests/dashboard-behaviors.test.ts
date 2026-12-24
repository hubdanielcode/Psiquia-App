import test from "node:test";
import assert from "node:assert/strict";
import { buildUTC3Date, formatDateISOKeyUTC3, getUTC3Parts } from "@/shared/datetime/date-utils";
import {
  DEFAULT_SCHEDULE_CONFIG,
  generateScheduleSlots,
  resolveGridRowMinutes,
} from "@/modules/clinical/domain/clinic-utils";
import { buildWhatsAppMessage } from "@/modules/assistant/domain/assistant-utils";
import { cn } from "../src/lib/utils/cn";

test("WeeklyScheduleGrid real slot-row mapping resolves exact and nearest UTC-3 slots via resolveGridRowMinutes", () => {
  // Default 60-min slots (08:00..20:00)
  const defaultSlots = generateScheduleSlots(DEFAULT_SCHEDULE_CONFIG);
  const mon800 = buildUTC3Date(2026, 10, 30, 8, 0);
  const mon815 = buildUTC3Date(2026, 10, 30, 8, 15);
  const sun2000 = buildUTC3Date(2026, 11, 6, 20, 0);

  const p1 = getUTC3Parts(mon800);
  const p2 = getUTC3Parts(mon815);
  const p3 = getUTC3Parts(sun2000);

  assert.equal(formatDateISOKeyUTC3(mon800), "2026-11-30");
  assert.equal(resolveGridRowMinutes(p1.hour * 60 + p1.minute, defaultSlots), 480);
  assert.equal(resolveGridRowMinutes(p2.hour * 60 + p2.minute, defaultSlots), 480);
  assert.equal(resolveGridRowMinutes(p3.hour * 60 + p3.minute, defaultSlots), 1200);

  // Custom 50-min clinic slots (08:00, 08:50, 09:40...)
  const fiftyMinSlots = generateScheduleSlots({
    workStartMinutes: 480,
    workEndMinutes: 600,
    slotDurationMinutes: 50,
    workingDays: [1, 2, 3, 4, 5],
  });
  assert.deepEqual(
    fiftyMinSlots.map((s) => s.totalMinutes),
    [480, 530, 580]
  );
  assert.equal(resolveGridRowMinutes(525, fiftyMinSlots), 530);
  assert.equal(resolveGridRowMinutes(580, fiftyMinSlots), 580);
});

test("payment reminder message uses real buildWhatsAppMessage with patient first name only, DD/MM/YY date, and UTC-3 time", () => {
  const dateObj = buildUTC3Date(2026, 11, 5, 14, 0);
  const text = buildWhatsAppMessage("payment", {
    name: "Maria Silva",
    date: dateObj,
    priceCents: 18000,
  });

  assert.ok(text.includes("Olá Maria,"));
  assert.ok(!text.includes("Maria Silva"));
  assert.ok(text.includes("05/12/26"));
  assert.ok(text.includes("14:00h"));
  assert.ok(text.includes("180,00"));
});

test("cn utility merges Tailwind classes, handles arrays/objects, and resolves conflicting utilities", () => {
  assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
  assert.equal(cn("text-sm", false && "font-bold", undefined, null, "text-lg"), "text-lg");
  assert.equal(cn(["rounded-lg", { "bg-red-500": true, hidden: false }]), "rounded-lg bg-red-500");
  assert.equal(cn(), "");
});
