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

import { POST } from "../src/app/api/stripe/webhook/route";
import { reconcileStripeSubscriptions } from "@/modules/billing/application/stripe-reconcile.application";
import { getStripe } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";

// Carregado apos o stub de Module._load para interceptar `next/cache` e `@/auth`.
const billingActionsPromise = import("../src/actions/billing");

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
}

interface StoredProcessedEvent {
  eventId: string;
  eventType: string;
  processedAt: Date;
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
    processedEvents: StoredProcessedEvent[];
    operations: string[];
    upsertCalls: number;
    lockCalls: number;
    retrieveCalls: number;
    listCalls: number;
    lastRetrieveOptions: unknown;
    lastTxOptions: unknown;
    consoleWarns: unknown[][];
    consoleErrors: unknown[][];
    setFailNextUpsert: (err: Error | null) => void;
    setStripeSubscriptionRetrieve: (impl: (id: string, opts?: unknown) => Promise<Record<string, unknown>>) => void;
    setStripeSubscriptionList: (impl: (params: Record<string, unknown>, opts?: unknown) => Promise<{ data: Record<string, unknown>[] }>) => void;
    setStripeCheckoutRetrieve: (impl: (id: string) => Promise<Record<string, unknown>>) => void;
  }) => Promise<void>,
  initialProcessedEvents: StoredProcessedEvent[] = [],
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
  const processedEvents: StoredProcessedEvent[] = initialProcessedEvents.map((e) => ({ ...e }));
  const state = {
    upsertCalls: 0,
    lockCalls: 0,
    retrieveCalls: 0,
    listCalls: 0,
    lastRetrieveOptions: undefined as unknown,
    lastTxOptions: undefined as unknown,
    failNextUpsert: null as Error | null,
  };
  let txChain: Promise<void> = Promise.resolve();
  const operations: string[] = [];
  const consoleWarns: unknown[][] = [];
  const consoleErrors: unknown[][] = [];

  const origTransaction = prisma.$transaction;
  const origFindUnique = prisma.subscription.findUnique;
  const origFindMany = prisma.subscription.findMany;
  const origUpsert = prisma.subscription.upsert;
  const origApptCount = prisma.appointment.count;
  const origUserFindUnique = prisma.user.findUnique;
  const origProcessedDelegate = (prisma as unknown as Record<string, unknown>).processedStripeEvent;
  const origConsoleWarn = console.warn;
  const origConsoleError = console.error;

  const stripe = getStripe();
  const origSubRetrieve = stripe.subscriptions.retrieve;
  const origSubList = stripe.subscriptions.list;
  const origCheckoutRetrieve = stripe.checkout.sessions.retrieve;

  let customRetrieveImpl: ((id: string, opts?: unknown) => Promise<Record<string, unknown>>) | null = null;
  let customListImpl: ((params: Record<string, unknown>, opts?: unknown) => Promise<{ data: Record<string, unknown>[] }>) | null = null;

  (stripe.subscriptions as unknown as Record<string, unknown>).retrieve = async (
    id: string,
    paramsOrOpts?: unknown,
    maybeOpts?: unknown,
  ) => {
    const opts = maybeOpts !== undefined ? maybeOpts : paramsOrOpts;
    operations.push("retrieve");
    state.retrieveCalls += 1;
    state.lastRetrieveOptions = opts;
    if (!customRetrieveImpl) {
      throw new Error(`Unexpected stripe.subscriptions.retrieve(${id}) without mock`);
    }
    return customRetrieveImpl(id, opts);
  };

  (stripe.subscriptions as unknown as Record<string, unknown>).list = async (
    params: Record<string, unknown>,
    opts?: unknown,
  ) => {
    state.listCalls += 1;
    if (customListImpl) {
      return customListImpl(params, opts);
    }
    return { data: [] };
  };

  console.warn = (...args: unknown[]) => {
    consoleWarns.push(args);
  };
  console.error = (...args: unknown[]) => {
    consoleErrors.push(args);
  };

  const makeDelegates = (subsStore: StoredSubscription[], eventsStore: StoredProcessedEvent[]) => {
    const findUniqueMock = async ({
      where,
    }: {
      where: { userId?: string; stripeCustomerId?: string; stripeSubscriptionId?: string };
    }) => {
      return (
        subsStore.find((row) => {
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
      return subsStore.filter((row) => row.stripeSubscriptionId !== null);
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
      if (state.failNextUpsert) {
        const err = state.failNextUpsert;
        state.failNextUpsert = null;
        throw err;
      }
      operations.push("upsert");
      state.upsertCalls += 1;
      const existing = subsStore.find((row) => row.userId === where.userId);
      if (existing) {
        Object.assign(existing, update);
        return existing;
      }
      const created: StoredSubscription = { ...create };
      subsStore.push(created);
      return created;
    };

    const processedDelegate = {
      findUnique: async ({ where }: { where: { eventId: string } }) => {
        return eventsStore.find((e) => e.eventId === where.eventId) ?? null;
      },
      create: async ({ data }: { data: { eventId: string; eventType: string; processedAt?: Date } }) => {
        if (eventsStore.some((e) => e.eventId === data.eventId)) {
          const dupErr = Object.assign(new Error("Unique constraint failed on eventId"), { code: "P2002" });
          throw dupErr;
        }
        const created: StoredProcessedEvent = {
          eventId: data.eventId,
          eventType: data.eventType,
          processedAt: data.processedAt ?? new Date(),
        };
        eventsStore.push(created);
        return created;
      },
      findMany: async ({
        where,
        orderBy,
        take,
      }: {
        where?: { processedAt?: { lt?: Date } };
        orderBy?: { processedAt?: "asc" | "desc" };
        take?: number;
      }) => {
        let rows = eventsStore.filter((e) => {
          if (where?.processedAt?.lt && !(e.processedAt.getTime() < where.processedAt.lt.getTime())) {
            return false;
          }
          return true;
        });
        if (orderBy?.processedAt === "asc") {
          rows = [...rows].sort((a, b) => a.processedAt.getTime() - b.processedAt.getTime());
        } else if (orderBy?.processedAt === "desc") {
          rows = [...rows].sort((a, b) => b.processedAt.getTime() - a.processedAt.getTime());
        }
        if (typeof take === "number") {
          rows = rows.slice(0, take);
        }
        return rows.map((r) => ({ ...r }));
      },
      deleteMany: async ({ where }: { where?: { eventId?: { in?: string[] } } }) => {
        const ids = where?.eventId?.in;
        if (!ids) return { count: 0 };
        const idSet = new Set(ids);
        let count = 0;
        for (let i = eventsStore.length - 1; i >= 0; i -= 1) {
          if (idSet.has(eventsStore[i].eventId)) {
            eventsStore.splice(i, 1);
            count += 1;
          }
        }
        return { count };
      },
    };

    return {
      subscription: {
        findUnique: findUniqueMock,
        findMany: findManyMock,
        upsert: upsertMock,
      },
      processedStripeEvent: processedDelegate,
    };
  };

  const rootDelegates = makeDelegates(subscriptions, processedEvents);

  (prisma as unknown as { $transaction: unknown }).$transaction = async (
    arg: ((tx: unknown) => Promise<unknown>) | Array<Promise<unknown>>,
    options?: unknown,
  ) => {
    state.lastTxOptions = options;
    if (Array.isArray(arg)) return Promise.all(arg);
    // Serializa transacoes concorrentes para simular pg_advisory_xact_lock + atomicidade Postgres.
    const prev = txChain;
    let release!: () => void;
    txChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      const stagedSubs = subscriptions.map((s) => ({ ...s }));
      const stagedEvents = processedEvents.map((e) => ({ ...e }));
      const stagedDelegates = makeDelegates(stagedSubs, stagedEvents);
      const txMock = {
        $executeRaw: async () => {
          operations.push("lock");
          state.lockCalls += 1;
          return 1;
        },
        subscription: stagedDelegates.subscription,
        processedStripeEvent: stagedDelegates.processedStripeEvent,
      };
      const result = await arg(txMock);
      subscriptions.splice(0, subscriptions.length, ...stagedSubs);
      processedEvents.splice(0, processedEvents.length, ...stagedEvents);
      return result;
    } finally {
      release();
    }
  };

  (prisma.subscription as unknown as Record<string, unknown>).findUnique = rootDelegates.subscription.findUnique;
  (prisma.subscription as unknown as Record<string, unknown>).findMany = rootDelegates.subscription.findMany;
  (prisma.subscription as unknown as Record<string, unknown>).upsert = rootDelegates.subscription.upsert;
  (prisma as unknown as Record<string, unknown>).processedStripeEvent = rootDelegates.processedStripeEvent;
  (prisma.appointment as unknown as Record<string, unknown>).count = async () => 0;
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    role: "PROFESSIONAL",
    email: "psi-qa08@example.com",
  });

  try {
    await fn({
      subscriptions,
      processedEvents,
      operations,
      get upsertCalls() {
        return state.upsertCalls;
      },
      get lockCalls() {
        return state.lockCalls;
      },
      get retrieveCalls() {
        return state.retrieveCalls;
      },
      get listCalls() {
        return state.listCalls;
      },
      get lastRetrieveOptions() {
        return state.lastRetrieveOptions;
      },
      get lastTxOptions() {
        return state.lastTxOptions;
      },
      consoleWarns,
      consoleErrors,
      setFailNextUpsert: (err) => {
        state.failNextUpsert = err;
      },
      setStripeSubscriptionRetrieve: (impl) => {
        customRetrieveImpl = impl;
      },
      setStripeSubscriptionList: (impl) => {
        customListImpl = impl;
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
    if (origProcessedDelegate === undefined) {
      delete (prisma as unknown as Record<string, unknown>).processedStripeEvent;
    } else {
      (prisma as unknown as Record<string, unknown>).processedStripeEvent = origProcessedDelegate;
    }
    (prisma.appointment as unknown as Record<string, unknown>).count = origApptCount;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (stripe.subscriptions as unknown as Record<string, unknown>).retrieve = origSubRetrieve;
    (stripe.subscriptions as unknown as Record<string, unknown>).list = origSubList;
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

test("QA-08: customer.subscription.deleted seguido por updated nao pode reativar o plano e emite warn saneado", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    // 1. Deleted: Stripe devolve assinatura cancelada
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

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
    assert.equal(ctx.subscriptions[0]?.status, "CANCELED");
    assert.equal(ctx.subscriptions[0]?.plan, "FREE");

    // 2. Mesmo que um updated posterior ainda devolva active para a mesma assinatura ja CANCELED,
    // a regra de cancelado terminal impede reativacao.
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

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
      ctx.subscriptions[0]?.status,
      "CANCELED",
      "updated posterior nao pode reativar assinatura ja CANCELED",
    );
    assert.equal(ctx.subscriptions[0]?.plan, "FREE");
    assert.equal(ctx.consoleWarns.length, 1);
    assert.equal(ctx.consoleErrors.length, 0);
    const serializedWarn = JSON.stringify(ctx.consoleWarns);
    assert.match(serializedWarn, /already_canceled/);
    assert.match(serializedWarn, /customer\.subscription\.updated/);
    assert.doesNotMatch(
      serializedWarn,
      /cus_qa08_|sub_qa08_|evt_qa08_|00000000-0000-4000-8000-|unit_test_stripe|unit_test_webhook/,
    );
  });
});

