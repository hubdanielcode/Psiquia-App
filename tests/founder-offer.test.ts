import test from "node:test";
import assert from "node:assert/strict";
import { FOUNDER_MAX_SUBSCRIBERS, getPixPlanPriceCents } from "@/modules/billing/domain/billing";
import { computeFounderOfferStatus } from "@/modules/billing/application/founder-offer.application";

test("Founder offer pricing applies ONLY to monthly 1st payment when eligible, never yearly", () => {
  assert.equal(FOUNDER_MAX_SUBSCRIBERS, 10);

  assert.equal(getPixPlanPriceCents("PRO", "monthly", { founderEligible: true }), 4990);
  assert.equal(getPixPlanPriceCents("ULTRA", "monthly", { founderEligible: true }), 7990);

  assert.equal(getPixPlanPriceCents("PRO", "monthly", { founderEligible: false }), 6990);
  assert.equal(getPixPlanPriceCents("ULTRA", "monthly", { founderEligible: false }), 9990);

  // Yearly never gets founder pricing
  assert.equal(getPixPlanPriceCents("PRO", "yearly", { founderEligible: true }), 67080);
  assert.equal(getPixPlanPriceCents("ULTRA", "yearly", { founderEligible: true }), 95880);
});

test("computeFounderOfferStatus enforces 10-subscriber cap and 1st-time-only eligibility", async () => {
  const prevCoupon = process.env.STRIPE_FOUNDER_COUPON_ID;
  delete process.env.STRIPE_FOUNDER_COUPON_ID;

  try {
    const nineSubs = Array.from({ length: 9 }, (_, i) => ({ userId: `user-card-${i}` }));
    const mockDbUnderCap = {
      subscription: { findMany: async () => nineSubs },
      pixPlanPayment: { findMany: async () => [{ userId: "user-card-0" }] }, // duplicate user counted once
    } as unknown as Parameters<typeof computeFounderOfferStatus>[0];

    const eligible = await computeFounderOfferStatus(mockDbUnderCap, "new-user");
    assert.equal(eligible.slotsUsed, 9);
    assert.equal(eligible.slotsRemaining, 1);
    assert.equal(eligible.userEligible, true);

    const returningUser = await computeFounderOfferStatus(mockDbUnderCap, "user-card-0");
    assert.equal(returningUser.userEligible, false);

    const tenSubs = [...nineSubs, { userId: "user-card-9" }];
    const mockDbAtCap = {
      subscription: { findMany: async () => tenSubs },
      pixPlanPayment: { findMany: async () => [] },
    } as unknown as Parameters<typeof computeFounderOfferStatus>[0];

    const exhausted = await computeFounderOfferStatus(mockDbAtCap, "another-new-user");
    assert.equal(exhausted.slotsUsed, 10);
    assert.equal(exhausted.slotsRemaining, 0);
    assert.equal(exhausted.userEligible, false);
  } finally {
    if (prevCoupon === undefined) delete process.env.STRIPE_FOUNDER_COUPON_ID;
    else process.env.STRIPE_FOUNDER_COUPON_ID = prevCoupon;
  }
});
