import test from "node:test";
import assert from "node:assert/strict";
import { getAppBaseUrl, getStripe, getStripePriceId, isStripeConfigured } from "@/modules/billing/infrastructure/stripe";

const ENV_KEYS = [
  "STRIPE_SECRET_KEY",
  "STRIPE_PRICE_ID_PRO_MONTHLY",
  "STRIPE_PRICE_ID_PRO_YEARLY",
  "STRIPE_PRICE_ID_ULTRA_MONTHLY",
  "STRIPE_PRICE_ID_ULTRA_YEARLY",
  "NEXT_PUBLIC_APP_URL",
  "AUTH_URL",
  "VERCEL_PROJECT_PRODUCTION_URL",
  "VERCEL_URL",
] as const;

function withEnv(overrides: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>>, fn: () => void) {
  const snapshot: Record<string, string | undefined> = {};
  for (const key of ENV_KEYS) {
    snapshot[key] = process.env[key];
    if (key in overrides) {
      const value = overrides[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
  try {
    fn();
  } finally {
    for (const key of ENV_KEYS) {
      if (snapshot[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = snapshot[key];
      }
    }
  }
}

test("getStripePriceId reads and trims monthly/yearly price IDs for Pro and Ultra and returns null when unset", () => {
  withEnv(
    {
      STRIPE_PRICE_ID_PRO_MONTHLY: "  price_monthly_abc  ",
      STRIPE_PRICE_ID_PRO_YEARLY: "  price_yearly_xyz  ",
      STRIPE_PRICE_ID_ULTRA_MONTHLY: "  price_ultra_m  ",
      STRIPE_PRICE_ID_ULTRA_YEARLY: "  price_ultra_y  ",
    },
    () => {
      assert.equal(getStripePriceId("monthly"), "price_monthly_abc");
      assert.equal(getStripePriceId("yearly"), "price_yearly_xyz");
      assert.equal(getStripePriceId("monthly", "PRO"), "price_monthly_abc");
      assert.equal(getStripePriceId("yearly", "PRO"), "price_yearly_xyz");
      assert.equal(getStripePriceId("monthly", "ULTRA"), "price_ultra_m");
      assert.equal(getStripePriceId("yearly", "ULTRA"), "price_ultra_y");
    },
  );

  withEnv(
    {
      STRIPE_PRICE_ID_PRO_MONTHLY: "   ",
      STRIPE_PRICE_ID_PRO_YEARLY: undefined,
      STRIPE_PRICE_ID_ULTRA_MONTHLY: undefined,
      STRIPE_PRICE_ID_ULTRA_YEARLY: "  ",
    },
    () => {
      assert.equal(getStripePriceId("monthly"), null);
      assert.equal(getStripePriceId("yearly"), null);
      assert.equal(getStripePriceId("monthly", "ULTRA"), null);
      assert.equal(getStripePriceId("yearly", "ULTRA"), null);
    },
  );
});

test("isStripeConfigured requires secret key plus at least one configured price ID", () => {
  withEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_PRICE_ID_PRO_MONTHLY: "price_m",
      STRIPE_PRICE_ID_PRO_YEARLY: undefined,
    },
    () => {
      assert.equal(isStripeConfigured(), true);
    },
  );

  withEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_PRICE_ID_PRO_MONTHLY: "",
      STRIPE_PRICE_ID_PRO_YEARLY: "price_y",
    },
    () => {
      assert.equal(isStripeConfigured(), true);
    },
  );

  // Missing or whitespace-only secret key -> false
  withEnv(
    {
      STRIPE_SECRET_KEY: "   ",
      STRIPE_PRICE_ID_PRO_MONTHLY: "price_m",
      STRIPE_PRICE_ID_PRO_YEARLY: "price_y",
    },
    () => {
      assert.equal(isStripeConfigured(), false);
    },
  );

  // Secret key set but neither price ID set -> false
  withEnv(
    {
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_PRICE_ID_PRO_MONTHLY: "",
      STRIPE_PRICE_ID_PRO_YEARLY: "   ",
    },
    () => {
      assert.equal(isStripeConfigured(), false);
    },
  );
});

test("getAppBaseUrl prioritizes NEXT_PUBLIC_APP_URL, falls back to AUTH_URL and localhost, and strips trailing slashes", () => {
  withEnv(
    {
      NEXT_PUBLIC_APP_URL: "  https://psiquia.app/// ",
      AUTH_URL: "https://auth.psiquia.app",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://psiquia.app");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: "   ",
      AUTH_URL: "https://staging.psiquia.app/",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://staging.psiquia.app");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: undefined,
      AUTH_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: "psiquia-app-nvt7.vercel.app",
      VERCEL_URL: "psiquia-preview-123.vercel.app",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://psiquia-app-nvt7.vercel.app");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: undefined,
      AUTH_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: "   ",
      VERCEL_URL: "https://psiquia-preview-123.vercel.app/",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://psiquia-preview-123.vercel.app");
    },
  );

  withEnv(
    {
      NEXT_PUBLIC_APP_URL: undefined,
      AUTH_URL: undefined,
      VERCEL_PROJECT_PRODUCTION_URL: undefined,
      VERCEL_URL: "psiquia-preview-123.vercel.app",
    },
    () => {
      assert.equal(getAppBaseUrl(), "https://psiquia-preview-123.vercel.app");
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

test("getStripe throws when STRIPE_SECRET_KEY is missing and returns a singleton client when configured", () => {
  withEnv({ STRIPE_SECRET_KEY: undefined }, () => {
    assert.throws(() => getStripe(), /STRIPE_SECRET_KEY is not configured/);
  });

  withEnv({ STRIPE_SECRET_KEY: "   " }, () => {
    assert.throws(() => getStripe(), /STRIPE_SECRET_KEY is not configured/);
  });

  withEnv({ STRIPE_SECRET_KEY: "sk_test_local_unit_test_only" }, () => {
    const first = getStripe();
    const second = getStripe();
    assert.ok(first);
    assert.equal(first, second);
  });
});