test("QA-08: customer.subscription.updated com payload velho grava o estado atual lido na Stripe", async () => {
  const newerPeriodEndUnix = Math.floor(Date.now() / 1000) + 60 * 24 * 60 * 60;
  const olderPeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: newerPeriodEndUnix,
        cancelAtPeriodEnd: true,
        tierMetadata: "PRO",
      }),
    );

    const olderPayloadRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_updated_old_payload",
        eventType: "customer.subscription.updated",
        created: 2500,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: olderPeriodEndUnix,
        cancelAtPeriodEnd: false,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(olderPayloadRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.cancelAtPeriodEnd, true);
    assert.equal(ctx.subscriptions[0]?.currentPeriodEnd?.getTime(), newerPeriodEndUnix * 1000);
  });
});

test("QA-08: troca de Pro para Ultra seguida por evento atrasado do Pro mantem Ultra via leitura na Stripe", async () => {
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

    const ultraRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_upgrade_ultra_4000",
        eventType: "customer.subscription.updated",
        created: 4000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );
    assert.equal(ultraRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");

    const staleProRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_stale_pro_3900",
        eventType: "customer.subscription.updated",
        created: 3900,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(staleProRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(ctx.subscriptions[0]?.stripePriceId, PRICE_ULTRA_MONTHLY);
  });
});

