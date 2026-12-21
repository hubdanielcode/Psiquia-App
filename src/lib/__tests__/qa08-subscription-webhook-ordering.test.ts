import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import Stripe from "stripe";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;

// Stub Next.js request-scoped modules and `@/auth` before loading server actions so
// `syncCheckoutSessionAction` executes end-to-end against mocked Prisma/Stripe edges.
const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;
(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === "next/headers") {
    return {
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
    };
  }
  if (request === "next/cache") {
    return {
      revalidatePath: () => {},
    };
  }
  if (request === "next/navigation") {
    return {
      redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      },
    };
  }
  if (request === "@/auth" || request.endsWith("/auth") || request.endsWith("\\auth")) {
    return {
      auth: async () => mockedSession,
      signIn: async () => "",
      signOut: async () => {},
      isGoogleAuthConfigured: () => false,
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import { POST } from "../../app/api/stripe/webhook/route";
import { reconcileStripeSubscriptions } from "../stripe-reconcile";
import { getStripe } from "../stripe";
import { prisma } from "../prisma";

// Carregado apos o stub de Module._load para interceptar `next/cache` e `@/auth`.
const billingActionsPromise = import("../../actions/billing");

const TEST_STRIPE_KEY = "unit_test_stripe_key_qa08_only";
const TEST_WEBHOOK_SECRET = "unit_test_webhook_secret_qa08_123456";
const PRICE_PRO_MONTHLY = "price_qa08_pro_monthly";
const PRICE_ULTRA_MONTHLY = "price_qa08_ultra_monthly";

const PROF_USER_ID = "00000000-0000-4000-8000-000000000801";
const CUSTOMER_ID = "cus_qa08_prof_001";
const SUB_ID = "sub_qa08_prof_001";
const SUB_OLD_ID = "sub_qa08_prof_old";
const SUB_NEW_ID = "sub_qa08_prof_new";

interface StoredSubscription {
  userId: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
  plan: string;
  interval: string | null;
  status: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  lastStripeEventId?: string | null;
  lastStripeEventCreated?: number | null;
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

function buildStripeSubscriptionObject(params: {
  subscriptionId?: string;
  customerId?: string;
  userId?: string;
  status: string;
  priceId: string;
  recurringInterval?: "month" | "year";
  currentPeriodEndUnix: number;
  cancelAtPeriodEnd?: boolean;
  tierMetadata?: "PRO" | "ULTRA";
  created?: number;
}): Record<string, unknown> {
  return {
    id: params.subscriptionId ?? SUB_ID,
    object: "subscription",
    customer: params.customerId ?? CUSTOMER_ID,
    status: params.status,
    created: params.created ?? 1000,
    cancel_at_period_end: params.cancelAtPeriodEnd ?? false,
    metadata: {
      userId: params.userId ?? PROF_USER_ID,
      ...(params.tierMetadata ? { tier: params.tierMetadata } : {}),
    },
    items: {
      object: "list",
      data: [
        {
          id: "si_qa08_item_1",
          object: "subscription_item",
          current_period_end: params.currentPeriodEndUnix,
          price: {
            id: params.priceId,
            object: "price",
            recurring: {
              interval: params.recurringInterval ?? "month",
            },
          },
        },
      ],
    },
  };
}

function createSubscriptionEventRequest(params: {
  eventId: string;
  eventType: "customer.subscription.created" | "customer.subscription.updated" | "customer.subscription.deleted";
  created: number;
  subscriptionId?: string;
  customerId?: string;
  userId?: string;
  status: string;
  priceId: string;
  recurringInterval?: "month" | "year";
  currentPeriodEndUnix: number;
  cancelAtPeriodEnd?: boolean;
  tierMetadata?: "PRO" | "ULTRA";
}): Request {
  return createSignedRequest({
    id: params.eventId,
    object: "event",
    created: params.created,
    type: params.eventType,
    data: {
      object: buildStripeSubscriptionObject(params),
    },
  });
}

function createInvoicePaidEventRequest(params: {
  eventId: string;
  created: number;
  subscriptionId: string;
}): Request {
  return createSignedRequest({
    id: params.eventId,
    object: "event",
    created: params.created,
    type: "invoice.paid",
    data: {
      object: {
        id: "in_qa08_001",
        object: "invoice",
        parent: {
          subscription_details: {
            subscription: params.subscriptionId,
          },
        },
      },
    },
  });
}

async function withMockedSubscriptionEnv(
  initial: StoredSubscription[],
  fn: (ctx: {
    subscriptions: StoredSubscription[];
    upsertCalls: number;
    lockCalls: number;
    consoleWarns: unknown[][];
    consoleErrors: unknown[][];
    setStripeSubscriptionRetrieve: (impl: (id: string) => Promise<Record<string, unknown>>) => void;
    setStripeCheckoutRetrieve: (impl: (id: string) => Promise<Record<string, unknown>>) => void;
  }) => Promise<void>,
) {
  const prevEnv = {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRICE_ID_PRO_MONTHLY: process.env.STRIPE_PRICE_ID_PRO_MONTHLY,
    STRIPE_PRICE_ID_ULTRA_MONTHLY: process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY,
  };

  process.env.STRIPE_SECRET_KEY = TEST_STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  process.env.STRIPE_PRICE_ID_PRO_MONTHLY = PRICE_PRO_MONTHLY;
  process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = PRICE_ULTRA_MONTHLY;

  const subscriptions: StoredSubscription[] = initial.map((s) => ({ ...s }));
  const state = { upsertCalls: 0, lockCalls: 0 };
  const consoleWarns: unknown[][] = [];
  const consoleErrors: unknown[][] = [];

  const origTransaction = prisma.$transaction;
  const origFindUnique = prisma.subscription.findUnique;
  const origFindMany = prisma.subscription.findMany;
  const origUpsert = prisma.subscription.upsert;
  const origApptCount = prisma.appointment.count;
  const origUserFindUnique = prisma.user.findUnique;
  const origConsoleWarn = console.warn;
  const origConsoleError = console.error;

  const stripe = getStripe();
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origCheckoutRetrieve = stripe.checkout.sessions.retrieve;

  console.warn = (...args: unknown[]) => {
    consoleWarns.push(args);
  };
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args);
  };

  const findUniqueMock = async ({
    where,
  }: {
    where: { userId?: string; stripeCustomerId?: string; stripeSubscriptionId?: string };
  }) => {
    return (
      subscriptions.find((row) => {
        if (where.userId !== undefined && row.userId !== where.userId) return false;
        if (where.stripeCustomerId !== undefined && row.stripeCustomerId !== where.stripeCustomerId) return false;
        if (where.stripeSubscriptionId !== undefined && row.stripeSubscriptionId !== where.stripeSubscriptionId) {
          return false;
        }
        return true;
      }) ?? null
    );
  };

  const findManyMock = async () => {
    return subscriptions.filter((row) => row.stripeSubscriptionId !== null);
  };

  const upsertMock = async ({
    where,
    create,
    update,
  }: {
    where: { userId: string };
    create: StoredSubscription;
    update: Partial<StoredSubscription>;
  }) => {
    state.upsertCalls += 1;
    const existing = subscriptions.find((row) => row.userId === where.userId);
    if (existing) {
      Object.assign(existing, update);
      return existing;
    }
    const created: StoredSubscription = { ...create };
    subscriptions.push(created);
    return created;
  };

  const txMock = {
    $executeRaw: async () => {
      state.lockCalls += 1;
      return 1;
    },
    subscription: {
      findUnique: findUniqueMock,
      findMany: findManyMock,
      upsert: upsertMock,
    },
  };

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    arg: ((tx: typeof txMock) => Promise<unknown>) | Array<Promise<unknown>>,
  ) => {
    if (Array.isArray(arg)) return Promise.all(arg);
    return arg(txMock);
  };

  (prisma.subscription as unknown as Record<string, unknown>).findUnique = findUniqueMock;
  (prisma.subscription as unknown as Record<string, unknown>).findMany = findManyMock;
  (prisma.subscription as unknown as Record<string, unknown>).upsert = upsertMock;
  (prisma.appointment as unknown as Record<string, unknown>).count = async () => 0;
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    role: "PROFESSIONAL",
    email: "psi-qa08@example.com",
  });

  try {
    await fn({
      subscriptions,
      get upsertCalls() {
        return state.upsertCalls;
      },
      get lockCalls() {
        return state.lockCalls;
      },
      consoleWarns,
      consoleErrors,
      setStripeSubscriptionRetrieve: (impl) => {
        (stripe.subscriptions as unknown as Record<string, unknown>).retrieve = impl;
      },
      setStripeCheckoutRetrieve: (impl) => {
        (stripe.checkout.sessions as unknown as Record<string, unknown>).retrieve = impl;
      },
    });
  } finally {
    (prisma as unknown as { $transaction: unknown }).$transaction = origTransaction;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findMany = origFindMany;
    (prisma.subscription as unknown as Record<string, unknown>).upsert = origUpsert;
    (prisma.appointment as unknown as Record<string, unknown>).count = origApptCount;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (stripe.subscriptions as unknown as Record<string, unknown>).retrieve = origSubRetrieve;
    (stripe.checkout.sessions as unknown as Record<string, unknown>).retrieve = origCheckoutRetrieve;
    console.warn = origConsoleWarn;
    console.error = origConsoleError;
    mockedSession = null;

    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("QA-08: customer.subscription.deleted seguido por updated mais antigo nao pode reativar o plano", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async ({ subscriptions, consoleWarns, consoleErrors }) => {
    const deletedRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_deleted_2000",
        eventType: "customer.subscription.deleted",
        created: 2000,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(deletedRes.status, 200);
    assert.equal(subscriptions[0]?.status, "CANCELED");
    assert.equal(subscriptions[0]?.plan, "FREE");

    const staleUpdatedRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_updated_1900",
        eventType: "customer.subscription.updated",
        created: 1900,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(staleUpdatedRes.status, 200);
    assert.equal(
      subscriptions[0]?.status,
      "CANCELED",
      "evento updated mais antigo (created 1900) nao pode reativar assinatura ja deletada (created 2000)",
    );
    assert.equal(
      subscriptions[0]?.plan,
      "FREE",
      "plano deve permanecer FREE apos evento atrasado de assinatura ja cancelada",
    );
    assert.equal(consoleWarns.length, 1, "deve registrar warn estruturado ao ignorar evento atrasado");
    assert.equal(consoleErrors.length, 0);
    const serializedWarn = JSON.stringify(consoleWarns);
    assert.match(serializedWarn, /stale_event_created/);
    assert.match(serializedWarn, /customer\.subscription\.updated/);
    assert.doesNotMatch(
      serializedWarn,
      /cus_qa08_|sub_qa08_|evt_qa08_|00000000-0000-4000-8000-|unit_test_stripe|unit_test_webhook/,
    );
  });
});

