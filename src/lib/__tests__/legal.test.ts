import test from "node:test";
import assert from "node:assert/strict";
import {
  CDC_WITHDRAWAL_DAYS,
  LEGAL_COOKIES,
  LEGAL_NAV_ITEMS,
  LEGAL_SUBPROCESSORS,
} from "../legal";

test("exposes all four required legal navigation routes", () => {
  const hrefs = LEGAL_NAV_ITEMS.map((item) => item.href);
  assert.deepEqual(hrefs, ["/termos", "/privacidade", "/dpa", "/reembolso"]);
});

test("lists all required subprocessors: Supabase, Stripe, Google, and cloud host", () => {
  const names = LEGAL_SUBPROCESSORS.map((s) => s.name.toLowerCase());
  assert.ok(names.some((n) => n.includes("supabase")));
  assert.ok(names.some((n) => n.includes("stripe")));
  assert.ok(names.some((n) => n.includes("google")));
  assert.equal(LEGAL_SUBPROCESSORS.length, 4);
});

test("enforces 7-day CDC withdrawal period and documents strictly necessary cookies", () => {
  assert.equal(CDC_WITHDRAWAL_DAYS, 7);
  assert.ok(LEGAL_COOKIES.length >= 3);
  assert.ok(
    LEGAL_COOKIES.some((c) => c.name.includes("authjs.session-token"))
  );
  assert.ok(LEGAL_COOKIES.some((c) => c.provider === "Stripe"));
});