test("QA-08: entrega duplicada do mesmo evento e idempotente e nao reescreve a assinatura no banco", async () => {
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

    const buildDupReq = () =>
      createSubscriptionEventRequest({
        eventId: "evt_qa08_duplicate_5000",
        eventType: "customer.subscription.updated",
        created: 5000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      });

    const firstRes = await POST(buildDupReq());
    assert.equal(firstRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");

    const secondRes = await POST(buildDupReq());
    assert.equal(secondRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(ctx.upsertCalls, 1, "evento duplicado (mesmo event.id) nao pode reescrever a linha no banco");
  });
});

test("QA-08: sequencia normal de upgrade (Pro -> Ultra) e aplicada normalmente", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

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

    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );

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
    assert.equal(ctx.processedEvents.some((e) => e.eventId === "evt_qa08_seq_2000"), true);
  });
});

test("QA-08: aviso atrasado de assinatura antiga cancelada nao sobrescreve assinatura ativa diferente", async () => {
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
      },
    ],
    async (ctx) => {
      ctx.setStripeSubscriptionRetrieve(async () =>
        buildStripeSubscriptionObject({
          subscriptionId: SUB_OLD_ID,
          status: "canceled",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "PRO",
        }),
      );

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
      assert.equal(ctx.subscriptions[0]?.stripeSubscriptionId, SUB_NEW_ID);
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
      assert.equal(ctx.subscriptions[0]?.status, "ACTIVE");
    },
  );
});