test("QA-08: customer.subscription.updated antigo depois de updated novo nao pode sobrescrever estado", async () => {
  const newerPeriodEndUnix = Math.floor(Date.now() / 1000) + 60 * 24 * 60 * 60;
  const olderPeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async ({ subscriptions }) => {
    const newerRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_updated_3000",
        eventType: "customer.subscription.updated",
        created: 3000,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: newerPeriodEndUnix,
        cancelAtPeriodEnd: true,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(newerRes.status, 200);
    assert.equal(subscriptions[0]?.cancelAtPeriodEnd, true);

    const olderRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_updated_2500",
        eventType: "customer.subscription.updated",
        created: 2500,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: olderPeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(olderRes.status, 200);
    assert.equal(
      subscriptions[0]?.cancelAtPeriodEnd,
      true,
      "updated mais antigo nao pode sobrescrever cancelAtPeriodEnd mais novo",
    );
    assert.equal(
      subscriptions[0]?.currentPeriodEnd?.getTime(),
      newerPeriodEndUnix * 1000,
      "updated mais antigo nao pode regredir currentPeriodEnd",
    );
  });
});

test("QA-08: troca de Pro para Ultra seguida por evento atrasado do Pro nao pode rebaixar o plano", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async ({ subscriptions }) => {
    const ultraRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_upgrade_ultra_4000",
        eventType: "customer.subscription.updated",
        created: 4000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "ULTRA",
      }),
    );
    assert.equal(ultraRes.status, 200);
    assert.equal(subscriptions[0]?.plan, "ULTRA");
    assert.equal(subscriptions[0]?.stripePriceId, PRICE_ULTRA_MONTHLY);

    const staleProRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_stale_pro_3900",
        eventType: "customer.subscription.updated",
        created: 3900,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(staleProRes.status, 200);
    assert.equal(
      subscriptions[0]?.plan,
      "ULTRA",
      "evento atrasado do Pro nao pode rebaixar usuario que ja subiu para Ultra",
    );
    assert.equal(
      subscriptions[0]?.stripePriceId,
      PRICE_ULTRA_MONTHLY,
      "stripePriceId deve permanecer no preco Ultra",
    );
  });
});

