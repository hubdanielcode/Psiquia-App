import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";
import { addDaysUTC3, buildUTC3Date, getUTC3Parts } from "@/shared/datetime/date-utils";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa14b_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa14b_123456";
const PROF_ID = "00000000-0000-4000-8000-000000014b01";
const EXPIRED_APPT_ID = "00000000-0000-4000-8000-000000014b10";
const EXPIRED_LEAD_ID = "00000000-0000-4000-8000-000000014b11";
const COMPETING_APPT_ID = "00000000-0000-4000-8000-000000014b12";

interface StoredAppointment {
  id: string;
  userId: string;
  name: string;
  date: Date;
  durationMinutes: number;
  isPaid: boolean;
  confirmationStatus: string;
  paymentHoldExpiresAt: Date | null;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
}

interface StoredLead {
  id: string;
  userId: string;
  appointmentId: string | null;
  status: string;
}

interface RefundCallRecord {
  params: Record<string, unknown>;
  options?: { idempotencyKey?: string };
}

function buildFutureSlotDate(daysAhead = 5, hour = 14): Date {
  const future = addDaysUTC3(new Date(), daysAhead);
  const parts = getUTC3Parts(future);
  return buildUTC3Date(parts.year, parts.monthIndex, parts.day, hour, 0);
}

function makeSlotTakenAppointments(sessionId: string): StoredAppointment[] {
  const now = new Date();
  const slotDate = buildFutureSlotDate(5, 14);
  return [
    {
      id: EXPIRED_APPT_ID,
      userId: PROF_ID,
      name: "Paciente A Confidencial",
      date: slotDate,
      durationMinutes: 60,
      isPaid: false,
      confirmationStatus: "AWAITING_PAYMENT",
      paymentHoldExpiresAt: new Date(now.getTime() - 20 * 60_000),
      stripeCheckoutSessionId: sessionId,
      stripePaymentIntentId: null,
    },
    {
      id: COMPETING_APPT_ID,
      userId: PROF_ID,
      name: "Paciente B Ocupante",
      date: slotDate,
      durationMinutes: 60,
      isPaid: false,
      confirmationStatus: "PENDING",
      paymentHoldExpiresAt: null,
      stripeCheckoutSessionId: null,
      stripePaymentIntentId: null,
    },
  ];
}

function createSignedNoPiCompletedRequest(sessionId: string, eventId = `evt_qa14b_${sessionId}`): Request {
  const payload = JSON.stringify({
    id: eventId,
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: sessionId,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        payment_intent: null,
        customer_details: {
          name: "Paciente A Confidencial",
          email: "paciente.confidencial@psiquia.test",
        },
        metadata: {
          kind: "marketplace_booking",
          appointmentId: EXPIRED_APPT_ID,
          leadId: EXPIRED_LEAD_ID,
          professionalUserId: PROF_ID,
        },
      },
    },
  });

  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret: TEST_WEBHOOK_SECRET,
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

function matchesAppointmentWhere(row: StoredAppointment, where: Record<string, unknown>): boolean {
  if (!where) return true;
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (where.id && typeof where.id === "object") {
    const idCond = where.id as { in?: string[]; not?: string };
    if (Array.isArray(idCond.in) && !idCond.in.includes(row.id)) return false;
    if (typeof idCond.not === "string" && row.id === idCond.not) return false;
  }
  if (typeof where.userId === "string" && row.userId !== where.userId) return false;
  if (typeof where.isPaid === "boolean" && row.isPaid !== where.isPaid) return false;
  if (typeof where.confirmationStatus === "string" && row.confirmationStatus !== where.confirmationStatus) {
    return false;
  }
  if (where.confirmationStatus && typeof where.confirmationStatus === "object") {
    const statusCond = where.confirmationStatus as { not?: string };
    if (typeof statusCond.not === "string" && row.confirmationStatus === statusCond.not) return false;
  }
  return true;
}

