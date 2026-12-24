import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { POST } from "../src/app/api/stripe/webhook/route";
import { prisma } from "@/shared/database/prisma";

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa07_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa07_123456";

const PROF_A_ID = "00000000-0000-4000-8000-000000000701";
const PROF_B_ID = "00000000-0000-4000-8000-000000000702";
const APPT_HOLD_ID = "00000000-0000-4000-8000-000000000710";
const LEAD_PENDING_ID = "00000000-0000-4000-8000-000000000711";
const APPT_PAID_ID = "00000000-0000-4000-8000-000000000720";
const LEAD_PAID_ID = "00000000-0000-4000-8000-000000000721";

interface StoredAppointment {
  id: string;
  userId: string;
  confirmationStatus: string;
  isPaid: boolean;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
}

interface StoredLead {
  id: string;
  userId: string;
  appointmentId: string | null;
  status: string;
  stripePaymentIntentId: string | null;
}

function createSignedRequest(payloadObj: Record<string, unknown>, secret = TEST_WEBHOOK_SECRET): Request {
  const payload = JSON.stringify(payloadObj);
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  return new Request("http://localhost:3000/api/stripe/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": signature,
    },
    body: payload,
  });
}

function createExpiredSessionRequest(params: {
  eventId?: string;
  sessionId: string;
  appointmentId?: string;
  leadId?: string;
  professionalUserId?: string;
}): Request {
  const metadata: Record<string, string> = {
    kind: "marketplace_booking",
  };
  if (params.appointmentId !== undefined) metadata.appointmentId = params.appointmentId;
  if (params.leadId !== undefined) metadata.leadId = params.leadId;
  if (params.professionalUserId !== undefined) metadata.professionalUserId = params.professionalUserId;

  return createSignedRequest({
    id: params.eventId ?? `evt_qa07_expired_${params.sessionId}`,
    object: "event",
    type: "checkout.session.expired",
    data: {
      object: {
        id: params.sessionId,
        object: "checkout.session",
        mode: "payment",
        payment_status: "unpaid",
        metadata,
      },
    },
  });
}

function createChargeRefundedRequest(params: {
  eventId: string;
  chargeId?: string;
  paymentIntent: string | { id: string } | null;
  amount?: number;
  amountRefunded?: number;
  refunded: boolean;
}): Request {
  const chargeObj: Record<string, unknown> = {
    id: params.chargeId ?? "ch_qa07_001",
    object: "charge",
    payment_intent: params.paymentIntent,
    refunded: params.refunded,
  };
  if (params.amount !== undefined) chargeObj.amount = params.amount;
  if (params.amountRefunded !== undefined) chargeObj.amount_refunded = params.amountRefunded;

  return createSignedRequest({
    id: params.eventId,
    object: "event",
    type: "charge.refunded",
    data: {
      object: chargeObj,
    },
  });
}

function matchesAppointmentWhere(row: StoredAppointment, where: Record<string, unknown>): boolean {
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (typeof where.userId === "string" && row.userId !== where.userId) return false;
  if (typeof where.confirmationStatus === "string" && row.confirmationStatus !== where.confirmationStatus) {
    return false;
  }
  if (typeof where.isPaid === "boolean" && row.isPaid !== where.isPaid) return false;
  if (typeof where.stripeCheckoutSessionId === "string" && row.stripeCheckoutSessionId !== where.stripeCheckoutSessionId) {
    return false;
  }
  if (typeof where.stripePaymentIntentId === "string" && row.stripePaymentIntentId !== where.stripePaymentIntentId) {
    return false;
  }
  return true;
}

function matchesLeadWhere(row: StoredLead, where: Record<string, unknown>): boolean {
  if (typeof where.id === "string" && row.id !== where.id) return false;
  if (typeof where.userId === "string" && row.userId !== where.userId) return false;
  if (typeof where.appointmentId === "string" && row.appointmentId !== where.appointmentId) return false;
  if (typeof where.status === "string" && row.status !== where.status) return false;
  if (typeof where.stripePaymentIntentId === "string" && row.stripePaymentIntentId !== where.stripePaymentIntentId) {
    return false;
  }
  return true;
}