test("QA-08: entrega duplicada do mesmo evento e idempotente e nao reescreve a assinatura no banco", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    const buildDupReq = () =>
      createSubscriptionEventRequest({
        eventId: "evt_qa08_duplicate_5000",
        eventType: "customer.subscription.updated",
        created: 5000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "ULTRA",
      });

    const firstRes = await POST(buildDupReq());
    assert.equal(firstRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");

    const secondRes = await POST(buildDupReq());
    assert.equal(secondRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(
      ctx.upsertCalls,
      1,
      "evento duplicado (mesmo event.id) deve ser ignorado sem reescrever a linha no banco",
    );
  });
});

test("QA-08: evento mais novo depois de evento mais velho e aplicado normalmente", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    const firstRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_seq_1000",
        eventType: "customer.subscription.created",
        created: 1000,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(firstRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "PRO");

    const secondRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_seq_2000",
        eventType: "customer.subscription.updated",
        created: 2000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );
    assert.equal(secondRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(ctx.subscriptions[0]?.lastStripeEventId, "evt_qa08_seq_2000");
    assert.equal(ctx.subscriptions[0]?.lastStripeEventCreated, 2000);
  });
});

test("QA-08: primeiro evento em linha existente com lastStripeEventCreated nulo e aplicado e grava metadados", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv(
    [
      {
        userId: PROF_USER_ID,
        stripeCustomerId: CUSTOMER_ID,
        stripeSubscriptionId: SUB_ID,
        stripePriceId: PRICE_PRO_MONTHLY,
        plan: "PRO",
        interval: "monthly",
        status: "ACTIVE",
        currentPeriodEnd: new Date(futurePeriodEndUnix * 1000),
        cancelAtPeriodEnd: false,
        lastStripeEventId: null,
        lastStripeEventCreated: null,
      },
    ],
    async (ctx) => {
      const res = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08_first_after_null",
          eventType: "customer.subscription.updated",
          created: 6000,
          status: "active",
          priceId: PRICE_ULTRA_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "ULTRA",
        }),
      );
      assert.equal(res.status, 200);
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
      assert.equal(ctx.subscriptions[0]?.lastStripeEventId, "evt_qa08_first_after_null");
      assert.equal(ctx.subscriptions[0]?.lastStripeEventCreated, 6000);
    },
  );
});