test("QA-08: invoice.paid seguido de customer.subscription.updated atrasado mantem Ultra", async () => {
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
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
  });
});

test("QA-08: syncCheckoutSessionAction com sessionId de assinatura antiga cancelada nao sobrescreve a ativa atual", async () => {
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
      },
    ],
    async (ctx) => {
      mockedSession = { user: { id: PROF_USER_ID, email: "psi-qa08@example.com" } };

      const oldCanceledSub = buildStripeSubscriptionObject({
        subscriptionId: SUB_OLD_ID,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
        created: 1000,
      });

      ctx.setStripeSubscriptionRetrieve(async () => oldCanceledSub);
      ctx.setStripeCheckoutRetrieve(async () => ({
        id: "cs_qa08_old_session",
        object: "checkout.session",
        created: 1000,
        customer: CUSTOMER_ID,
        client_reference_id: PROF_USER_ID,
        metadata: { userId: PROF_USER_ID },
        subscription: oldCanceledSub,
      }));

      const { syncCheckoutSessionAction } = await billingActionsPromise;
      const result = await syncCheckoutSessionAction("cs_qa08_old_session");
      assert.equal(result.success, true);
      assert.equal(ctx.subscriptions[0]?.stripeSubscriptionId, SUB_NEW_ID);
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
      assert.equal(ctx.subscriptions[0]?.status, "ACTIVE");
      assert.equal(ctx.processedEvents.length, 0, "syncCheckoutSessionAction nao grava em processed_stripe_events");
    },
  );
});

test("QA-08: cron reconcileStripeSubscriptions repara a mesma assinatura sem gravar em processed_stripe_events", async () => {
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
      },
    ],
    async (ctx) => {
      ctx.setStripeSubscriptionRetrieve(async () =>
        buildStripeSubscriptionObject({
          subscriptionId: SUB_ID,
          status: "active",
          priceId: PRICE_ULTRA_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "ULTRA",
        }),
      );

      const summary = await reconcileStripeSubscriptions({
        now: new Date(6000 * 1000),
      });

      assert.equal(summary.checked, 1);
      assert.equal(summary.repaired, 1);
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
      assert.equal(ctx.processedEvents.length, 0, "cron nao grava em processed_stripe_events");
    },
  );
});

test("QA-08 (ProcessedStripeEvent): aviso com eventId ja registrado e ignorado mesmo quando nao e o ultimo", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

    const res1 = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_hist_1",
        eventType: "customer.subscription.created",
        created: 1000,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(res1.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "PRO");

    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );

    const res2 = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_hist_2",
        eventType: "customer.subscription.updated",
        created: 2000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );
    assert.equal(res2.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");

    // Reentrega do 1o eventId (nao e o ultimo) deve ser barrada pela tabela processed_stripe_events
    const replayRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_hist_1",
        eventType: "customer.subscription.updated",
        created: 2500,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(replayRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(ctx.upsertCalls, 2, "reentrega de eventId ja registrado nao pode reescrever a assinatura");
  });
});