async function withMockedPrismaEnv(
  initial: {
    appointments: StoredAppointment[];
    leads: StoredLead[];
  },
  fn: (ctx: {
    appointments: StoredAppointment[];
    leads: StoredLead[];
    operations: string[];
    consoleWarns: unknown[][];
    consoleErrors: unknown[][];
  }) => Promise<void>,
) {
  const prevKey = process.env.STRIPE_SECRET_KEY;
  const prevWebhook = process.env.STRIPE_WEBHOOK_SECRET;
  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;

  const appointments: StoredAppointment[] = initial.appointments.map((a) => ({ ...a }));
  const leads: StoredLead[] = initial.leads.map((l) => ({ ...l }));
  const operations: string[] = [];
  const consoleWarns: unknown[][] = [];
  const consoleErrors: unknown[][] = [];

  const origTransaction = prisma.$transaction;
  const origApptFindUnique = prisma.appointment.findUnique;
  const origApptUpdateMany = prisma.appointment.updateMany;
  const origApptDeleteMany = prisma.appointment.deleteMany;
  const origLeadFindFirst = prisma.acquisitionLead.findFirst;
  const origLeadUpdateMany = prisma.acquisitionLead.updateMany;
  const origPixPlanFindUnique = prisma.pixPlanPayment.findUnique;
  const origConsoleWarn = console.warn;
  const origConsoleError = console.error;

  console.warn = (...args: unknown[]) => {
    consoleWarns.push(args);
  };
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args);
  };

  const apptDelegate = {
    findUnique: async ({ where }: { where: { id?: string; stripeCheckoutSessionId?: string } }) => {
      operations.push("appointment.findUnique");
      return (
        appointments.find((a) => {
          if (where.id !== undefined && a.id !== where.id) return false;
          if (where.stripeCheckoutSessionId !== undefined && a.stripeCheckoutSessionId !== where.stripeCheckoutSessionId) {
            return false;
          }
          return true;
        }) ?? null
      );
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<StoredAppointment> }) => {
      operations.push("appointment.updateMany");
      let count = 0;
      for (const row of appointments) {
        if (matchesAppointmentWhere(row, where)) {
          Object.assign(row, data);
          count += 1;
        }
      }
      return { count };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      operations.push("appointment.deleteMany");
      let count = 0;
      for (let i = appointments.length - 1; i >= 0; i -= 1) {
        if (matchesAppointmentWhere(appointments[i], where)) {
          const deletedId = appointments[i].id;
          appointments.splice(i, 1);
          // Simula onDelete: SetNull em AcquisitionLead.appointmentId
          for (const lead of leads) {
            if (lead.appointmentId === deletedId) {
              lead.appointmentId = null;
            }
          }
          count += 1;
        }
      }
      return { count };
    },
  };

  const leadDelegate = {
    findFirst: async ({ where }: { where: Record<string, unknown> }) => {
      operations.push("acquisitionLead.findFirst");
      return leads.find((l) => matchesLeadWhere(l, where)) ?? null;
    },
    updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<StoredLead> }) => {
      operations.push("acquisitionLead.updateMany");
      let count = 0;
      for (const row of leads) {
        if (matchesLeadWhere(row, where)) {
          Object.assign(row, data);
          count += 1;
        }
      }
      return { count };
    },
  };

  const txMock = {
    $executeRaw: async () => 1,
    appointment: apptDelegate,
    acquisitionLead: leadDelegate,
  };

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    arg: ((tx: typeof txMock) => Promise<unknown>) | Array<Promise<unknown>>,
  ) => {
    operations.push("transaction.start");
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(txMock);
  };

  (prisma.appointment as unknown as Record<string, unknown>).findUnique = apptDelegate.findUnique;
  (prisma.appointment as unknown as Record<string, unknown>).updateMany = apptDelegate.updateMany;
  (prisma.appointment as unknown as Record<string, unknown>).deleteMany = apptDelegate.deleteMany;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).findFirst = leadDelegate.findFirst;
  (prisma.acquisitionLead as unknown as Record<string, unknown>).updateMany = leadDelegate.updateMany;
  (prisma.pixPlanPayment as unknown as Record<string, unknown>).findUnique = async () => null;

  try {
    await fn({ appointments, leads, operations, consoleWarns, consoleErrors });
  } finally {
    (prisma as unknown as { $transaction: unknown }).$transaction = origTransaction;
    (prisma.appointment as unknown as Record<string, unknown>).findUnique = origApptFindUnique;
    (prisma.appointment as unknown as Record<string, unknown>).updateMany = origApptUpdateMany;
    (prisma.appointment as unknown as Record<string, unknown>).deleteMany = origApptDeleteMany;
    (prisma.acquisitionLead as unknown as Record<string, unknown>).findFirst = origLeadFindFirst;
    (prisma.acquisitionLead as unknown as Record<string, unknown>).updateMany = origLeadUpdateMany;
    (prisma.pixPlanPayment as unknown as Record<string, unknown>).findUnique = origPixPlanFindUnique;
    console.warn = origConsoleWarn;
    console.error = origConsoleError;

    if (prevKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = prevKey;

    if (prevWebhook === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = prevWebhook;
  }
}

test("QA-07 (expired): session.id que nao pertence ao agendamento responde 200 sem apagar hold nem cancelar lead e emite warn saneado", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_HOLD_ID,
          userId: PROF_A_ID,
          confirmationStatus: "AWAITING_PAYMENT",
          isPaid: false,
          stripeCheckoutSessionId: "cs_qa07_sessao_atual_ativa",
          stripePaymentIntentId: null,
        },
      ],
      leads: [
        {
          id: LEAD_PENDING_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_HOLD_ID,
          status: "PENDING_PAYMENT",
          stripePaymentIntentId: null,
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      const req = createExpiredSessionRequest({
        sessionId: "cs_qa07_outra_sessao_expirada",
        appointmentId: APPT_HOLD_ID,
        leadId: LEAD_PENDING_ID,
        professionalUserId: PROF_A_ID,
      });

      const res = await POST(req);

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { received: true });
      assert.equal(
        appointments.length,
        1,
        "hold ativo vinculado a outro stripeCheckoutSessionId nao pode ser apagado",
      );
      assert.equal(
        leads[0].status,
        "PENDING_PAYMENT",
        "lead vinculado a outro stripeCheckoutSessionId nao pode ser cancelado",
      );
      assert.equal(consoleWarns.length, 1, "deve registrar warn estruturado para divergencia de sessao");
      assert.equal(consoleErrors.length, 0);
      const serializedWarn = JSON.stringify(consoleWarns);
      assert.match(serializedWarn, /session_mismatch/);
      assert.doesNotMatch(
        serializedWarn,
        /cs_qa07_|00000000-0000-4000-8000-|unit_test_stripe|unit_test_webhook/,
      );
    },
  );
});