test("QA-08: mesmo segundo com customer.subscription.deleted seguido de updated nao reativa a assinatura", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async ({ subscriptions }) => {
    const deletedRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_same_sec_deleted",
        eventType: "customer.subscription.deleted",
        created: 7000,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(deletedRes.status, 200);
    assert.equal(subscriptions[0]?.status, "CANCELED");

    const sameSecondUpdatedRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_same_sec_updated",
        eventType: "customer.subscription.updated",
        created: 7000,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(sameSecondUpdatedRes.status, 200);
    assert.equal(
      subscriptions[0]?.status,
      "CANCELED",
      "updated no mesmo segundo (created 7000) nao pode reativar assinatura ja CANCELED",
    );
    assert.equal(subscriptions[0]?.plan, "FREE");
  });
});

test("QA-08: evento de assinatura antiga depois de troca de assinatura nao sobrescreve a nova", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv(
    [
      {
        userId: PROF_USER_ID,
        stripeCustomerId: CUSTOMER_ID,
        stripeSubscriptionId: SUB_NEW_ID,
        stripePriceId: PRICE_ULTRA_MONTHLY,
        plan: "ULTRA",
        interval: "monthly",
        status: "ACTIVE",
        currentPeriodEnd: new Date(futurePeriodEndUnix * 1000),
        cancelAtPeriodEnd: false,
        lastStripeEventId: "evt_qa08_new_sub_8000",
        lastStripeEventCreated: 8000,
      },
    ],
    async ({ subscriptions }) => {
      // Evento da assinatura antiga no mesmo segundo (8000) tentando cancelar a assinatura atual
      const oldSubRes = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08_old_sub_8000",
          eventType: "customer.subscription.deleted",
          created: 8000,
          subscriptionId: SUB_OLD_ID,
          status: "canceled",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "PRO",
        }),
      );
      assert.equal(oldSubRes.status, 200);
      assert.equal(
        subscriptions[0]?.stripeSubscriptionId,
        SUB_NEW_ID,
        "evento de assinatura antiga nao pode substituir stripeSubscriptionId da assinatura nova",
      );
      assert.equal(subscriptions[0]?.plan, "ULTRA");
      assert.equal(subscriptions[0]?.status, "ACTIVE");
    },
  );
});

