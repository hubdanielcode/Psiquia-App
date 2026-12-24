import { prisma } from "@/shared/database/prisma";
import { comparePassword } from "@/modules/authentication/infrastructure/password";
import { SESSION_COOKIE_NAME, SESSION_COOKIE_NAME_ALT } from "@/modules/authentication/infrastructure/auth-cookies";

export function readSessionCookieValue(cookieStore: {
  get(name: string): { value: string } | undefined;
}): string | null {
  const candidates = [
    SESSION_COOKIE_NAME,
    SESSION_COOKIE_NAME_ALT,
    `${SESSION_COOKIE_NAME}.0`,
    `${SESSION_COOKIE_NAME_ALT}.0`,
  ];
  for (const name of candidates) {
    const value = cookieStore.get(name)?.value?.trim();
    if (value) {
      return value;
    }
  }
  return null;
}

export function isSignInErrorReturn(result: unknown): boolean {
  if (typeof result === "string") {
    const trimmed = result.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed, "https://psiquia.invalid");
      if (parsed.searchParams.has("error")) return true;
      if (parsed.pathname.includes("/api/auth/callback/credentials")) return true;
    } catch {
      if (/[?&]error=/.test(trimmed)) return true;
    }
    return false;
  }
  if (result && typeof result === "object" && "error" in result) {
    return Boolean((result as { error?: unknown }).error);
  }
  return false;
}

export type CredentialsPrecheckResult =
  | { status: "proceed" }
  | { status: "needs_email_verification"; email: string }
  | { status: "invalid_credentials" };

/**
 * Checks whether an email/password account is still unverified before invoking NextAuth's
 * `authorize()` callback, avoiding redundant bcrypt work on invalid passwords.
 */
export async function checkCredentialsBeforeSignIn(
  email: string,
  password: string
): Promise<CredentialsPrecheckResult> {
  const existing = await prisma.user.findUnique({
    where: { email },
    select: { passwordHash: true, emailVerified: true },
  });

  if (existing?.passwordHash && !existing.emailVerified) {
    const passwordMatches = await comparePassword(password, existing.passwordHash);
    if (passwordMatches) {
      return { status: "needs_email_verification", email };
    }
    return { status: "invalid_credentials" };
  }

  return { status: "proceed" };
}