test("QA-07 (expired): professionalUserId divergente do dono do agendamento responde 200 sem apagar hold nem cancelar lead e emite warn saneado", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_HOLD_ID,
          userId: PROF_A_ID,
          confirmationStatus: "AWAITING_PAYMENT",
          isPaid: false,
          stripeCheckoutSessionId: "cs_qa07_sessao_valida",
          stripePaymentIntentId: null,
        },
      ],
      leads: [
        {
          id: LEAD_PENDING_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_HOLD_ID,
          status: "PENDING_PAYMENT",
          stripePaymentIntentId: null,
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      const req = createExpiredSessionRequest({
        sessionId: "cs_qa07_sessao_valida",
        appointmentId: APPT_HOLD_ID,
        leadId: LEAD_PENDING_ID,
        professionalUserId: PROF_B_ID,
      });

      const res = await POST(req);

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { received: true });
      assert.equal(
        appointments.length,
        1,
        "hold pertencente a outro profissional (userId divergente) nao pode ser apagado",
      );
      assert.equal(
        leads[0].status,
        "PENDING_PAYMENT",
        "lead pertencente a outro profissional (userId divergente) nao pode ser cancelado",
      );
      assert.equal(consoleWarns.length, 1, "deve registrar warn estruturado para divergencia de profissional");
      assert.equal(consoleErrors.length, 0);
      const serializedWarn = JSON.stringify(consoleWarns);
      assert.match(serializedWarn, /professional_mismatch/);
      assert.doesNotMatch(
        serializedWarn,
        /cs_qa07_|00000000-0000-4000-8000-|unit_test_stripe|unit_test_webhook/,
      );
    },
  );
});

test("QA-07 (expired): professionalUserId ausente responde 200 sem apagar hold nem cancelar lead e emite warn saneado", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_HOLD_ID,
          userId: PROF_A_ID,
          confirmationStatus: "AWAITING_PAYMENT",
          isPaid: false,
          stripeCheckoutSessionId: "cs_qa07_sessao_sem_prof",
          stripePaymentIntentId: null,
        },
      ],
      leads: [
        {
          id: LEAD_PENDING_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_HOLD_ID,
          status: "PENDING_PAYMENT",
          stripePaymentIntentId: null,
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      const req = createExpiredSessionRequest({
        sessionId: "cs_qa07_sessao_sem_prof",
        appointmentId: APPT_HOLD_ID,
        leadId: LEAD_PENDING_ID,
      });

      const res = await POST(req);

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { received: true });
      assert.equal(appointments.length, 1, "sem professionalUserId o hold nao pode ser apagado");
      assert.equal(leads[0].status, "PENDING_PAYMENT", "sem professionalUserId o lead nao pode ser cancelado");
      assert.equal(consoleWarns.length, 1);
      assert.equal(consoleErrors.length, 0);
      const serializedWarn = JSON.stringify(consoleWarns);
      assert.match(serializedWarn, /missing_professional_user_id/);
      assert.doesNotMatch(
        serializedWarn,
        /cs_qa07_|00000000-0000-4000-8000-|unit_test_stripe|unit_test_webhook/,
      );
    },
  );
});