async function withQa14bEnv(
  options: {
    initialAppointments: StoredAppointment[];
    retrieveHandler: (sessionId: string) => Promise<{ id: string; payment_intent: string | { id: string } | null }>;
    refundHandler?: (
      params: Record<string, unknown>,
      reqOptions?: { idempotencyKey?: string },
    ) => Promise<Record<string, unknown>>;
  },
  fn: (ctx: {
    appointments: StoredAppointment[];
    leads: StoredLead[];
    retrieveCalls: string[];
    refundCalls: RefundCallRecord[];
    consoleErrors: unknown[][];
    setRetrieveHandler: (
      next: (sessionId: string) => Promise<{ id: string; payment_intent: string | { id: string } | null }>,
    ) => void;
    setRefundHandler: (
      next: (
        params: Record<string, unknown>,
        reqOptions?: { idempotencyKey?: string },
      ) => Promise<Record<string, unknown>>,
    ) => void;
  }) => Promise<void>,
) {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevSecret = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const appointments: StoredAppointment[] = options.initialAppointments.map((a) => ({ ...a }));
  const leads: StoredLead[] = [
    {
      id: EXPIRED_LEAD_ID,
      userId: PROF_ID,
      appointmentId: EXPIRED_APPT_ID,
      status: "PENDING_PAYMENT",
    },
  ];
  const retrieveCalls: string[] = [];
  const refundCalls: RefundCallRecord[] = [];
  const consoleErrors: unknown[][] = [];

  let currentRetrieveHandler = options.retrieveHandler;
  let currentRefundHandler =
    options.refundHandler ??
    (async (_params, reqOptions) => ({ id: `re_qa14b_${reqOptions?.idempotencyKey ?? refundCalls.length}` }));

  const stripe = getStripe();
  const origRetrieve = stripe.checkout.sessions.retrieve;
  const origRefundCreate = stripe.refunds.create;
  const origTransaction = prisma.$transaction;
  const origConsoleError = console.error;

  console.error = (...args: unknown[]) => {
    consoleErrors.push(args);
  };

  (stripe.checkout.sessions as unknown as {
    retrieve: (sessionId: string) => Promise<{ id: string; payment_intent: string | { id: string } | null }>;
  }).retrieve = async (sessionId: string) => {
    retrieveCalls.push(sessionId);
    return currentRetrieveHandler(sessionId);
  };

  (stripe.refunds as unknown as {
    create: (
      params: Record<string, unknown>,
      reqOptions?: { idempotencyKey?: string },
    ) => Promise<Record<string, unknown>>;
  }).create = async (params, reqOptions) => {
    refundCalls.push({ params, options: reqOptions });
    return currentRefundHandler(params, reqOptions);
  };

  const txMock = {
    $executeRaw: async () => 1,
    appointment: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        appointments.find((a) => a.id === where.id) ?? null,
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        appointments.filter((a) => matchesAppointmentWhere(a, where ?? {})),
      updateMany: async () => ({ count: 0 }),
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        let count = 0;
        for (let i = appointments.length - 1; i >= 0; i -= 1) {
          if (matchesAppointmentWhere(appointments[i], where)) {
            appointments.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },
    },
    acquisitionLead: {
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        let count = 0;
        for (const lead of leads) {
          if (typeof where.id === "string" && lead.id !== where.id) continue;
          if (typeof where.userId === "string" && lead.userId !== where.userId) continue;
          if (typeof where.appointmentId === "string" && lead.appointmentId !== where.appointmentId) continue;
          if (typeof where.status === "string" && lead.status !== where.status) continue;
          if (typeof data.status === "string") lead.status = data.status;
          count += 1;
        }
        return { count };
      },
    },
  };

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    callback: (tx: typeof txMock) => Promise<unknown>,
  ) => callback(txMock);

  try {
    await fn({
      appointments,
      leads,
      retrieveCalls,
      refundCalls,
      consoleErrors,
      setRetrieveHandler: (next) => {
        currentRetrieveHandler = next;
      },
      setRefundHandler: (next) => {
        currentRefundHandler = next;
      },
    });
  } finally {
    stripe.checkout.sessions.retrieve = origRetrieve;
    stripe.refunds.create = origRefundCreate;
    (prisma as unknown as { $transaction: unknown }).$transaction = origTransaction;
    console.error = origConsoleError;

    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;

    if (prevSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevSecret;
  }
}

function assertNoSensitiveLeak(bodyText: string, consoleErrors: unknown[][], sessionId: string) {
  const combined = `${bodyText}\n${JSON.stringify(consoleErrors)}`;
  assert.doesNotMatch(combined, /Paciente|confidencial|unit_test_stripe|unit_test_webhook/i);
  assert.ok(!combined.includes(sessionId), "log/resposta nao pode vazar sessionId");
  assert.ok(!combined.includes(EXPIRED_APPT_ID), "log/resposta nao pode vazar appointmentId");
  assert.ok(!combined.includes(EXPIRED_LEAD_ID), "log/resposta nao pode vazar leadId");
  assert.ok(!combined.includes(PROF_ID), "log/resposta nao pode vazar professionalUserId");
}