test("QA-08 (ProcessedStripeEvent): aviso novo registra o eventId e eventType na tabela", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

    const res = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_register_1",
        eventType: "customer.subscription.created",
        created: 3000,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(res.status, 200);
    const saved = ctx.processedEvents.find((e) => e.eventId === "evt_qa08_register_1");
    assert.ok(saved, "aviso novo deve ser gravado em processed_stripe_events");
    assert.equal(saved.eventType, "customer.subscription.created");
  });
});

test("QA-08 (ProcessedStripeEvent): falha na transacao nao registra o eventId e permite reenvio posterior", async () => {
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
    ctx.setFailNextUpsert(new Error("Simulated transient DB failure"));

    const buildReq = () =>
      createSubscriptionEventRequest({
        eventId: "evt_qa08_tx_rollback_1",
        eventType: "customer.subscription.updated",
        created: 4000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      });

    const failedRes = await POST(buildReq());
    assert.equal(failedRes.status, 500, "falha na transacao deve responder 500 para a Stripe reenviar");
    assert.equal(ctx.processedEvents.some((e) => e.eventId === "evt_qa08_tx_rollback_1"), false);
    assert.equal(ctx.subscriptions.length, 0);

    const retryRes = await POST(buildReq());
    assert.equal(retryRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(ctx.processedEvents.some((e) => e.eventId === "evt_qa08_tx_rollback_1"), true);
  });
});

test("QA-08 (ProcessedStripeEvent): limpeza apos sucesso apaga apenas registros com mais de 31 dias e no maximo 100 por chamada", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
  const nowMs = Date.now();
  const thirtyTwoDaysAgo = new Date(nowMs - 32 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(nowMs - 30 * 24 * 60 * 60 * 1000);

  const seedEvents: StoredProcessedEvent[] = [];
  for (let i = 0; i < 120; i += 1) {
    seedEvents.push({
      eventId: `evt_qa08_old_${i}`,
      eventType: "customer.subscription.updated",
      processedAt: new Date(thirtyTwoDaysAgo.getTime() - i * 1000),
    });
  }
  for (let i = 0; i < 5; i += 1) {
    seedEvents.push({
      eventId: `evt_qa08_recent_${i}`,
      eventType: "customer.subscription.updated",
      processedAt: thirtyDaysAgo,
    });
  }

  await withMockedSubscriptionEnv(
    [],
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

      const res = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08_trigger_cleanup_1",
          eventType: "customer.subscription.updated",
          created: 5000,
          status: "active",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "PRO",
        }),
      );
      assert.equal(res.status, 200);

      const remainingOld = ctx.processedEvents.filter((e) => e.eventId.startsWith("evt_qa08_old_"));
      const remainingRecent = ctx.processedEvents.filter((e) => e.eventId.startsWith("evt_qa08_recent_"));
      const newlySaved = ctx.processedEvents.find((e) => e.eventId === "evt_qa08_trigger_cleanup_1");

      assert.equal(remainingOld.length, 20, "deve apagar no maximo 100 registros antigos (>31 dias) de 120");
      assert.equal(remainingRecent.length, 5, "nao pode apagar registros com 30 dias (<=31 dias)");
      assert.ok(newlySaved, "registro recem-processado deve permanecer salvo");
    },
    seedEvents,
  );
});

test("QA-08 (ProcessedStripeEvent): deleted e updated no mesmo segundo nas duas ordens nunca reativam a assinatura", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  // Ordem A: deleted primeiro, updated depois (mesmo segundo 7500)
  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

    const res1 = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_order_a_deleted",
        eventType: "customer.subscription.deleted",
        created: 7500,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(res1.status, 200);

    const res2 = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_order_a_updated",
        eventType: "customer.subscription.updated",
        created: 7500,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(res2.status, 200);
    assert.equal(ctx.subscriptions[0]?.status, "CANCELED");
    assert.equal(ctx.subscriptions[0]?.plan, "FREE");
  });

  // Ordem B: updated primeiro, deleted depois (mesmo segundo 7600)
  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

    const res1 = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_order_b_updated",
        eventType: "customer.subscription.updated",
        created: 7600,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(res1.status, 200);
    assert.equal(ctx.subscriptions[0]?.status, "ACTIVE");

    ctx.setStripeSubscriptionRetrieve(async () =>
      buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );

    const res2 = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08_order_b_deleted",
        eventType: "customer.subscription.deleted",
        created: 7600,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(res2.status, 200);
    assert.equal(ctx.subscriptions[0]?.status, "CANCELED");
    assert.equal(ctx.subscriptions[0]?.plan, "FREE");
  });
});

