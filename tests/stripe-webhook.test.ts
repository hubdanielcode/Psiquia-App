import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";

const TEST_SECRET_KEY = "sk_test_webhook_unit_only";
const TEST_WEBHOOK_SECRET = "whsec_unit_test_secret_123456";
const TEST_CONNECT_WEBHOOK_SECRET = "whsec_unit_test_connect_secret_654321";

async function withWebhookEnv(
  overrides: {
    STRIPE_SECRET_KEY?: string | undefined;
    STRIPE_WEBHOOK_SECRET?: string | undefined;
    STRIPE_CONNECT_WEBHOOK_SECRET?: string | undefined;
  },
  fn: () => Promise<void>
) {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevWebhook = process.env.STRIPE_WEBHOOK_SECRET;
  const prevConnectWebhook = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;

  if ("STRIPE_SECRET_KEY" in overrides) {
    if (overrides.STRIPE_SECRET_KEY === undefined) {
      delete process.env.STRIPE_SECRET_KEY;
    } else {
      process.env.STRIPE_SECRET_KEY = overrides.STRIPE_SECRET_KEY;
    }
  }
  if ("STRIPE_WEBHOOK_SECRET" in overrides) {
    if (overrides.STRIPE_WEBHOOK_SECRET === undefined) {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_WEBHOOK_SECRET = overrides.STRIPE_WEBHOOK_SECRET;
    }
  }
  if ("STRIPE_CONNECT_WEBHOOK_SECRET" in overrides) {
    if (overrides.STRIPE_CONNECT_WEBHOOK_SECRET === undefined) {
      delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_CONNECT_WEBHOOK_SECRET = overrides.STRIPE_CONNECT_WEBHOOK_SECRET;
    }
  }

  try {
    await fn();
  } finally {
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;

    if (prevWebhook === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWebhook;

    if (prevConnectWebhook === undefined) delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    else process.env.STRIPE_CONNECT_WEBHOOK_SECRET = prevConnectWebhook;
  }
}

function createSignedWebhookRequest(payloadObj: Record<string, unknown>, secret = TEST_WEBHOOK_SECRET) {
  const payload = JSON.stringify(payloadObj);
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });

  return new Request("http://localhost:3000/api/stripe/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
    body: payload,
  });
}

async function withSilencedConsoleError(fn: () => Promise<void>) {
  const original = console.error;
  console.error = () => {};
  try {
    await fn();
  } finally {
    console.error = original;
  }
}

test("stripe webhook returns 500 when Stripe secrets are not configured", async () => {
  await withSilencedConsoleError(() =>
    withWebhookEnv(
      { STRIPE_SECRET_KEY: undefined, STRIPE_WEBHOOK_SECRET: undefined },
      async () => {
        const req = new Request("http://localhost:3000/api/stripe/webhook", {
          method: "POST",
          body: "{}",
        });
        const res = await POST(req);
        assert.equal(res.status, 500);
        const body = (await res.json()) as { error?: string };
        assert.equal(body.error, "Serviço de pagamentos indisponível.");
        assert.ok(!body.error?.includes("STRIPE_"));
      }
    )
  );
});

test("stripe webhook returns 400 when stripe-signature header is missing", async () => {
  await withWebhookEnv(
    { STRIPE_SECRET_KEY: TEST_SECRET_KEY, STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
    async () => {
      const req = new Request("http://localhost:3000/api/stripe/webhook", {
        method: "POST",
        body: "{}",
      });
      const res = await POST(req);
      assert.equal(res.status, 400);
      const body = (await res.json()) as { error?: string };
      assert.ok(body.error?.includes("stripe-signature"));
    }
  );
});

test("stripe webhook returns 400 when signature verification fails or payload is tampered", async () => {
  await withSilencedConsoleError(() =>
    withWebhookEnv(
      { STRIPE_SECRET_KEY: TEST_SECRET_KEY, STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
      async () => {
        // Signed with a different secret -> invalid signature
        const badSigReq = createSignedWebhookRequest(
          { id: "evt_bad", type: "customer.created", data: { object: {} } },
          "whsec_wrong_secret"
        );
        const res = await POST(badSigReq);
        assert.equal(res.status, 400);
        const body = (await res.json()) as { error?: string };
        assert.ok(body.error?.includes("Assinatura"));

        // Signed with the RIGHT secret, then body tampered in transit -> must also reject with 400
        const validSignedReq = createSignedWebhookRequest(
          { id: "evt_orig", type: "customer.created", data: { object: { amount: 100 } } },
          TEST_WEBHOOK_SECRET
        );
        const tamperedReq = new Request("http://localhost:3000/api/stripe/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": validSignedReq.headers.get("stripe-signature")!,
          },
          body: JSON.stringify({
            id: "evt_orig",
            type: "customer.created",
            data: { object: { amount: 999999 } },
          }),
        });
        const tamperedRes = await POST(tamperedReq);
        assert.equal(tamperedRes.status, 400);
      }
    )
  );
});

