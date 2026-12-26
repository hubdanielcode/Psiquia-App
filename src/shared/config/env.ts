import "server-only";
import { z } from "zod";

const emptyToUndefined = (value: unknown) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
};

const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());
const requiredString = z.preprocess(emptyToUndefined, z.string().min(1));

const appEnvSchema = z.enum(["development", "staging", "production"]);

const baseSchema = z.object({
  APP_ENV: appEnvSchema,
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  VERCEL_ENV: z.enum(["development", "preview", "production"]).optional(),
  DATABASE_URL: requiredString,
  DIRECT_URL: requiredString,
  DATABASE_SSL_CA: optionalString,
  DATABASE_SSL_CA_PATH: optionalString,
  AUTH_SECRET: requiredString,
  AUTH_URL: optionalString,
  NEXT_PUBLIC_APP_URL: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_OAUTH_STATE_SECRET: optionalString,
  UPSTASH_REDIS_REST_URL: optionalString,
  UPSTASH_REDIS_REST_TOKEN: optionalString,
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_CONNECT_WEBHOOK_SECRET: optionalString,
  STRIPE_PRICE_ID_PRO_MONTHLY: optionalString,
  STRIPE_PRICE_ID_PRO_YEARLY: optionalString,
  STRIPE_PRICE_ID_ULTRA_MONTHLY: optionalString,
  STRIPE_PRICE_ID_ULTRA_YEARLY: optionalString,
  STRIPE_FOUNDER_COUPON_ID: optionalString,
  GEMINI_API_KEY: optionalString,
  CRP_AI1_ENABLED: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_CRP_MODEL: optionalString,
  CRP_AI2_ENABLED: optionalString,
  CLINICAL_NOTES_ENCRYPTION_KEY: optionalString,
  WHATSAPP_CLOUD_ACCESS_TOKEN: optionalString,
  WHATSAPP_CLOUD_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: optionalString,
  WHATSAPP_APP_SECRET: optionalString,
  WHATSAPP_CLOUD_API_VERSION: z.string().default("v22.0"),
  CRON_SECRET: optionalString,
  ADMIN_EMAILS: optionalString,
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  VERCEL_URL: optionalString,
  VERCEL_PROJECT_PRODUCTION_URL: optionalString,
});

export type AppEnv = z.infer<typeof appEnvSchema>;

export interface ServerEnv {
  APP_ENV: AppEnv;
  NODE_ENV: "development" | "test" | "production";
  VERCEL_ENV?: "development" | "preview" | "production";
  DATABASE_URL: string;
  DIRECT_URL: string;
  DATABASE_SSL_CA?: string;
  DATABASE_SSL_CA_PATH?: string;
  AUTH_SECRET: string;
  AUTH_URL?: string;
  NEXT_PUBLIC_APP_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_OAUTH_STATE_SECRET?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_CONNECT_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_ID_PRO_MONTHLY?: string;
  STRIPE_PRICE_ID_PRO_YEARLY?: string;
  STRIPE_PRICE_ID_ULTRA_MONTHLY?: string;
  STRIPE_PRICE_ID_ULTRA_YEARLY?: string;
  STRIPE_FOUNDER_COUPON_ID?: string;
  GEMINI_API_KEY?: string;
  CRP_AI1_ENABLED?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_CRP_MODEL?: string;
  CRP_AI2_ENABLED?: string;
  CLINICAL_NOTES_ENCRYPTION_KEY?: string;
  WHATSAPP_CLOUD_ACCESS_TOKEN?: string;
  WHATSAPP_CLOUD_PHONE_NUMBER_ID?: string;
  WHATSAPP_WEBHOOK_VERIFY_TOKEN?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_CLOUD_API_VERSION: string;
  CRON_SECRET?: string;
  ADMIN_EMAILS?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  VERCEL_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
}

function isLocalOrigin(url: string): boolean {
  return /localhost|127\.0\.0\.1/i.test(url);
}