test("QA-08b (Opcao C): dois updated diferentes no mesmo segundo, em qualquer ordem, terminam no estado lido na Stripe", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  for (const order of ["pro_then_ultra", "ultra_then_pro"] as const) {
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

      const reqPro = createSubscriptionEventRequest({
        eventId: `evt_qa08b_${order}_pro`,
        eventType: "customer.subscription.updated",
        created: 5000,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      });
      const reqUltra = createSubscriptionEventRequest({
        eventId: `evt_qa08b_${order}_ultra`,
        eventType: "customer.subscription.updated",
        created: 5000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      });

      const [first, second] = order === "pro_then_ultra" ? [reqPro, reqUltra] : [reqUltra, reqPro];
      assert.equal((await POST(first)).status, 200);
      assert.equal((await POST(second)).status, 200);
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    });
  }
});

test("QA-08b (Opcao C): assinatura nova ativa criada no mesmo segundo do cancelamento da antiga e aplicada", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async (id) =>
      id === SUB_OLD_ID
        ? buildStripeSubscriptionObject({
            subscriptionId: SUB_OLD_ID,
            status: "canceled",
            priceId: PRICE_PRO_MONTHLY,
            currentPeriodEndUnix: futurePeriodEndUnix,
            tierMetadata: "PRO",
          })
        : buildStripeSubscriptionObject({
            subscriptionId: SUB_NEW_ID,
            status: "active",
            priceId: PRICE_ULTRA_MONTHLY,
            currentPeriodEndUnix: futurePeriodEndUnix,
            tierMetadata: "ULTRA",
          }),
    );

    const deletedOldRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08b_same_sec_old_del",
        eventType: "customer.subscription.deleted",
        created: 7000,
        subscriptionId: SUB_OLD_ID,
        status: "canceled",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
      }),
    );
    assert.equal(deletedOldRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.status, "CANCELED");

    const createdNewRes = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08b_same_sec_new_created",
        eventType: "customer.subscription.created",
        created: 7000,
        subscriptionId: SUB_NEW_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );
    assert.equal(createdNewRes.status, 200);
    assert.equal(ctx.subscriptions[0]?.stripeSubscriptionId, SUB_NEW_ID);
    assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    assert.equal(ctx.subscriptions[0]?.status, "ACTIVE");
  });
});

test("QA-08b (Opcao C): falha na leitura da Stripe em customer.subscription.updated responde 500 e nao grava nada", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () => {
      throw new Error("Stripe API timeout");
    });

    const res = await POST(
      createSubscriptionEventRequest({
        eventId: "evt_qa08b_retrieve_fail_1",
        eventType: "customer.subscription.updated",
        created: 8000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      }),
    );

    assert.equal(res.status, 500);
    assert.equal(ctx.subscriptions.length, 0);
    assert.equal(ctx.processedEvents.some((e) => e.eventId === "evt_qa08b_retrieve_fail_1"), false);
  });
});

test("QA-08b (Opcao C): resource_missing no deleted cancela com fallback seguro e no updated ignora com warn saneado", async () => {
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
      },
    ],
    async (ctx) => {
      ctx.setStripeSubscriptionRetrieve(async () => {
        throw Object.assign(new Error("No such subscription"), { code: "resource_missing" });
      });

      const updatedMissingRes = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08b_updated_missing",
          eventType: "customer.subscription.updated",
          created: 8500,
          status: "active",
          priceId: PRICE_ULTRA_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "ULTRA",
        }),
      );
      assert.equal(updatedMissingRes.status, 200);
      assert.equal(ctx.subscriptions[0]?.plan, "PRO", "updated com resource_missing nao altera assinatura");
      assert.equal(ctx.consoleWarns.length, 1);

      const deletedMissingRes = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08b_deleted_missing",
          eventType: "customer.subscription.deleted",
          created: 8600,
          status: "canceled",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "PRO",
        }),
      );
      assert.equal(deletedMissingRes.status, 200);
      assert.equal(ctx.subscriptions[0]?.status, "CANCELED", "deleted com resource_missing aplica cancelamento");
      assert.equal(ctx.subscriptions[0]?.plan, "FREE");
    },
  );
});