test("stripe webhook accepts validly signed unhandled and non-subscription events with 200", async () => {
  await withWebhookEnv(
    { STRIPE_SECRET_KEY: TEST_SECRET_KEY, STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET },
    async () => {
      // Unhandled event type -> safely ignored with 200
      const unhandledReq = createSignedWebhookRequest({
        id: "evt_unhandled_1",
        object: "event",
        type: "customer.created",
        data: { object: { id: "cus_123" } },
      });
      const unhandledRes = await POST(unhandledReq);
      assert.equal(unhandledRes.status, 200);
      assert.deepEqual(await unhandledRes.json(), { received: true });

      // checkout.session.completed for one-time payment mode -> skips subscription sync
      const paymentModeReq = createSignedWebhookRequest({
        id: "evt_payment_mode_1",
        object: "event",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_1",
            mode: "payment",
            subscription: null,
          },
        },
      });
      const paymentModeRes = await POST(paymentModeReq);
      assert.equal(paymentModeRes.status, 200);
      assert.deepEqual(await paymentModeRes.json(), { received: true });

      // invoice.paid with no linked subscription -> skips subscription sync
      const standaloneInvoiceReq = createSignedWebhookRequest({
        id: "evt_invoice_nosub_1",
        object: "event",
        type: "invoice.paid",
        data: {
          object: {
            id: "in_test_1",
            parent: null,
            subscription: null,
          },
        },
      });
      const standaloneInvoiceRes = await POST(standaloneInvoiceReq);
      assert.equal(standaloneInvoiceRes.status, 200);
      assert.deepEqual(await standaloneInvoiceRes.json(), { received: true });
    }
  );
});

test("stripe webhook accepts both STRIPE_WEBHOOK_SECRET and optional STRIPE_CONNECT_WEBHOOK_SECRET, and rejects invalid signature", async () => {
  await withSilencedConsoleError(() =>
    withWebhookEnv(
      {
        STRIPE_SECRET_KEY: TEST_SECRET_KEY,
        STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
        STRIPE_CONNECT_WEBHOOK_SECRET: TEST_CONNECT_WEBHOOK_SECRET,
      },
      async () => {
        const primaryReq = createSignedWebhookRequest(
          {
            id: "evt_primary_ok",
            object: "event",
            type: "customer.created",
            data: { object: { id: "cus_primary" } },
          },
          TEST_WEBHOOK_SECRET
        );
        const primaryRes = await POST(primaryReq);
        assert.equal(primaryRes.status, 200);
        assert.deepEqual(await primaryRes.json(), { received: true });

        const connectReq = createSignedWebhookRequest(
          {
            id: "evt_connect_ok",
            object: "event",
            type: "customer.created",
            data: { object: { id: "acct_connect" } },
          },
          TEST_CONNECT_WEBHOOK_SECRET
        );
        const connectRes = await POST(connectReq);
        assert.equal(connectRes.status, 200);
        assert.deepEqual(await connectRes.json(), { received: true });

        const invalidReq = createSignedWebhookRequest(
          {
            id: "evt_both_invalid",
            object: "event",
            type: "customer.created",
            data: { object: { id: "acct_invalid" } },
          },
          "whsec_neither_secret_matches"
        );
        const invalidRes = await POST(invalidReq);
        assert.equal(invalidRes.status, 400);
        const invalidBody = (await invalidRes.json()) as { error?: string };
        assert.ok(invalidBody.error?.includes("Assinatura"));
      }
    )
  );
});