test("QA-07 (expired): sessao correta (session.id e userId compativeis) libera o hold e cancela o lead na ordem correta dentro de $transaction com 200", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_HOLD_ID,
          userId: PROF_A_ID,
          confirmationStatus: "AWAITING_PAYMENT",
          isPaid: false,
          stripeCheckoutSessionId: "cs_qa07_sessao_correta",
          stripePaymentIntentId: null,
        },
      ],
      leads: [
        {
          id: LEAD_PENDING_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_HOLD_ID,
          status: "PENDING_PAYMENT",
          stripePaymentIntentId: null,
        },
      ],
    },
    async ({ appointments, leads, operations, consoleWarns }) => {
      const req = createExpiredSessionRequest({
        sessionId: "cs_qa07_sessao_correta",
        appointmentId: APPT_HOLD_ID,
        leadId: LEAD_PENDING_ID,
        professionalUserId: PROF_A_ID,
      });

      const res = await POST(req);

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { received: true });
      assert.equal(appointments.length, 0, "hold correspondente deve ser removido ao expirar");
      assert.equal(leads[0].status, "CANCELLED", "lead correspondente deve passar para CANCELLED");
      assert.equal(consoleWarns.length, 0);
      assert.deepEqual(
        operations,
        ["transaction.start", "appointment.findUnique", "acquisitionLead.updateMany", "appointment.deleteMany"],
        "lead deve ser atualizado antes de deletar o agendamento dentro da mesma transacao",
      );
    },
  );
});

test("QA-07 (charge.refunded): reembolso parcial mantem lead PAID e agendamento pago e responde 200 sem log de alerta", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_PAID_ID,
          userId: PROF_A_ID,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripeCheckoutSessionId: "cs_qa07_pago_001",
          stripePaymentIntentId: "pi_qa07_partial_001",
        },
      ],
      leads: [
        {
          id: LEAD_PAID_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_PAID_ID,
          status: "PAID",
          stripePaymentIntentId: "pi_qa07_partial_001",
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      const req = createChargeRefundedRequest({
        eventId: "evt_qa07_partial_1",
        paymentIntent: "pi_qa07_partial_001",
        amount: 20000,
        amountRefunded: 5000,
        refunded: false,
      });

      const res = await POST(req);

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { received: true });
      assert.equal(
        leads[0].status,
        "PAID",
        "reembolso parcial (5000 de 20000) deve manter AcquisitionLead como PAID",
      );
      assert.equal(appointments[0].isPaid, true, "agendamento deve permanecer pago no reembolso parcial");
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");
      assert.equal(consoleWarns.length, 0, "reembolso parcial nao deve emitir log de alerta");
      assert.equal(consoleErrors.length, 0);
    },
  );
});

test("QA-07 (charge.refunded): reembolso total unico mantem lead PAID e agendamento pago/CONFIRMED com 200 sem log de alerta", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_PAID_ID,
          userId: PROF_A_ID,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripeCheckoutSessionId: "cs_qa07_pago_002",
          stripePaymentIntentId: "pi_qa07_full_001",
        },
      ],
      leads: [
        {
          id: LEAD_PAID_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_PAID_ID,
          status: "PAID",
          stripePaymentIntentId: "pi_qa07_full_001",
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      const req = createChargeRefundedRequest({
        eventId: "evt_qa07_full_1",
        paymentIntent: "pi_qa07_full_001",
        amount: 20000,
        amountRefunded: 20000,
        refunded: true,
      });

      const res = await POST(req);

      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { received: true });
      assert.equal(leads[0].status, "PAID", "reembolso total nao deve alterar AcquisitionLead (comissao mantida)");
      assert.equal(appointments[0].isPaid, true, "reembolso total nao altera Appointment.isPaid");
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");
      assert.equal(consoleWarns.length, 0);
      assert.equal(consoleErrors.length, 0);
    },
  );
});

