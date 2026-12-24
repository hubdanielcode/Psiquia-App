import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type Stripe from "stripe";

const PSIQUIA_DEV_PROJECT_REF = "cwmgqjupqixzhggozzfb";
const EXPECTED_POOLER_USER = `postgres.${PSIQUIA_DEV_PROJECT_REF}`;
const EXPECTED_DIRECT_HOST = `db.${PSIQUIA_DEV_PROJECT_REF}.supabase.co`;
const SHOULD_RUN = process.env.RUN_DB_INTEGRATION === "1";

function assertPsiquiaDevDatabase(): string {
  const rawUrl = process.env.QA_INTEGRATION_DATABASE_URL?.trim();
  if (!rawUrl) {
    throw new Error(
      "QA_INTEGRATION_DATABASE_URL nao configurada. Recusando rodar teste de integracao.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(
      "QA_INTEGRATION_DATABASE_URL invalida. Recusando rodar teste de integracao.",
    );
  }

  const host = parsed.hostname.toLowerCase();
  let user = "";
  try {
    user = decodeURIComponent(parsed.username);
  } catch {
    user = parsed.username;
  }

  const isPoolerPsiquiaDev =
    user === EXPECTED_POOLER_USER && host.endsWith(".pooler.supabase.com");
  const isDirectPsiquiaDev = host === EXPECTED_DIRECT_HOST;

  if (!isPoolerPsiquiaDev && !isDirectPsiquiaDev) {
    throw new Error(
      `Recusado: QA_INTEGRATION_DATABASE_URL aponta para o host "${host}", que nao corresponde ao banco Psiquia-Dev (${PSIQUIA_DEV_PROJECT_REF}).`,
    );
  }

  return rawUrl;
}

function buildStripeSub(params: {
  userId: string;
  customerId: string;
  subscriptionId: string;
  status: Stripe.Subscription.Status;
  priceId: string;
  tier: "PRO" | "ULTRA";
  periodEndUnix: number;
}): Stripe.Subscription {
  return {
    id: params.subscriptionId,
    object: "subscription",
    customer: params.customerId,
    status: params.status,
    cancel_at_period_end: false,
    metadata: {
      userId: params.userId,
      tier: params.tier,
    },
    items: {
      object: "list",
      data: [
        {
          id: "si_qa08_int_1",
          object: "subscription_item",
          current_period_end: params.periodEndUnix,
          price: {
            id: params.priceId,
            object: "price",
            recurring: { interval: "month" },
          },
        },
      ],
    },
  } as unknown as Stripe.Subscription;
}