test("QA-08b (Item D-a): assinatura A ativa e B ativa diferente criada depois passa para B pelo campo created", async () => {
  const periodEndA = Math.floor(Date.now() / 1000) + 60 * 24 * 60 * 60; // A tem periodo maior, mas foi criada antes
  const periodEndB = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60; // B foi criada depois (created maior)

  await withMockedSubscriptionEnv(
    [
      {
        userId: PROF_USER_ID,
        stripeCustomerId: CUSTOMER_ID,
        stripeSubscriptionId: SUB_OLD_ID,
        stripePriceId: PRICE_PRO_MONTHLY,
        plan: "PRO",
        interval: "monthly",
        status: "ACTIVE",
        currentPeriodEnd: new Date(periodEndA * 1000),
        cancelAtPeriodEnd: false,
      },
    ],
    async (ctx) => {
      const subA = buildStripeSubscriptionObject({
        subscriptionId: SUB_OLD_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: periodEndA,
        tierMetadata: "PRO",
        created: 1000,
      });
      const subB = buildStripeSubscriptionObject({
        subscriptionId: SUB_NEW_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: periodEndB,
        tierMetadata: "ULTRA",
        created: 2000,
      });

      ctx.setStripeSubscriptionRetrieve(async () => subB);
      ctx.setStripeSubscriptionList(async () => ({ data: [subB, subA] }));

      const res = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08b_da_sub_b",
          eventType: "customer.subscription.created",
          created: 2000,
          subscriptionId: SUB_NEW_ID,
          status: "active",
          priceId: PRICE_ULTRA_MONTHLY,
          currentPeriodEndUnix: periodEndB,
          tierMetadata: "ULTRA",
        }),
      );

      assert.equal(res.status, 200);
      assert.equal(
        ctx.subscriptions[0]?.stripeSubscriptionId,
        SUB_NEW_ID,
        "entre duas assinaturas ativas diferentes, deve passar para B (created 2000 > 1000) mesmo com currentPeriodEnd menor",
      );
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    },
  );
});

test("QA-08b (Item D-b): aviso atrasado da assinatura A (mais antiga) chegando depois de B ativa nao sobrescreve B", async () => {
  const periodEndA = Math.floor(Date.now() / 1000) + 60 * 24 * 60 * 60;
  const periodEndB = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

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
        currentPeriodEnd: new Date(periodEndB * 1000),
        cancelAtPeriodEnd: false,
      },
    ],
    async (ctx) => {
      const subA = buildStripeSubscriptionObject({
        subscriptionId: SUB_OLD_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: periodEndA,
        tierMetadata: "PRO",
        created: 1000,
      });
      const subB = buildStripeSubscriptionObject({
        subscriptionId: SUB_NEW_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: periodEndB,
        tierMetadata: "ULTRA",
        created: 2000,
      });

      ctx.setStripeSubscriptionRetrieve(async () => subA);
      ctx.setStripeSubscriptionList(async () => ({ data: [subB, subA] }));

      const res = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08b_db_stale_a",
          eventType: "customer.subscription.updated",
          created: 1500,
          subscriptionId: SUB_OLD_ID,
          status: "active",
          priceId: PRICE_PRO_MONTHLY,
          currentPeriodEndUnix: periodEndA,
          tierMetadata: "PRO",
        }),
      );

      assert.equal(res.status, 200);
      assert.equal(
        ctx.subscriptions[0]?.stripeSubscriptionId,
        SUB_NEW_ID,
        "aviso atrasado da assinatura A (created 1000) nao pode sobrescrever B ativa (created 2000)",
      );
      assert.equal(ctx.subscriptions[0]?.plan, "ULTRA");
    },
  );
});