// =============================================================================
// Cenários em "missing" (hold já removido antes do webhook)
// =============================================================================

test("QA-14b (missing): retrieve devolve payment_intent e estorna uma vez com refund_application_fee, reverse_transfer e idempotencyKey", async () => {
  const sessionId = "cs_qa14b_missing_ok";
  await withQa14bEnv(
    {
      initialAppointments: [],
      retrieveHandler: async (id) => ({ id, payment_intent: "pi_qa14b_missing_recovered" }),
    },
    async ({ retrieveCalls, refundCalls }) => {
      const res = await POST(createSignedNoPiCompletedRequest(sessionId));

      assert.equal(res.status, 200);
      assert.deepEqual(retrieveCalls, [sessionId]);
      assert.equal(refundCalls.length, 1);
      assert.deepEqual(refundCalls[0].params, {
        payment_intent: "pi_qa14b_missing_recovered",
        reason: "requested_by_customer",
        refund_application_fee: true,
        reverse_transfer: true,
      });
      assert.equal(refundCalls[0].options?.idempotencyKey, `psiquia-expired-refund-${sessionId}`);
    },
  );
});

test("QA-14b (missing): retrieve devolve payment_intent nulo -> responde 500 e registra console.error sem dados pessoais nem IDs", async () => {
  const sessionId = "cs_qa14b_missing_null";
  await withQa14bEnv(
    {
      initialAppointments: [],
      retrieveHandler: async (id) => ({ id, payment_intent: null }),
    },
    async ({ retrieveCalls, refundCalls, consoleErrors }) => {
      const res = await POST(createSignedNoPiCompletedRequest(sessionId));
      const bodyText = await res.text();

      assert.equal(res.status, 500);
      assert.deepEqual(retrieveCalls, [sessionId]);
      assert.equal(refundCalls.length, 0);
      assert.ok(consoleErrors.length >= 1, "deve registrar console.error");
      assertNoSensitiveLeak(bodyText, consoleErrors, sessionId);
    },
  );
});

test("QA-14b (missing): retrieve falha -> responde 500 e registra console.error sem dados pessoais nem IDs", async () => {
  const sessionId = "cs_qa14b_missing_fail";
  await withQa14bEnv(
    {
      initialAppointments: [],
      retrieveHandler: async () => {
        const err = new Error(
          `Stripe 503 failure for ${sessionId} ${EXPIRED_APPT_ID} Paciente A Confidencial ${TEST_STRIPE_KEY}`,
        ) as Error & { status?: number; code?: string };
        err.name = "StripeAPIError";
        err.status = 503;
        err.code = "api_error";
        throw err;
      },
    },
    async ({ retrieveCalls, refundCalls, consoleErrors }) => {
      const res = await POST(createSignedNoPiCompletedRequest(sessionId));
      const bodyText = await res.text();

      assert.equal(res.status, 500);
      assert.deepEqual(retrieveCalls, [sessionId]);
      assert.equal(refundCalls.length, 0);
      assert.ok(consoleErrors.length >= 1, "deve registrar console.error");
      assertNoSensitiveLeak(bodyText, consoleErrors, sessionId);
    },
  );
});

test("QA-14b (missing): nova tentativa depois da falha no retrieve consegue estornar e responde 200", async () => {
  const sessionId = "cs_qa14b_missing_retry_after_fail";
  let attempt = 0;

  await withQa14bEnv(
    {
      initialAppointments: [],
      retrieveHandler: async (id) => {
        attempt += 1;
        if (attempt === 1) {
          const err = new Error("Transient timeout") as Error & { status?: number };
          err.name = "StripeConnectionError";
          err.status = 504;
          throw err;
        }
        return { id, payment_intent: "pi_qa14b_missing_retry_ok" };
      },
    },
    async ({ retrieveCalls, refundCalls }) => {
      const first = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(first.status, 500);
      assert.equal(refundCalls.length, 0);

      const second = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(second.status, 200);
      assert.equal(retrieveCalls.length, 2);
      assert.equal(refundCalls.length, 1);
      assert.equal(refundCalls[0].params.payment_intent, "pi_qa14b_missing_retry_ok");
      assert.equal(refundCalls[0].params.refund_application_fee, true);
      assert.equal(refundCalls[0].params.reverse_transfer, true);
      assert.equal(refundCalls[0].options?.idempotencyKey, `psiquia-expired-refund-${sessionId}`);
    },
  );
});

