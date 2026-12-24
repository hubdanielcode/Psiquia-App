import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { GET as whatsappWebhookGet, POST as whatsappWebhookPost } from "../src/app/api/webhooks/whatsapp/route";
import { GET as whatsappCronGet, POST as whatsappCronPost } from "../src/app/api/cron/whatsapp-reminders/route";
import { GET as googleCronGet, POST as googleCronPost } from "../src/app/api/cron/google-sync/route";
import manifest from "../src/app/manifest";
import { getServerGeminiApiKey, isServerGeminiConfigured } from "@/shared/config/ai/gemini";

async function withEnv(overrides: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const snapshot: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    snapshot[key] = process.env[key];
    const value = overrides[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      if (snapshot[key] === undefined) delete process.env[key];
      else process.env[key] = snapshot[key];
    }
  }
}

function signMetaPayload(rawBody: string, secret: string): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

test("WhatsApp webhook GET handshake enforces verify token and echoes challenge", async () => {
  await withEnv({ WHATSAPP_WEBHOOK_VERIFY_TOKEN: undefined }, async () => {
    const res = await whatsappWebhookGet(
      new Request("http://localhost:3000/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=tok&hub.challenge=12345"),
    );
    assert.equal(res.status, 500);
  });

  await withEnv({ WHATSAPP_WEBHOOK_VERIFY_TOKEN: "expected-verify-token" }, async () => {
    const okRes = await whatsappWebhookGet(
      new Request(
        "http://localhost:3000/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=expected-verify-token&hub.challenge=challenge_xyz",
      ),
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), "challenge_xyz");

    const badTokenRes = await whatsappWebhookGet(
      new Request("http://localhost:3000/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=challenge_xyz"),
    );
    assert.equal(badTokenRes.status, 403);

    const missingChallengeRes = await whatsappWebhookGet(
      new Request("http://localhost:3000/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=expected-verify-token"),
    );
    assert.equal(missingChallengeRes.status, 403);
  });
});

test("WhatsApp webhook POST enforces app secret, HMAC-SHA256 signature, JSON parsing, and accepts signed empty events", async () => {
  await withEnv({ WHATSAPP_APP_SECRET: undefined }, async () => {
    const res = await whatsappWebhookPost(
      new Request("http://localhost:3000/api/webhooks/whatsapp", {
        method: "POST",
        body: "{}",
      }),
    );
    assert.equal(res.status, 500);
  });

  await withEnv({ WHATSAPP_APP_SECRET: "meta-test-secret" }, async () => {
    // Missing / invalid signature -> 401
    const badSigRes = await whatsappWebhookPost(
      new Request("http://localhost:3000/api/webhooks/whatsapp", {
        method: "POST",
        headers: { "x-hub-signature-256": "sha256=deadbeef" },
        body: JSON.stringify({ entry: [] }),
      }),
    );
    assert.equal(badSigRes.status, 401);

    // Valid signature but malformed JSON -> 400
    const badJsonBody = "{not-valid-json";
    const badJsonRes = await whatsappWebhookPost(
      new Request("http://localhost:3000/api/webhooks/whatsapp", {
        method: "POST",
        headers: {
          "x-hub-signature-256": signMetaPayload(badJsonBody, "meta-test-secret"),
        },
        body: badJsonBody,
      }),
    );
    assert.equal(badJsonRes.status, 400);

    // Valid signature + valid JSON with no events -> 200 without hitting DB
    const emptyBody = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const okRes = await whatsappWebhookPost(
      new Request("http://localhost:3000/api/webhooks/whatsapp", {
        method: "POST",
        headers: {
          "x-hub-signature-256": signMetaPayload(emptyBody, "meta-test-secret"),
        },
        body: emptyBody,
      }),
    );
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), {
      received: true,
      updatedStatuses: 0,
      processedReplies: 0,
      failedEvents: 0,
    });
  });
});

test("Cron endpoints (WhatsApp reminders & Google Calendar sync) fail closed on missing or invalid CRON_SECRET", async () => {
  const endpoints = [
    { name: "whatsapp GET", fn: whatsappCronGet, method: "GET" },
    { name: "whatsapp POST", fn: whatsappCronPost, method: "POST" },
    { name: "google GET", fn: googleCronGet, method: "GET" },
    { name: "google POST", fn: googleCronPost, method: "POST" },
  ] as const;

  await withEnv({ CRON_SECRET: undefined }, async () => {
    for (const ep of endpoints) {
      const res = await ep.fn(new Request("http://localhost:3000/api/cron/test", { method: ep.method }));
      assert.equal(res.status, 500, `Expected 500 for ${ep.name} without CRON_SECRET`);
    }
  });

  await withEnv({ CRON_SECRET: "super-secret-cron-token" }, async () => {
    for (const ep of endpoints) {
      const noAuth = await ep.fn(new Request("http://localhost:3000/api/cron/test", { method: ep.method }));
      assert.equal(noAuth.status, 401, `Expected 401 for ${ep.name} without auth header`);

      const wrongAuth = await ep.fn(
        new Request("http://localhost:3000/api/cron/test", {
          method: ep.method,
          headers: { authorization: "Bearer wrong-token" },
        }),
      );
      assert.equal(wrongAuth.status, 401, `Expected 401 for ${ep.name} with wrong token`);
    }
  });
});

test("PWA manifest exposes required Psiquia standalone metadata and icons", () => {
  const data = manifest();
  assert.equal(data.short_name, "Psiquia");
  // "/" routes by role (patient -> /consultas, professional -> /painel). Pinning "/painel"
  // sent every patient who installed the PWA into a redirect.
  assert.equal(data.start_url, "/");
  assert.equal(data.display, "standalone");
  assert.equal(data.lang, "pt-BR");
  assert.equal(data.theme_color, "#005EFF");
  assert.ok(Array.isArray(data.icons) && data.icons.length >= 2);
  assert.ok(data.icons.some((i) => i.sizes === "192x192"));
  assert.ok(data.icons.some((i) => i.sizes === "512x512"));
});

test("getServerGeminiApiKey prioritizes GEMINI_API_KEY over GOOGLE_API_KEY and trims whitespace", async () => {
  await withEnv({ GEMINI_API_KEY: "  gem_key_primary  ", GOOGLE_API_KEY: "goog_key_fallback" }, () => {
    assert.equal(getServerGeminiApiKey(), "gem_key_primary");
    assert.equal(isServerGeminiConfigured(), true);
  });

  await withEnv({ GEMINI_API_KEY: "   ", GOOGLE_API_KEY: "  goog_key_fallback  " }, () => {
    assert.equal(getServerGeminiApiKey(), "goog_key_fallback");
    assert.equal(isServerGeminiConfigured(), true);
  });
});
