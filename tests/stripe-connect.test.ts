import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateMarketplaceSplitCents,
  isActiveAppointmentSlotOccupant,
  isStripeConnectReady,
  MIN_MARKETPLACE_SESSION_CENTS,
  shouldRequireMarketplaceCheckout,
} from "@/modules/billing/domain/stripe-connect-utils";

test("calculateMarketplaceSplitCents computes exact 20/80 BRL split and rejects values below minimum", () => {
  const split200 = calculateMarketplaceSplitCents(20_000, 20);
  assert.deepEqual(split200, {
    totalCents: 20_000,
    commissionPercent: 20,
    platformFeeCents: 4_000,
    professionalNetCents: 16_000,
  });

  const splitOdd = calculateMarketplaceSplitCents(19_999, 20);
  assert.ok(splitOdd);
  assert.equal(splitOdd.platformFeeCents + splitOdd.professionalNetCents, 19_999);

  assert.equal(calculateMarketplaceSplitCents(MIN_MARKETPLACE_SESSION_CENTS - 1, 20), null);
  assert.equal(calculateMarketplaceSplitCents(0, 20), null);
  assert.equal(calculateMarketplaceSplitCents(-5000, 20), null);
  assert.equal(calculateMarketplaceSplitCents(150.5, 20), null);
});

test("isStripeConnectReady requires accountId, chargesEnabled, and payoutsEnabled", () => {
  assert.equal(
    isStripeConnectReady({
      stripeConnectAccountId: "acct_123",
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
    }),
    true,
  );
  assert.equal(
    isStripeConnectReady({
      stripeConnectAccountId: "acct_123",
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: false,
    }),
    false,
  );
  assert.equal(
    isStripeConnectReady({
      stripeConnectAccountId: null,
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
    }),
    false,
  );
  assert.equal(isStripeConnectReady(null), false);
});

test("shouldRequireMarketplaceCheckout enforces 20/80 checkout ONLY for new Vitrine patients", () => {
  const base = {
    acquisitionSource: "MARKETPLACE",
    isBrandNewPatient: true,
    commissionOptIn: true,
    sessionPriceCents: 20_000,
    stripeConnectReady: true,
    stripeSecretConfigured: true,
  };

  assert.equal(shouldRequireMarketplaceCheckout(base), true);
  assert.equal(shouldRequireMarketplaceCheckout({ ...base, acquisitionSource: "DIRECT_LINK" }), false);
  assert.equal(shouldRequireMarketplaceCheckout({ ...base, isBrandNewPatient: false }), false);
  assert.equal(shouldRequireMarketplaceCheckout({ ...base, commissionOptIn: false }), false);
  assert.equal(shouldRequireMarketplaceCheckout({ ...base, stripeConnectReady: false }), false);
  assert.equal(shouldRequireMarketplaceCheckout({ ...base, stripeSecretConfigured: false }), false);
  assert.equal(shouldRequireMarketplaceCheckout({ ...base, sessionPriceCents: 500 }), false);
});

test("isActiveAppointmentSlotOccupant blocks during active 30-min hold and releases after expiry", () => {
  const now = new Date("2026-12-13T15:00:00Z");
  const futureHold = new Date("2026-12-13T15:25:00Z");
  const expiredHold = new Date("2026-12-13T14:55:00Z");

  assert.equal(isActiveAppointmentSlotOccupant({ confirmationStatus: "PENDING", paymentHoldExpiresAt: null }, now), true);
  assert.equal(isActiveAppointmentSlotOccupant({ confirmationStatus: "CONFIRMED", paymentHoldExpiresAt: null }, now), true);
  assert.equal(
    isActiveAppointmentSlotOccupant({ confirmationStatus: "AWAITING_PAYMENT", paymentHoldExpiresAt: futureHold }, now),
    true,
  );
  assert.equal(
    isActiveAppointmentSlotOccupant({ confirmationStatus: "AWAITING_PAYMENT", paymentHoldExpiresAt: expiredHold }, now),
    false,
  );
  assert.equal(
    isActiveAppointmentSlotOccupant({ confirmationStatus: "AWAITING_PAYMENT", paymentHoldExpiresAt: null }, now),
    false,
  );
});