test("QA-08b (Item D-c): B (mais nova) e cancelada enquanto A continua ativa na Stripe e o usuario fica com A", async () => {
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
      },
    ],
    async (ctx) => {
      const subAActive = buildStripeSubscriptionObject({
        subscriptionId: SUB_OLD_ID,
        status: "active",
        priceId: PRICE_PRO_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "PRO",
        created: 1000,
      });
      const subBCanceled = buildStripeSubscriptionObject({
        subscriptionId: SUB_NEW_ID,
        status: "canceled",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
        created: 2000,
      });

      ctx.setStripeSubscriptionRetrieve(async () => subBCanceled);
      ctx.setStripeSubscriptionList(async () => ({ data: [subAActive] }));

      const res = await POST(
        createSubscriptionEventRequest({
          eventId: "evt_qa08b_dc_b_canceled",
          eventType: "customer.subscription.deleted",
          created: 3000,
          subscriptionId: SUB_NEW_ID,
          status: "canceled",
          priceId: PRICE_ULTRA_MONTHLY,
          currentPeriodEndUnix: futurePeriodEndUnix,
          tierMetadata: "ULTRA",
        }),
      );

      assert.equal(res.status, 200);
      assert.equal(
        ctx.subscriptions[0]?.stripeSubscriptionId,
        SUB_OLD_ID,
        "quando B e cancelada enquanto A segue ativa na Stripe, o banco deve assumir A",
      );
      assert.equal(ctx.subscriptions[0]?.plan, "PRO");
      assert.equal(ctx.subscriptions[0]?.status, "ACTIVE");
    },
  );
});

test("QA-08b (Item D-e): duas entregas simultaneas com mesmo eventId sao serializadas e so a primeira chama a Stripe", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    ctx.setStripeSubscriptionRetrieve(async () => {
      // Pequeno atraso para garantir sobreposicao real das duas requisicoes se o retrieve estivesse fora da trava
      await new Promise((resolve) => setTimeout(resolve, 25));
      return buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
        created: 4000,
      });
    });

    const buildReq = () =>
      createSubscriptionEventRequest({
        eventId: "evt_qa08b_de_parallel_same_id",
        eventType: "customer.subscription.updated",
        created: 4000,
        status: "active",
        priceId: PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: "ULTRA",
      });

    const [res1, res2] = await Promise.all([POST(buildReq()), POST(buildReq())]);
    assert.equal(res1.status, 200);
    assert.equal(res2.status, 200);
    assert.equal(
      ctx.retrieveCalls,
      1,
      "com leitura dentro do lock e checagem de eventId antes da Stripe, apenas a primeira entrega chama a Stripe",
    );
    assert.equal(ctx.upsertCalls, 1);
    assert.deepEqual(ctx.lastRetrieveOptions, { timeout: 4000, maxRetries: 0 });
    assert.deepEqual(ctx.lastTxOptions, { maxWait: 5000, timeout: 10000 });
  });
});

test("QA-08b (rare fallback): primeiro invoice sem usuario vinculado rele a Stripe DEPOIS da trava antes de gravar", async () => {
  const futurePeriodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;

  await withMockedSubscriptionEnv([], async (ctx) => {
    let retrieveAttempt = 0;

    ctx.setStripeSubscriptionRetrieve(async () => {
      retrieveAttempt += 1;
      // 1a leitura (fora da trava, apenas para descobrir userId): retorna PRO
      // 2a leitura (dentro da trava, usada na gravacao): retorna ULTRA
      return buildStripeSubscriptionObject({
        subscriptionId: SUB_ID,
        status: "active",
        priceId: retrieveAttempt === 1 ? PRICE_PRO_MONTHLY : PRICE_ULTRA_MONTHLY,
        currentPeriodEndUnix: futurePeriodEndUnix,
        tierMetadata: retrieveAttempt === 1 ? "PRO" : "ULTRA",
        created: 5000,
      });
    });

    // Invoice sem customer vinculado localmente (tabela subscriptions vazia)
    const res = await POST(
      createInvoicePaidEventRequest({
        eventId: "evt_qa08b_rare_fallback_invoice",
        created: 5000,
        subscriptionId: SUB_ID,
      }),
    );

    assert.equal(res.status, 200);
    assert.deepEqual(
      ctx.operations,
      ["retrieve", "lock", "retrieve", "upsert"],
      "1a leitura descobre userId; a leitura usada na gravacao deve ocorrer DEPOIS do lock",
    );
    assert.equal(
      ctx.subscriptions[0]?.plan,
      "ULTRA",
      "deve gravar o estado da 2a leitura (dentro da trava), descartando a 1a leitura",
    );
  });
});
