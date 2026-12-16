/**
 * Parses a comma-separated `ADMIN_EMAILS` string into a normalized lowercase set.
 * Fails closed: returns an empty set when unset or blank.
 *
 * @param raw - Raw comma-separated list of administrator e-mail addresses.
 * @returns Normalized set of lowercase administrator e-mails.
 */
export function parseAdminEmails(raw: string | null | undefined): Set<string> {
  const result = new Set<string>();
  if (!raw) return result;
  for (const part of raw.split(",")) {
    const clean = part.trim().toLowerCase();
    if (clean.includes("@")) {
      result.add(clean);
    }
  }
  return result;
}

/**
 * Cache of the parsed `ADMIN_EMAILS` list, keyed by the raw string it was built from.
 *
 * `isAdminEmail` is called from ~20 request paths (layout, billing, profile, every document
 * and receipt download, the WhatsApp dispatcher, the Google cron). Re-parsing the comma list
 * on each call was pure waste; keying by the raw value keeps hot-reload and test overrides
 * correct because a changed string misses the cache.
 */
let cachedAdminEmails: { raw: string; emails: Set<string> } | null = null;

/**
 * Returns the parsed administrator set for a raw `ADMIN_EMAILS` value, memoized by that value.
 *
 * @param raw - Raw comma-separated list (usually `process.env.ADMIN_EMAILS`).
 * @returns The normalized lowercase administrator e-mails.
 */
export function getAdminEmails(raw: string | null | undefined): Set<string> {
  const source = raw ?? "";
  if (cachedAdminEmails && cachedAdminEmails.raw === source) {
    return cachedAdminEmails.emails;
  }
  const emails = parseAdminEmails(source);
  cachedAdminEmails = { raw: source, emails };
  return emails;
}

/**
 * Checks whether an authenticated user's e-mail is authorized for admin routes (such as `/admin/crp`).
 * Fails closed when `ADMIN_EMAILS` is not configured.
 *
 * @param email - Authenticated user's e-mail address.
 * @param rawAdminEmails - Optional override for `process.env.ADMIN_EMAILS` (used in tests).
 * @returns `true` only when `email` matches an entry in `ADMIN_EMAILS`.
 */
export function isAdminEmail(
  email: string | null | undefined,
  rawAdminEmails?: string | null
): boolean {
  if (!email) return false;
  const source = rawAdminEmails !== undefined ? rawAdminEmails : process.env.ADMIN_EMAILS;
  const admins = getAdminEmails(source);
  if (admins.size === 0) return false;
  return admins.has(email.trim().toLowerCase());
}