test("QA-08: invoice.paid seguido de customer.subscription.updated atrasado nao rebaixa o plano", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );

    const invoiceRes = await POST(
      createInvoicePaidEventRequest({
        eventId: "evt_qa08_invoice_paid_9000",
        created: 9000,
        subscriptionId: SUB_ID,
      }),
    );
    assert.equal(invoiceRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");

    const staleUpdatedRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_stale_after_invoice_8900",
        eventType: "customer.subscription.updated",
        created: 8900,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(staleUpdatedRes.status, 200);
    assert.equal(
      ctx.subscriptions[0]?.plan,
      "ULTRA",
      "updated atrasado (8900) apos invoice.paid (9000) nao pode rebaixar ULTRA para PRO",
    );
  });
});

test("QA-08: syncCheckoutSessionAction com sessionId de assinatura antiga nao sobrescreve a assinatura atual", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv(
    [
      {
        userId: PROF_USER_ID,
        stripeCustomerId: CUSTOMER_ID,
        stripeSubscriptionId: SUB_NEW_ID,
        stripePriceId: PRICE_ULTRA_MONTHLY,
        plan: "ULTRA",
        interval: "monthly",
        status: "ACTIVE",
        currentPeriodEnd: new Date(futurePeriodEndUnix * 1000),
        cancelAtPeriodEnd: false,
        lastStripeEventId: "evt_qa08_current_ultra_5000",
        lastStripeEventCreated: 5000,
      },
    ],
    async (ctx) => {
      mockedSession = { user: { id: PROF_USER_ID, email: "psi-qa08@example.com" } };

      ctx.setStripeCheckoutRetrieve(async () => ({
        id: "cs_qa08_old_session",
        object: "checkout.session",
        created: 1000,
        customer: CUSTOMER_ID,
        client_reference_id: PROF_USER_ID,
        metadata: { userId: PROF_USER_ID },
        subscription: buildStripeSubscriptionObject({
          subscriptionId: SUB_OLD_ID,
          status: "canceled",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "PRO",
          created: 1000,
        }),
      }));

      const { syncCheckoutSessionAction } = await billingActionsPromise;
      const result = await syncCheckoutSessionAction("cs_qa08_old_session");
      assert.equal(result.success, true);
      assert.equal(
        ctx.subscriptions[0]?.stripeSubscriptionId,
        SUB_NEW_ID,
        "syncCheckoutSessionAction com sessionId antigo nao pode sobrescrever assinatura mais nova",
      );
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
      assert.equal(ctx.subscriptions[0]?.status, "ACTIVE");
      assert.equal(
        ctx.subscriptions[0]?.lastStripeEventId,
        "evt_qa08_current_ultra_5000",
        "syncCheckoutSessionAction nao deve apagar lastStripeEventId",
      );
    },
  );
});

