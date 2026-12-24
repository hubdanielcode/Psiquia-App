import test from "node:test";
import assert from "node:assert/strict";
import { assertEnvironmentConsistency, validateServerEnv, type ServerEnv } from "@/shared/config/env";

const fakeDatabaseUrl = "postgresql://postgres.devref:fake@example.test:6543/postgres";
const fakeDirectUrl = "postgresql://postgres.devref:fake@example.test:5432/postgres";

function baseInput(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    APP_ENV: "development",
    NODE_ENV: "test",
    DATABASE_URL: fakeDatabaseUrl,
    DIRECT_URL: fakeDirectUrl,
    AUTH_SECRET: "fake-auth-secret-for-tests",
    ...overrides,
  };
}

test("validateServerEnv accepts a consistent development environment", () => {
  const result = validateServerEnv(baseInput());
  assert.equal(result.ok, true);
});

test("validateServerEnv rejects a missing APP_ENV", () => {
  const input = baseInput();
  delete input.APP_ENV;
  const result = validateServerEnv(input);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.includes("APP_ENV"));
});

test("validateServerEnv rejects an unknown APP_ENV", () => {
  const result = validateServerEnv(baseInput({ APP_ENV: "qa" }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.includes("APP_ENV"));
});

test("validateServerEnv rejects VERCEL_ENV that disagrees with APP_ENV", () => {
  const result = validateServerEnv(baseInput({ APP_ENV: "staging", VERCEL_ENV: "production" }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.some((issue) => issue.includes("VERCEL_ENV")));
});

test("validateServerEnv rejects a live Stripe key outside production", () => {
  const result = validateServerEnv(baseInput({ STRIPE_SECRET_KEY: "sk_live_fake_value" }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.some((issue) => issue.includes("Stripe")));
});

test("validateServerEnv rejects a local origin in production", () => {
  const result = validateServerEnv(
    baseInput({
      APP_ENV: "production",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      CLINICAL_NOTES_ENCRYPTION_KEY: "fake-encryption-key",
      CRON_SECRET: "fake-cron-secret",
    }),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.some((issue) => issue.includes("NEXT_PUBLIC_APP_URL")));
});

test("validateServerEnv rejects DATABASE_URL and DIRECT_URL that name different projects", () => {
  const result = validateServerEnv(
    baseInput({ DIRECT_URL: "postgresql://postgres.otherref:fake@example.test:5432/postgres" }),
  );
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.issues.some((issue) => issue.includes("same Supabase project")));
});

test("assertEnvironmentConsistency accepts a coherent production environment", () => {
  const env: ServerEnv = {
    APP_ENV: "production",
    NODE_ENV: "production",
    VERCEL_ENV: "production",
    DATABASE_URL: fakeDatabaseUrl,
    DIRECT_URL: fakeDirectUrl,
    AUTH_SECRET: "fake-auth-secret-for-tests",
    NEXT_PUBLIC_APP_URL: "https://app.example.test",
    CLINICAL_NOTES_ENCRYPTION_KEY: "fake-encryption-key",
    CRON_SECRET: "fake-cron-secret",
    UPSTASH_REDIS_REST_URL: "https://fake-upstash.example.test",
    UPSTASH_REDIS_REST_TOKEN: "fake-upstash-token",
    WHATSAPP_CLOUD_API_VERSION: "v22.0",
  };
  assert.deepEqual(assertEnvironmentConsistency(env), []);
});

// BUG-11: the in-memory limiter counts per process, so serverless production would silently
// reset login/signup brute-force protection. Production must fail closed instead.
test("production without Upstash is rejected; staging may still run process-local", () => {
  const base: ServerEnv = {
    APP_ENV: "production",
    NODE_ENV: "production",
    VERCEL_ENV: "production",
    DATABASE_URL: fakeDatabaseUrl,
    DIRECT_URL: fakeDirectUrl,
    AUTH_SECRET: "fake-auth-secret-for-tests",
    NEXT_PUBLIC_APP_URL: "https://app.example.test",
    CLINICAL_NOTES_ENCRYPTION_KEY: "fake-encryption-key",
    CRON_SECRET: "fake-cron-secret",
    WHATSAPP_CLOUD_API_VERSION: "v22.0",
  };

  const issues = assertEnvironmentConsistency(base);
  assert.ok(
    issues.some((issue) => issue.includes("UPSTASH_REDIS_REST_URL")),
    `produção sem Upstash deveria falhar, veio: ${JSON.stringify(issues)}`
  );

  const stagingIssues = assertEnvironmentConsistency({ ...base, APP_ENV: "staging", VERCEL_ENV: undefined });
  assert.ok(
    !stagingIssues.some((issue) => issue.includes("UPSTASH")),
    `staging não deve exigir Upstash, veio: ${JSON.stringify(stagingIssues)}`
  );
});