function parseProjectRef(connectionString: string): string | null {
  try {
    const url = new URL(connectionString);
    const user = decodeURIComponent(url.username);
    const match = /^postgres\.([a-z0-9-]+)$/i.exec(user);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

const VERCEL_ENV_TO_APP_ENV: Record<NonNullable<ServerEnv["VERCEL_ENV"]>, AppEnv> = {
  development: "development",
  preview: "staging",
  production: "production",
};

/**
 * Checks an already-parsed environment for the cross-variable mismatches that Rule 10 forbids.
 * It is pure: it reads nothing and returns the variable names that disagree.
 *
 * @param value - The parsed server environment to validate.
 * @returns The list of problems, empty when the environment is consistent.
 */
export function assertEnvironmentConsistency(value: ServerEnv): string[] {
  const issues: string[] = [];

  if (value.VERCEL_ENV && VERCEL_ENV_TO_APP_ENV[value.VERCEL_ENV] !== value.APP_ENV) {
    issues.push("APP_ENV must agree with VERCEL_ENV.");
  }

  const dbRef = parseProjectRef(value.DATABASE_URL);
  const directRef = parseProjectRef(value.DIRECT_URL);
  if (dbRef && directRef && dbRef !== directRef) {
    issues.push("DATABASE_URL and DIRECT_URL must point to the same Supabase project.");
  }

  if (value.APP_ENV === "production") {
    if (!value.NEXT_PUBLIC_APP_URL || isLocalOrigin(value.NEXT_PUBLIC_APP_URL)) {
      issues.push("NEXT_PUBLIC_APP_URL is required and must not be local in production.");
    }
    if (value.AUTH_URL && isLocalOrigin(value.AUTH_URL)) {
      issues.push("AUTH_URL must not be local in production.");
    }
    if (!value.CLINICAL_NOTES_ENCRYPTION_KEY) {
      issues.push("CLINICAL_NOTES_ENCRYPTION_KEY is required in production.");
    }
    if (!value.CRON_SECRET) {
      issues.push("CRON_SECRET is required in production.");
    }
  } else {
    if (value.STRIPE_SECRET_KEY?.startsWith("sk_live_")) {
      issues.push("A live Stripe key is not allowed outside production.");
    }
  }

  const hasAnyStripePrice = Boolean(
    value.STRIPE_PRICE_ID_PRO_MONTHLY ||
      value.STRIPE_PRICE_ID_PRO_YEARLY ||
      value.STRIPE_PRICE_ID_ULTRA_MONTHLY ||
      value.STRIPE_PRICE_ID_ULTRA_YEARLY,
  );
  const stripeGroup = [value.STRIPE_SECRET_KEY, value.STRIPE_WEBHOOK_SECRET, hasAnyStripePrice ? "price" : undefined];
  const stripeSet = stripeGroup.filter(Boolean).length;
  if (stripeSet > 0 && (!value.STRIPE_SECRET_KEY || !value.STRIPE_WEBHOOK_SECRET || !hasAnyStripePrice)) {
    issues.push("Stripe variables must be configured as a complete group.");
  }

  const whatsappGroup = [value.WHATSAPP_CLOUD_ACCESS_TOKEN, value.WHATSAPP_CLOUD_PHONE_NUMBER_ID, value.WHATSAPP_WEBHOOK_VERIFY_TOKEN, value.WHATSAPP_APP_SECRET];
  const whatsappSet = whatsappGroup.filter(Boolean).length;
  if (whatsappSet > 0 && whatsappSet < whatsappGroup.length) {
    issues.push("WhatsApp variables must be configured as a complete group.");
  }

  const googleGroup = [value.GOOGLE_CLIENT_ID, value.GOOGLE_CLIENT_SECRET];
  const googleSet = googleGroup.filter(Boolean).length;
  if (googleSet > 0 && googleSet < googleGroup.length) {
    issues.push("Google OAuth variables must be configured as a complete group.");
  }
  if (googleSet === googleGroup.length && value.APP_ENV === "production" && !value.GOOGLE_OAUTH_STATE_SECRET) {
    issues.push("GOOGLE_OAUTH_STATE_SECRET is required in production when Google OAuth is configured.");
  }

  const upstashGroup = [value.UPSTASH_REDIS_REST_URL, value.UPSTASH_REDIS_REST_TOKEN];
  const upstashSet = upstashGroup.filter(Boolean).length;
  if (upstashSet > 0 && upstashSet < upstashGroup.length) {
    issues.push("Upstash Redis variables must be configured as a complete group.");
  }
  // The in-memory limiter counts per process. On serverless production every cold start and
  // every parallel instance gets a fresh counter, so login/signup brute force and the AI quota
  // reset silently. Production must fail closed instead of downgrading without a trace.
  if (value.APP_ENV === "production" && upstashSet === 0) {
    issues.push("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production.");
  }

  return issues;
}

export type EnvValidationResult =
  | { ok: true; env: ServerEnv }
  | { ok: false; issues: string[] };

/**
 * Validates a raw process environment and returns the typed configuration or the failed variable names.
 * It is pure, so the rules of Rule 10 are tested without a running server.
 *
 * @param input - The raw values to validate, usually `process.env`.
 * @returns The typed environment on success, or the failed variable names on failure.
 */
export function validateServerEnv(input: NodeJS.ProcessEnv): EnvValidationResult {
  const parsed = baseSchema.safeParse(input);
  if (!parsed.success) {
    const names = Array.from(new Set(parsed.error.issues.map((issue) => issue.path.join(".") || "env")));
    return { ok: false, issues: names };
  }

  const env = parsed.data as ServerEnv;
  const issues = assertEnvironmentConsistency(env);
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return { ok: true, env };
}

let cachedEnv: ServerEnv | null = null;

/**
 * Returns the validated server environment, parsing it once and caching the result.
 * A missing or inconsistent value fails closed instead of falling back to a default.
 *
 * @returns The validated server environment.
 * @throws {Error} When a required variable is missing or the values contradict each other.
 */
export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;

  const result = validateServerEnv(process.env);
  if (!result.ok) {
    throw new Error(`Invalid server environment configuration: ${result.issues.join(" ")}`);
  }

  cachedEnv = result.env;
  return result.env;
}

/**
 * Builds the application origin used in reset links, OAuth callbacks, and payment returns.
 * The localhost fallback is allowed only outside production; production fails closed.
 *
 * @returns The normalized application origin without a trailing slash.
 * @throws {Error} When no origin is configured in production or it is still local.
 */
export function getPublicAppUrl(): string {
  const env = getServerEnv();
  const raw =
    env.NEXT_PUBLIC_APP_URL?.trim() ||
    env.AUTH_URL?.trim() ||
    (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL.trim()}` : undefined) ||
    (env.VERCEL_URL ? `https://${env.VERCEL_URL.trim()}` : undefined) ||
    (env.APP_ENV === "production" ? undefined : "http://localhost:3000");

  if (!raw) {
    throw new Error("NEXT_PUBLIC_APP_URL is required in production.");
  }

  const normalized = raw.replace(/\/+$/, "");
  if (env.APP_ENV === "production" && isLocalOrigin(normalized)) {
    throw new Error("NEXT_PUBLIC_APP_URL must not be local in production.");
  }
  return normalized;
}

/**
 * Reports whether the complete Stripe group (secret key, webhook secret, and one price) is present.
 *
 * @returns `true` when Stripe billing can run in this environment.
 */
export function isStripeConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(
    env.STRIPE_SECRET_KEY &&
      env.STRIPE_WEBHOOK_SECRET &&
      (env.STRIPE_PRICE_ID_PRO_MONTHLY ||
        env.STRIPE_PRICE_ID_PRO_YEARLY ||
        env.STRIPE_PRICE_ID_ULTRA_MONTHLY ||
        env.STRIPE_PRICE_ID_ULTRA_YEARLY),
  );
}