test("QA-08: cron reconcileStripeSubscriptions nao sobrescreve uma linha com evento mais novo", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv(
    [
      {
        userId: PROF_USER_ID,
        stripeCustomerId: CUSTOMER_ID,
        stripeSubscriptionId: SUB_ID,
        stripePriceId: PRICE_ULTRA_MONTHLY,
        plan: "ULTRA",
        interval: "monthly",
        status: "ACTIVE",
        currentPeriodEnd: new Date(futurePeriodEndUnix * 1000),
        cancelAtPeriodEnd: false,
        lastStripeEventId: "evt_qa08_newer_webhook_5000",
        lastStripeEventCreated: 5000,
      },
    ],
    async (ctx) => {
      ctx.setStripeSubscriptionRetrieve(async () =>
        buildStripeSubscriptionObject({
          subscriptionId: SUB_ID,
          status: "active",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "PRO",
        }),
      );

      // 1. Cron com referencia de tempo (4000s) anterior ao ultimo webhook gravado (5000s): nao sobrescreve
      const staleSummary = await reconcileStripeSubscriptions({
        now: new Date(4000 * 1000),
      });

      assert.equal(staleSummary.checked, 1);
      assert.equal(staleSummary.repaired, 0);
      assert.equal(
        ctx.subscriptions[0]?.plan,
        "ULTRA",
        "cron com referencia mais antiga (4000) nao pode sobrescrever linha mais nova (5000)",
      );
      assert.equal(
        ctx.subscriptions[0]?.lastStripeEventId,
        "evt_qa08_newer_webhook_5000",
        "cron nao deve sobrescrever lastStripeEventId",
      );
      assert.equal(
        ctx.subscriptions[0]?.lastStripeEventCreated,
        5000,
        "cron nao deve alterar lastStripeEventCreated quando bloqueado",
      );

      // 2. Cron com referencia mais nova (6000s): repara o estado, mas NAO adianta lastStripeEventCreated nem altera lastStripeEventId
      const repairSummary = await reconcileStripeSubscriptions({
        now: new Date(6000 * 1000),
      });

      assert.equal(repairSummary.checked, 1);
      assert.equal(repairSummary.repaired, 1);
      assert.equal(ctx.subscriptions[0]?.plan, "PRO");
      assert.equal(
        ctx.subscriptions[0]?.lastStripeEventId,
        "evt_qa08_newer_webhook_5000",
        "cron nao deve sobrescrever lastStripeEventId mesmo ao reparar",
      );
      assert.equal(
        ctx.subscriptions[0]?.lastStripeEventCreated,
        5000,
        "cron nao deve adiantar lastStripeEventCreated com a hora do servidor",
      );
    },
  );
});
