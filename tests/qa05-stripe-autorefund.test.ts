import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa05_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa05_123456";

async function withWebhookEnv(fn: () => Promise<void>) {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevWebhook = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  try {
    await fn();
  } finally {
    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;

    if (prevWebhook === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWebhook;
  }
}

function createSignedMarketplaceCompletedRequest(
  overrides: {
    eventId?: string;
    sessionId?: string;
    paymentIntent?: string | { id: string } | null;
    appointmentId?: string;
    leadId?: string;
    professionalUserId?: string;
    paymentStatus?: string;
  } = {},
  secret = TEST_WEBHOOK_SECRET,
) {
  const paymentIntent =
    overrides.paymentIntent !== undefined ? overrides.paymentIntent : "pi_qa05_intent_001";

  const payloadObj = {
    id: overrides.eventId ?? "evt_qa05_expired_hold_1",
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: overrides.sessionId ?? "cs_qa05_session_001",
        object: "checkout.session",
        mode: "payment",
        payment_status: overrides.paymentStatus ?? "paid",
        payment_intent: paymentIntent,
        customer_details: {
          name: "Paciente Confidencial Silva",
          email: "paciente.confidencial@psiquia.test",
        },
        metadata: {
          kind: "marketplace_booking",
          appointmentId: overrides.appointmentId ?? "00000000-0000-4000-8000-000000000501",
          leadId: overrides.leadId ?? "00000000-0000-4000-8000-000000000502",
          professionalUserId: overrides.professionalUserId ?? "00000000-0000-4000-8000-000000000503",
        },
      },
    },
  };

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

interface RefundCallRecord {
  params: Record<string, unknown>;
  options?: { idempotencyKey?: string };
}

async function withMockedWebhookEnv(
  options: {
    existingAppt?: Record<string, unknown> | null;
    refundHandler: (
      params: Record<string, unknown>,
      reqOptions?: { idempotencyKey?: string },
    ) => Promise<Record<string, unknown>>;
  },
  fn: (spies: {
    refundCalls: RefundCallRecord[];
    appointmentUpdateCalls: number;
    leadUpdateCalls: number;
    consoleErrors: unknown[][];
  }) => Promise<void>,
) {
  await withWebhookEnv(async () => {
    const stripe = getStripe();
    const origRefundCreate = stripe.refunds.create;
    const origTransaction = prisma.$transaction;
    const origConsoleError = console.error;

    const spies = {
      refundCalls: [] as RefundCallRecord[],
      appointmentUpdateCalls: 0,
      leadUpdateCalls: 0,
      consoleErrors: [] as unknown[][],
    };

    console.error = (...args: unknown[]) => {
      spies.consoleErrors.push(args);
    };

    (stripe.refunds as unknown as { create: typeof options.refundHandler }).create = async (
      params,
      reqOptions,
    ) => {
      spies.refundCalls.push({ params, options: reqOptions });
      return options.refundHandler(params, reqOptions);
    };

    const txMock = {
      $executeRaw: async () => 1,
      appointment: {
        findUnique: async () => options.existingAppt ?? null,
        updateMany: async () => {
          spies.appointmentUpdateCalls += 1;
          return { count: 0 };
        },
      },
      acquisitionLead: {
        updateMany: async () => {
          spies.leadUpdateCalls += 1;
          return { count: 0 };
        },
      },
    };

    (prisma as unknown as { $transaction: unknown }).$transaction = async (
      callback: (tx: typeof txMock) => Promise<unknown>,
    ) => callback(txMock);

    try {
      await fn(spies);
    } finally {
      stripe.refunds.create = origRefundCreate;
      (prisma as unknown as { $transaction: unknown }).$transaction = origTransaction;
      console.error = origConsoleError;
    }
  });
}

