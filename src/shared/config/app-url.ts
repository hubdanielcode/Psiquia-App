function normalizeVercelHost(rawHost: string | undefined): string | null {
  const trimmed = rawHost?.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * Resolves the canonical application origin without a trailing slash.
 * Extracted out of `src/modules/billing/infrastructure/stripe.ts` so unrelated modules (auth, directory,
 * clinical documents, integrations, sitemap/robots) do not depend on Stripe.
 */
export function getAppBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    normalizeVercelHost(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeVercelHost(process.env.VERCEL_URL) ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}
