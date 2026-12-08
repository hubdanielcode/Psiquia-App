import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

export function getGoogleOAuthCredentials(
  env: Record<string, string | undefined> = process.env
): { clientId: string; clientSecret: string } | null {
  const clientId = (env.GOOGLE_CLIENT_ID ?? env.AUTH_GOOGLE_ID ?? "").trim();
  const clientSecret = (
    env.GOOGLE_CLIENT_SECRET ??
    env.AUTH_GOOGLE_SECRET ??
    ""
  ).trim();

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
  trustHost: true,
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/auth",
    error: "/auth",
  },
  providers,
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) {
        token.id = user.id;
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
      if (session.user && token.id) {
        session.user.id = String(token.id);
      }
      return session;
    },
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isProtectedRoute =
        nextUrl.pathname.startsWith("/dashboard") ||
        nextUrl.pathname.startsWith("/billing") ||
        nextUrl.pathname.startsWith("/patients") ||
        nextUrl.pathname.startsWith("/fiscal") ||
        nextUrl.pathname.startsWith("/integrations") ||
        nextUrl.pathname.startsWith("/marketing") ||
        nextUrl.pathname.startsWith("/profile");
      const isOnAuth =
        nextUrl.pathname.startsWith("/auth") ||
        nextUrl.pathname.startsWith("/sign-in") ||
        nextUrl.pathname.startsWith("/sign-up");

      if (isProtectedRoute) {
        return isLoggedIn;
      }

      if (isOnAuth && isLoggedIn) {
        return Response.redirect(new URL("/dashboard", nextUrl));
      }

      return true;
    },
  },
};
