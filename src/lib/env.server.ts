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
  APP_ENV: appEnvSchema.default("development"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: requiredString,
  DIRECT_URL: requiredString,
  AUTH_SECRET: requiredString,
  AUTH_URL: optionalString,
  NEXT_PUBLIC_APP_URL: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  STRIPE_SECRET_KEY: optionalString,
  STRIPE_WEBHOOK_SECRET: optionalString,
  STRIPE_PRICE_ID_PRO_MONTHLY: optionalString,
  STRIPE_PRICE_ID_PRO_YEARLY: optionalString,
  GEMINI_API_KEY: optionalString,
  CLINICAL_NOTES_ENCRYPTION_KEY: optionalString,
  WHATSAPP_CLOUD_ACCESS_TOKEN: optionalString,
  WHATSAPP_CLOUD_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: optionalString,
  WHATSAPP_APP_SECRET: optionalString,
  WHATSAPP_CLOUD_API_VERSION: z.string().default("v22.0"),
  CRON_SECRET: optionalString,
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  VERCEL_URL: optionalString,
  VERCEL_PROJECT_PRODUCTION_URL: optionalString,
});

export type AppEnv = z.infer<typeof appEnvSchema>;

export interface ServerEnv {
  APP_ENV: AppEnv;
  NODE_ENV: "development" | "test" | "production";
  DATABASE_URL: string;
  DIRECT_URL: string;
  AUTH_SECRET: string;
  AUTH_URL?: string;
  NEXT_PUBLIC_APP_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_ID_PRO_MONTHLY?: string;
  STRIPE_PRICE_ID_PRO_YEARLY?: string;
  GEMINI_API_KEY?: string;
  CLINICAL_NOTES_ENCRYPTION_KEY?: string;
  WHATSAPP_CLOUD_ACCESS_TOKEN?: string;
  WHATSAPP_CLOUD_PHONE_NUMBER_ID?: string;
  WHATSAPP_WEBHOOK_VERIFY_TOKEN?: string;
  WHATSAPP_APP_SECRET?: string;
  WHATSAPP_CLOUD_API_VERSION: string;
  CRON_SECRET?: string;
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

export function assertEnvironmentConsistency(value: ServerEnv): string[] {
  const issues: string[] = [];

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

  const stripeGroup = [value.STRIPE_SECRET_KEY, value.STRIPE_WEBHOOK_SECRET, value.STRIPE_PRICE_ID_PRO_MONTHLY || value.STRIPE_PRICE_ID_PRO_YEARLY];
  const stripeSet = stripeGroup.filter(Boolean).length;
  if (stripeSet > 0 && (!value.STRIPE_SECRET_KEY || !value.STRIPE_WEBHOOK_SECRET || (!value.STRIPE_PRICE_ID_PRO_MONTHLY && !value.STRIPE_PRICE_ID_PRO_YEARLY))) {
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

  return issues;
}

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = baseSchema.safeParse(process.env);
  if (!parsed.success) {
    const names = Array.from(new Set(parsed.error.issues.map((issue) => issue.path.join(".") || "env")));
    throw new Error(`Invalid server environment configuration: ${names.join(", ")}`);
  }

  const env = parsed.data as ServerEnv;
  const issues = assertEnvironmentConsistency(env);
  if (issues.length > 0) {
    throw new Error(`Invalid server environment configuration: ${issues.join(" ")}`);
  }

  cachedEnv = env;
  return env;
}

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

export function isStripeConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && (env.STRIPE_PRICE_ID_PRO_MONTHLY || env.STRIPE_PRICE_ID_PRO_YEARLY));
}

export function isGoogleOAuthConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function isWhatsAppCloudConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.WHATSAPP_CLOUD_ACCESS_TOKEN && env.WHATSAPP_CLOUD_PHONE_NUMBER_ID);
}

export function isWhatsAppWebhookConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.WHATSAPP_WEBHOOK_VERIFY_TOKEN && env.WHATSAPP_APP_SECRET);
}

export function isCronSecretConfigured(): boolean {
  return Boolean(getServerEnv().CRON_SECRET);
}

export function isTransactionalEmailConfigured(): boolean {
  return Boolean(getServerEnv().RESEND_API_KEY);
}