test("QA-05: falha no auto-refund responde 500 (e nao 200), sem vazar dados sensiveis nem marcar agendamento como pago", async () => {
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        const err = new Error(
          `Stripe 503 upstream failure for cs_qa05_session_001 pi_qa05_intent_001 Paciente Confidencial Silva ${TEST_STRIPE_KEY}`,
        ) as Error & { status?: number; code?: string };
        err.name = "StripeAPIError";
        err.status = 503;
        err.code = "api_error";
        throw err;
      },
    },
    async (spies) => {
      const req = createSignedMarketplaceCompletedRequest();
      const res = await POST(req);

      assert.equal(res.status, 500, "falha no auto-refund deve responder 500 para a Stripe reenviar");
      assert.equal(spies.refundCalls.length, 1);
      assert.equal(
        spies.refundCalls[0].options?.idempotencyKey,
        "psiquia-expired-refund-cs_qa05_session_001",
      );
      assert.equal(spies.appointmentUpdateCalls, 0, "nao deve marcar agendamento como pago nem confirmado");
      assert.equal(spies.leadUpdateCalls, 0, "nao deve marcar lead como pago");

      const body = (await res.json()) as { error?: string };
      const serializedBody = JSON.stringify(body);
      assert.equal(body.error, "Erro ao processar evento do Stripe.");
      assert.doesNotMatch(serializedBody, /cs_qa05_|pi_qa05_|evt_qa05_|unit_test_stripe/);
      assert.doesNotMatch(serializedBody, /Paciente|confidencial|stack|StripeAPIError|503/i);

      // Confirma que os logs tambem nao vazam dados clinicos, PII, chaves nem IDs do Stripe
      const serializedLogs = JSON.stringify(spies.consoleErrors);
      assert.doesNotMatch(serializedLogs, /Paciente|confidencial|unit_test_stripe|unit_test_webhook/i);
      assert.doesNotMatch(serializedLogs, /cs_qa05_session_001|pi_qa05_intent_001/);
    },
  );
});

test("QA-05: falha transitoria no refund seguida de sucesso no reenvio gera exatamente 1 refund e responde 200", async () => {
  let attempt = 0;
  const createdRefundsByKey = new Map<string, { id: string }>();

  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async (_params, reqOptions) => {
        attempt += 1;
        if (attempt === 1) {
          const err = new Error("Transient Stripe timeout") as Error & { status?: number };
          err.name = "StripeConnectionError";
          err.status = 504;
          throw err;
        }

        const key = reqOptions?.idempotencyKey;
        assert.ok(key, "refund deve sempre enviar idempotencyKey");
        if (!createdRefundsByKey.has(key)) {
          createdRefundsByKey.set(key, { id: `refund_qa05_${createdRefundsByKey.size + 1}` });
        }
        return createdRefundsByKey.get(key)!;
      },
    },
    async (spies) => {
      // Tentativa 1: falha transitoria -> 500
      const res1 = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(res1.status, 500, "primeira tentativa com falha transitoria deve responder 500");
      assert.equal(createdRefundsByKey.size, 0, "nenhum refund criado na tentativa que falhou");

      // Tentativa 2 (reenvio da Stripe): sucesso -> 200
      const res2 = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(res2.status, 200, "reenvio bem-sucedido deve responder 200");
      assert.deepEqual(await res2.json(), { received: true });
      assert.equal(createdRefundsByKey.size, 1, "deve existir exatamente 1 refund criado");
      assert.equal(spies.refundCalls.length, 2);
      assert.equal(
        spies.refundCalls[0].options?.idempotencyKey,
        spies.refundCalls[1].options?.idempotencyKey,
        "reenvio deve reutilizar exatamente a mesma idempotencyKey",
      );
      assert.equal(spies.appointmentUpdateCalls, 0);
    },
  );
});

test("QA-05: evento duplicado depois do sucesso nao gera segundo refund (idempotencyKey e charge_already_refunded)", async () => {
  const createdRefundsByKey = new Map<string, { id: string }>();

  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async (_params, reqOptions) => {
        const key = reqOptions?.idempotencyKey;
        assert.ok(key, "refund deve sempre enviar idempotencyKey");
        if (createdRefundsByKey.has(key)) {
          return createdRefundsByKey.get(key)!;
        }
        const refund = { id: `refund_qa05_unique_${createdRefundsByKey.size + 1}` };
        createdRefundsByKey.set(key, refund);
        return refund;
      },
    },
    async (spies) => {
      const res1 = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(res1.status, 200);

      // Entrega duplicada dentro da janela de idempotencia da Stripe
      const res2 = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(res2.status, 200);
      assert.equal(createdRefundsByKey.size, 1, "duplicata nao deve criar segundo refund");
      assert.equal(
        spies.refundCalls[0].options?.idempotencyKey,
        spies.refundCalls[1].options?.idempotencyKey,
      );
    },
  );

  // Entrega duplicada tardia (apos expiracao do cache de 24h da Stripe) retornando charge_already_refunded
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        const err = new Error("Charge has already been refunded.") as Error & {
          code?: string;
          status?: number;
        };
        err.name = "StripeInvalidRequestError";
        err.code = "charge_already_refunded";
        err.status = 400;
        throw err;
      },
    },
    async () => {
      const res = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(
        res.status,
        200,
        "charge_already_refunded em evento duplicado tardio deve ser tratado de forma idempotente (200)",
      );
      assert.deepEqual(await res.json(), { received: true });
    },
  );
});