test("QA-07 (charge.refunded): multiplos reembolsos parciais acumulados ate o total mantem lead PAID e agendamento pago/CONFIRMED com 200", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_PAID_ID,
          userId: PROF_A_ID,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripeCheckoutSessionId: "cs_qa07_pago_003",
          stripePaymentIntentId: "pi_qa07_accum_001",
        },
      ],
      leads: [
        {
          id: LEAD_PAID_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_PAID_ID,
          status: "PAID",
          stripePaymentIntentId: "pi_qa07_accum_001",
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      // 1o reembolso parcial: R$ 80,00 de R$ 200,00
      const res1 = await POST(
        createChargeRefundedRequest({
          eventId: "evt_qa07_accum_1",
          paymentIntent: "pi_qa07_accum_001",
          amount: 20000,
          amountRefunded: 8000,
          refunded: false,
        }),
      );
      assert.equal(res1.status, 200);
      assert.equal(leads[0].status, "PAID", "apos 1o parcial (8000/20000), lead deve continuar PAID");
      assert.equal(appointments[0].isPaid, true);
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");

      // 2o reembolso parcial: acumulado R$ 150,00 de R$ 200,00
      const res2 = await POST(
        createChargeRefundedRequest({
          eventId: "evt_qa07_accum_2",
          paymentIntent: "pi_qa07_accum_001",
          amount: 20000,
          amountRefunded: 15000,
          refunded: false,
        }),
      );
      assert.equal(res2.status, 200);
      assert.equal(leads[0].status, "PAID", "apos 2o parcial (15000/20000), lead deve continuar PAID");
      assert.equal(appointments[0].isPaid, true);
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");

      // 3o reembolso completando o total: acumulado R$ 200,00 de R$ 200,00
      const res3 = await POST(
        createChargeRefundedRequest({
          eventId: "evt_qa07_accum_3",
          paymentIntent: "pi_qa07_accum_001",
          amount: 20000,
          amountRefunded: 20000,
          refunded: true,
        }),
      );
      assert.equal(res3.status, 200);
      assert.equal(
        leads[0].status,
        "PAID",
        "mesmo quando parciais acumulados atingem amount (20000/20000), lead deve continuar PAID",
      );
      assert.equal(appointments[0].isPaid, true);
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");
      assert.equal(consoleWarns.length, 0);
      assert.equal(consoleErrors.length, 0);
    },
  );
});

test("QA-07 (charge.refunded): charge.amount ausente ou zero mantem lead PAID e agendamento pago/CONFIRMED com 200", async () => {
  await withMockedPrismaEnv(
    {
      appointments: [
        {
          id: APPT_PAID_ID,
          userId: PROF_A_ID,
          confirmationStatus: "CONFIRMED",
          isPaid: true,
          stripeCheckoutSessionId: "cs_qa07_pago_004",
          stripePaymentIntentId: "pi_qa07_zero_amount_001",
        },
      ],
      leads: [
        {
          id: LEAD_PAID_ID,
          userId: PROF_A_ID,
          appointmentId: APPT_PAID_ID,
          status: "PAID",
          stripePaymentIntentId: "pi_qa07_zero_amount_001",
        },
      ],
    },
    async ({ appointments, leads, consoleWarns, consoleErrors }) => {
      // Caso 1: amount ausente (undefined)
      const resMissing = await POST(
        createChargeRefundedRequest({
          eventId: "evt_qa07_amount_missing",
          paymentIntent: "pi_qa07_zero_amount_001",
          amountRefunded: 20000,
          refunded: true,
        }),
      );
      assert.equal(resMissing.status, 200);
      assert.equal(leads[0].status, "PAID", "amount ausente deve manter lead PAID");
      assert.equal(appointments[0].isPaid, true);
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");

      // Caso 2: amount === 0
      const resZero = await POST(
        createChargeRefundedRequest({
          eventId: "evt_qa07_amount_zero",
          paymentIntent: "pi_qa07_zero_amount_001",
          amount: 0,
          amountRefunded: 0,
          refunded: true,
        }),
      );
      assert.equal(resZero.status, 200);
      assert.equal(leads[0].status, "PAID", "amount zero deve manter lead PAID");
      assert.equal(appointments[0].isPaid, true);
      assert.equal(appointments[0].confirmationStatus, "CONFIRMED");
      assert.equal(consoleWarns.length, 0);
      assert.equal(consoleErrors.length, 0);
    },
  );
});