/**
 * Reports whether the Google OAuth client pair is present.
 *
 * @returns `true` when the Google calendar integration can start a consent flow.
 */
export function isGoogleOAuthConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/**
 * Reports whether the WhatsApp Cloud API credentials needed to send messages are present.
 *
 * @returns `true` when WhatsApp reminders can be sent.
 */
export function isWhatsAppCloudConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.WHATSAPP_CLOUD_ACCESS_TOKEN && env.WHATSAPP_CLOUD_PHONE_NUMBER_ID);
}

/**
 * Reports whether the WhatsApp webhook verification pair is present.
 *
 * @returns `true` when the Meta webhook can verify its handshake and signatures.
 */
export function isWhatsAppWebhookConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.WHATSAPP_WEBHOOK_VERIFY_TOKEN && env.WHATSAPP_APP_SECRET);
}

/**
 * Reports whether the cron routes have a shared secret to verify their bearer token.
 *
 * @returns `true` when the cron secret is configured.
 */
export function isCronSecretConfigured(): boolean {
  return Boolean(getServerEnv().CRON_SECRET);
}

/**
 * Reports whether transactional e-mail (Resend) is configured.
 *
 * @returns `true` when password reset e-mail can be delivered.
 */
export function isTransactionalEmailConfigured(): boolean {
  return Boolean(getServerEnv().RESEND_API_KEY);
}