test("QA-05: assinatura invalida continua rejeitada com 400 sem tocar em refund", async () => {
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        throw new Error("refund nunca deveria ser chamado para assinatura invalida");
      },
    },
    async (spies) => {
      const badReq = createSignedMarketplaceCompletedRequest({}, "assinatura_invalida_qa05");
      const res = await POST(badReq);

      assert.equal(res.status, 400);
      assert.equal(spies.refundCalls.length, 0, "assinatura invalida nunca pode disparar refund");
      assert.equal(spies.appointmentUpdateCalls, 0);
    },
  );
});

test("QA-05 (contorno): payment_intent expandido como objeto e outros erros 400 da Stripe ainda propagam 500", async () => {
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        const err = new Error("No such payment_intent") as Error & {
          code?: string;
          status?: number;
        };
        err.name = "StripeInvalidRequestError";
        err.code = "resource_missing";
        err.status = 400;
        throw err;
      },
    },
    async (spies) => {
      const req = createSignedMarketplaceCompletedRequest({
        paymentIntent: { id: "pi_qa05_expanded_obj" },
      });
      const res = await POST(req);

      assert.equal(res.status, 500, "erro diferente de charge_already_refunded deve subir como 500");
      assert.equal(spies.refundCalls.length, 1);
      assert.equal(spies.refundCalls[0].params.payment_intent, "pi_qa05_expanded_obj");
      assert.equal(spies.refundCalls[0].params.refund_application_fee, true);
      assert.equal(spies.refundCalls[0].params.reverse_transfer, true);
    },
  );
});

test("QA-05 (contorno): rejeicao nao-Error ou code parecido em refunds.create ainda propaga 500 (fail-closed) e unpaid/mismatch nao dispara refund", async () => {
  // 1) Rejeicao com string bruta (nao-Error) contendo dados sensiveis -> deve propagar 500 sem vazar
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        throw "ECONNRESET cs_qa05_session_001 Paciente Confidencial";
      },
    },
    async (spies) => {
      const res = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(res.status, 500, "rejeicao nao-Error deve propagar 500");
      const serializedBody = JSON.stringify(await res.json());
      assert.doesNotMatch(serializedBody, /ECONNRESET|cs_qa05_|Paciente/i);
      const serializedLogs = JSON.stringify(spies.consoleErrors);
      assert.doesNotMatch(serializedLogs, /ECONNRESET|cs_qa05_|Paciente/i);
    },
  );

  // 2) Objeto de erro com code parecido mas diferente de charge_already_refunded -> deve propagar 500
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        throw { code: "charge_already_refunded_partial", status: 400 };
      },
    },
    async () => {
      const res = await POST(createSignedMarketplaceCompletedRequest());
      assert.equal(res.status, 500, "code diferente de charge_already_refunded deve propagar 500");
    },
  );

  // 3) Guarda de regressao: payment_status !== "paid" nao dispara refund
  await withMockedWebhookEnv(
    {
      existingAppt: null,
      refundHandler: async () => {
        throw new Error("unpaid nao deve chamar refund");
      },
    },
    async (spies) => {
      const req = createSignedMarketplaceCompletedRequest({ paymentStatus: "unpaid" });
      const res = await POST(req);
      assert.equal(res.status, 200);
      assert.equal(spies.refundCalls.length, 0);
      assert.equal(spies.appointmentUpdateCalls, 0);
    },
  );

  // 4) Guarda de regressao: mismatch de profissional nao dispara auto-refund do fluxo missing
  await withMockedWebhookEnv(
    {
      existingAppt: {
        id: "00000000-0000-4000-8000-000000000501",
        userId: "00000000-0000-4000-8000-000000009999",
        stripeCheckoutSessionId: "cs_qa05_session_001",
        isPaid: false,
      },
      refundHandler: async () => {
        throw new Error("mismatch nao deve disparar auto-refund do fluxo missing");
      },
    },
    async (spies) => {
      const req = createSignedMarketplaceCompletedRequest();
      const res = await POST(req);
      assert.equal(res.status, 200);
      assert.equal(spies.refundCalls.length, 0);
      assert.equal(spies.appointmentUpdateCalls, 0);
    },
  );
});