test(
  "QA-08b (integracao Postgres Psiquia-Dev): lock, eventId paralelo e limpeza de 31 dias",
  {
    skip: SHOULD_RUN
      ? false
      : "Defina RUN_DB_INTEGRATION=1 para executar testes de integracao contra Psiquia-Dev",
  },
  async () => {
    const integrationDatabaseUrl = assertPsiquiaDevDatabase();
    const prevDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = integrationDatabaseUrl;

    const [{ prisma }, { pruneOldProcessedStripeEvents, syncSubscriptionFromStripe }] =
      await Promise.all([import("@/shared/database/prisma"), import("@/modules/billing/infrastructure/stripe")]);

    const runId = crypto.randomBytes(6).toString("hex");
    const prefix = `qa08-${runId}`;
    const testEmail = `${prefix}@psiquia.test`;
    const customerId = `cus_${prefix}`;
    const subOldId = `sub_${prefix}_old`;
    const subNewId = `sub_${prefix}_new`;
    const eventOldId = `evt_${prefix}_old`;
    const eventNewId = `evt_${prefix}_new`;
    const eventDupId = `evt_${prefix}_dup`;
    const pruneOldIds = Array.from({ length: 105 }, (_, i) => `qa08-${runId}-prune-old-${i}`);
    const pruneRecentId = `qa08-${runId}-prune-recent`;

    const prevProPrice = process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
    const prevUltraPrice = process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY;
    process.env.STRIPE_PRICE_ID_PRO_MONTHLY = `price_${prefix}_pro`;
    process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = `price_${prefix}_ultra`;

    const periodEndUnix = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
    let createdUserId: string | null = null;

    try {
      const user = await prisma.user.create({
        data: {
          email: testEmail,
          name: `QA08 Integration ${runId}`,
          role: "PROFESSIONAL",
        },
        select: { id: true },
      });
      createdUserId = user.id;

      // (a): duas chamadas simultaneas para o mesmo usuario (Promise.all)
      // Assinatura antiga cancelada vs assinatura nova ativa:
      // pg_advisory_xact_lock serializa as transacoes e o estado final deve ser subNewId ativa (ULTRA).
      const subOldCanceled = buildStripeSub({
        userId: user.id,
        customerId,
        subscriptionId: subOldId,
        status: "canceled",
        priceId: `price_${prefix}_pro`,
        tier: "PRO",
        periodEndUnix,
      });
      const subNewActive = buildStripeSub({
        userId: user.id,
        customerId,
        subscriptionId: subNewId,
        status: "active",
        priceId: `price_${prefix}_ultra`,
        tier: "ULTRA",
        periodEndUnix,
      });

      await Promise.all([
        syncSubscriptionFromStripe(subNewActive, user.id, {
          eventId: eventNewId,
          eventType: "customer.subscription.created",
          source: "webhook",
        }),
        syncSubscriptionFromStripe(subOldCanceled, user.id, {
          eventId: eventOldId,
          eventType: "customer.subscription.deleted",
          source: "webhook",
        }),
      ]);

      const storedAfterRace = await prisma.subscription.findUnique({
        where: { userId: user.id },
      });
      assert.ok(storedAfterRace, "assinatura deve existir no Postgres");
      assert.equal(storedAfterRace.stripeSubscriptionId, subNewId);
      assert.equal(storedAfterRace.plan, "ULTRA");
      assert.equal(storedAfterRace.status, "ACTIVE");

      // (b): mesmo eventId processado duas vezes em paralelo grava uma unica vez sem erro
      await Promise.all([
        syncSubscriptionFromStripe(subNewActive, user.id, {
          eventId: eventDupId,
          eventType: "customer.subscription.updated",
          source: "webhook",
        }),
        syncSubscriptionFromStripe(subNewActive, user.id, {
          eventId: eventDupId,
          eventType: "customer.subscription.updated",
          source: "webhook",
        }),
      ]);

      const dupRows = await prisma.processedStripeEvent.findMany({
        where: { eventId: eventDupId },
      });
      assert.equal(dupRows.length, 1, "mesmo eventId em paralelo deve gravar exatamente uma linha");

      // (c): limpeza apaga registros >31 dias (no maximo 100 por chamada) e preserva registros com 30 dias
      const thirtyTwoDaysAgo = new Date(Date.now() - 32 * 24 * 60 * 60 * 1000);
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

      await prisma.processedStripeEvent.createMany({
        data: [
          ...pruneOldIds.map((eventId, idx) => ({
            eventId,
            eventType: "customer.subscription.updated",
            processedAt: new Date(thirtyTwoDaysAgo.getTime() - idx * 1000),
          })),
          {
            eventId: pruneRecentId,
            eventType: "customer.subscription.updated",
            processedAt: thirtyDaysAgo,
          },
        ],
      });

      const deletedCount = await pruneOldProcessedStripeEvents();
      assert.ok(deletedCount <= 100, "limpeza deve respeitar o teto de 100 linhas por chamada");
      assert.ok(deletedCount >= 100, "com 105 registros antigos (>31 dias), deve apagar 100 na primeira chamada");

      const recentStillThere = await prisma.processedStripeEvent.findUnique({
        where: { eventId: pruneRecentId },
      });
      assert.ok(recentStillThere, "registro com 30 dias (<=31 dias) nao pode ser apagado pela limpeza");
    } finally {
      if (prevProPrice === undefined) delete process.env.STRIPE_PRICE_ID_PRO_MONTHLY;
      else process.env.STRIPE_PRICE_ID_PRO_MONTHLY = prevProPrice;

      if (prevUltraPrice === undefined) delete process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY;
      else process.env.STRIPE_PRICE_ID_ULTRA_MONTHLY = prevUltraPrice;

      await prisma.processedStripeEvent.deleteMany({
        where: {
          OR: [
            { eventId: { in: [eventOldId, eventNewId, eventDupId, pruneRecentId] } },
            { eventId: { startsWith: `qa08-${runId}-` } },
          ],
        },
      });

      if (createdUserId) {
        await prisma.user.deleteMany({ where: { id: createdUserId } });
      }

      if (prevDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDatabaseUrl;
    }
  },
);