test("QA-14b (missing): reenvio apos estorno nao duplica estorno (mesma idempotencyKey e charge_already_refunded)", async () => {
  const sessionId = "cs_qa14b_missing_redelivery";
  const createdByKey = new Map<string, { id: string }>();

  await withQa14bEnv(
    {
      initialAppointments: [],
      retrieveHandler: async (id) => ({ id, payment_intent: "pi_qa14b_missing_dedup" }),
      refundHandler: async (_params, reqOptions) => {
        const key = reqOptions?.idempotencyKey;
        assert.ok(key, "refund deve enviar idempotencyKey");
        if (!createdByKey.has(key)) {
          createdByKey.set(key, { id: `re_qa14b_unique_${createdByKey.size + 1}` });
        }
        return createdByKey.get(key)!;
      },
    },
    async ({ refundCalls, setRefundHandler }) => {
      const first = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(first.status, 200);
      assert.equal(createdByKey.size, 1);

      // Reenvio dentro da janela de idempotência da Stripe
      const second = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(second.status, 200);
      assert.equal(createdByKey.size, 1);
      assert.equal(refundCalls[0].options?.idempotencyKey, refundCalls[1].options?.idempotencyKey);

      // Reenvio tardio retornando charge_already_refunded
      setRefundHandler(async () => {
        const err = new Error("Charge already refunded") as Error & { code?: string; status?: number };
        err.code = "charge_already_refunded";
        err.status = 400;
        throw err;
      });
      const third = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(third.status, 200);
      assert.equal(createdByKey.size, 1);
    },
  );
});

// =============================================================================
// Cenários em "slot_taken" (hold ainda no banco, mas horário já ocupado)
// =============================================================================

test("QA-14b (slot_taken): retrieve devolve payment_intent, estorna uma vez, apaga hold vencido e cancela lead", async () => {
  const sessionId = "cs_qa14b_taken_ok";
  await withQa14bEnv(
    {
      initialAppointments: makeSlotTakenAppointments(sessionId),
      retrieveHandler: async (id) => ({ id, payment_intent: { id: "pi_qa14b_taken_recovered" } }),
    },
    async ({ appointments, leads, retrieveCalls, refundCalls }) => {
      const res = await POST(createSignedNoPiCompletedRequest(sessionId));

      assert.equal(res.status, 200);
      assert.deepEqual(retrieveCalls, [sessionId]);
      assert.equal(refundCalls.length, 1);
      assert.deepEqual(refundCalls[0].params, {
        payment_intent: "pi_qa14b_taken_recovered",
        reason: "requested_by_customer",
        refund_application_fee: true,
        reverse_transfer: true,
      });
      assert.equal(refundCalls[0].options?.idempotencyKey, `psiquia-expired-refund-${sessionId}`);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), false, "hold conflitante deve ser apagado");
      assert.equal(appointments.some((a) => a.id === COMPETING_APPT_ID), true, "agendamento concorrente deve permanecer");
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "CANCELLED");
    },
  );
});

test("QA-14b (slot_taken): retrieve devolve payment_intent nulo -> responde 500, preserva hold/lead e registra console.error sem vazamento", async () => {
  const sessionId = "cs_qa14b_taken_null";
  await withQa14bEnv(
    {
      initialAppointments: makeSlotTakenAppointments(sessionId),
      retrieveHandler: async (id) => ({ id, payment_intent: null }),
    },
    async ({ appointments, leads, retrieveCalls, refundCalls, consoleErrors }) => {
      const res = await POST(createSignedNoPiCompletedRequest(sessionId));
      const bodyText = await res.text();

      assert.equal(res.status, 500);
      assert.deepEqual(retrieveCalls, [sessionId]);
      assert.equal(refundCalls.length, 0);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), true, "hold deve ser preservado");
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "PENDING_PAYMENT");
      assert.ok(consoleErrors.length >= 1, "deve registrar console.error");
      assertNoSensitiveLeak(bodyText, consoleErrors, sessionId);
    },
  );
});

