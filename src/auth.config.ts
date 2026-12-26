import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { getAuthCookieOptions } from "@/modules/authentication/infrastructure/auth-cookies";
import { applySessionClaims, isSessionClaimValid } from "@/modules/authentication/domain/session-policy";

export function getGoogleOAuthCredentials(
  env: Record<string, string | undefined> = process.env
): { clientId: string; clientSecret: string } | null {
  const clientId = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GOOGLE_CLIENT_SECRET ?? "").trim();

  if (!clientId || !clientSecret) {
    return null;
  }

  return { clientId, clientSecret };
}

const providers: NextAuthConfig["providers"] = [];
const googleCredentials = getGoogleOAuthCredentials();

if (googleCredentials) {
  providers.push(
    Google({
      clientId: googleCredentials.clientId,
      clientSecret: googleCredentials.clientSecret,
      allowDangerousEmailAccountLinking: true,
      authorization: {
        params: {
          prompt: "select_account",
        },
      },
    })
  );
}

export const authConfig: NextAuthConfig = {
  trustHost: process.env.AUTH_TRUST_HOST === "true" || process.env.VERCEL === "1",
  useSecureCookies: true,
  session: {
    strategy: "jwt",
    // Longest mode; short session is enforced via signed claims in the jwt callback.
    maxAge: 15 * 24 * 60 * 60,
  },
  cookies: getAuthCookieOptions(),
  pages: {
    signIn: "/entrar",
    error: "/entrar",
  },
  providers,
  callbacks: {
    jwt({ token, user }) {
      const now = Date.now();

      if (user?.id) {
        token.id = user.id;
        const remember = Boolean((user as { remember?: boolean }).remember);
        const withClaims = applySessionClaims(token as Record<string, unknown>, {
          nowMs: now,
          remember,
          isNewSession: true,
        });
        if (!withClaims) return null;
      } else {
        const remember = Boolean((token as { remember?: boolean }).remember);
        const withClaims = applySessionClaims(token as Record<string, unknown>, {
          nowMs: now,
          remember,
          isNewSession: false,
        });
        if (!withClaims) return null;
      }

      // Never store base64 data URLs inside the JWT cookie (4KB cookie limit).
      if (
        typeof token.picture === "string" &&
        token.picture.trim().toLowerCase().startsWith("data:")
      ) {
        delete token.picture;
      }
      return token;
    },
    session({ session, token }) {
      if (!isSessionClaimValid(token as Record<string, unknown>)) {
        return {
          ...session,
          user: { id: "", email: "", name: "" },
          expires: new Date(0).toISOString(),
        } as typeof session;
      }
      if (session.user && token.id) {
        session.user.id = String(token.id);
      }
      // The middleware reads these claims from req.auth, which is the session, not the JWT.
      return Object.assign(session, {
        sessionStartedAt: token.sessionStartedAt,
        sessionExpiresAt: token.sessionExpiresAt,
      });
    },
    authorized() {
      // Authorization decisions are handled in src/middleware.ts so we can clear invalid cookies.
      return true;
    },
  },
};