test("QA-14b (slot_taken): retrieve falha -> responde 500, preserva hold/lead e registra console.error sem vazamento", async () => {
  const sessionId = "cs_qa14b_taken_fail";
  await withQa14bEnv(
    {
      initialAppointments: makeSlotTakenAppointments(sessionId),
      retrieveHandler: async () => {
        const err = new Error(
          `Stripe 503 error for ${sessionId} ${EXPIRED_APPT_ID} Paciente A Confidencial ${TEST_STRIPE_KEY}`,
        ) as Error & { status?: number; code?: string };
        err.name = "StripeAPIError";
        err.status = 503;
        err.code = "api_error";
        throw err;
      },
    },
    async ({ appointments, leads, retrieveCalls, refundCalls, consoleErrors }) => {
      const res = await POST(createSignedNoPiCompletedRequest(sessionId));
      const bodyText = await res.text();

      assert.equal(res.status, 500);
      assert.deepEqual(retrieveCalls, [sessionId]);
      assert.equal(refundCalls.length, 0);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), true, "hold deve ser preservado");
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "PENDING_PAYMENT");
      assert.ok(consoleErrors.length >= 1, "deve registrar console.error");
      assertNoSensitiveLeak(bodyText, consoleErrors, sessionId);
    },
  );
});

test("QA-14b (slot_taken): nova tentativa depois da falha no retrieve estorna, apaga hold e cancela lead", async () => {
  const sessionId = "cs_qa14b_taken_retry_after_fail";
  let attempt = 0;

  await withQa14bEnv(
    {
      initialAppointments: makeSlotTakenAppointments(sessionId),
      retrieveHandler: async (id) => {
        attempt += 1;
        if (attempt === 1) {
          const err = new Error("Transient timeout") as Error & { status?: number };
          err.name = "StripeConnectionError";
          err.status = 504;
          throw err;
        }
        return { id, payment_intent: "pi_qa14b_taken_retry_ok" };
      },
    },
    async ({ appointments, leads, retrieveCalls, refundCalls }) => {
      const first = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(first.status, 500);
      assert.equal(refundCalls.length, 0);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), true);
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "PENDING_PAYMENT");

      const second = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(second.status, 200);
      assert.equal(retrieveCalls.length, 2);
      assert.equal(refundCalls.length, 1);
      assert.equal(refundCalls[0].params.payment_intent, "pi_qa14b_taken_retry_ok");
      assert.equal(refundCalls[0].params.refund_application_fee, true);
      assert.equal(refundCalls[0].params.reverse_transfer, true);
      assert.equal(refundCalls[0].options?.idempotencyKey, `psiquia-expired-refund-${sessionId}`);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), false);
      assert.equal(leads.find((l) => l.id === EXPIRED_LEAD_ID)?.status, "CANCELLED");
    },
  );
});

test("QA-14b (slot_taken): reenvio apos estorno nao duplica estorno (mesma idempotencyKey e charge_already_refunded)", async () => {
  const sessionId = "cs_qa14b_taken_redelivery";
  const createdByKey = new Map<string, { id: string }>();

  await withQa14bEnv(
    {
      initialAppointments: makeSlotTakenAppointments(sessionId),
      retrieveHandler: async (id) => ({ id, payment_intent: "pi_qa14b_taken_dedup" }),
      refundHandler: async (_params, reqOptions) => {
        const key = reqOptions?.idempotencyKey;
        assert.ok(key, "refund deve enviar idempotencyKey");
        if (!createdByKey.has(key)) {
          createdByKey.set(key, { id: `re_qa14b_taken_unique_${createdByKey.size + 1}` });
        }
        return createdByKey.get(key)!;
      },
    },
    async ({ appointments, refundCalls, setRefundHandler }) => {
      const first = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(first.status, 200);
      assert.equal(createdByKey.size, 1);
      assert.equal(appointments.some((a) => a.id === EXPIRED_APPT_ID), false);

      // Reenvio dentro da janela de idempotência (agora o hold já foi removido e cai em missing)
      const second = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(second.status, 200);
      assert.equal(createdByKey.size, 1);
      assert.equal(refundCalls[0].options?.idempotencyKey, refundCalls[1].options?.idempotencyKey);

      // Reenvio tardio retornando charge_already_refunded
      setRefundHandler(async () => {
        const err = new Error("Charge already refunded") as Error & { code?: string; status?: number };
        err.code = "charge_already_refunded";
        err.status = 400;
        throw err;
      });
      const third = await POST(createSignedNoPiCompletedRequest(sessionId));
      assert.equal(third.status, 200);
      assert.equal(createdByKey.size, 1);
    },
  );
});
