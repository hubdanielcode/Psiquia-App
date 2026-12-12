import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { authConfig, getGoogleOAuthCredentials } from "@/auth.config";
import { signInSchema } from "@/lib/validations";
import { applySessionClaims, isSessionClaimValid } from "@/lib/session-policy";

const DUMMY_PASSWORD_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO1rP5f5r5f5r5f5r5f5r5f5r5f5r5f5u";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(prisma),
  providers: [
    ...authConfig.providers,
    Credentials({
      name: "Email e Senha",
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials) {
        const parsed = signInSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;
        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            passwordHash: true,
            sessionVersion: true,
          },
        });

        if (!user || !user.passwordHash) {
          await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
          return null;
        }

        const isValid = await bcrypt.compare(password, user.passwordHash);
        if (!isValid) {
          return null;
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image?.startsWith("data:") ? null : user.image,
          sessionVersion: user.sessionVersion,
        };
      },
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      const now = Date.now();

      if (user?.id) {
        token.id = user.id;
        token.sessionVersion = (user as { sessionVersion?: number }).sessionVersion ?? 0;
        const remember = Boolean((user as { remember?: boolean }).remember);
        const withClaims = applySessionClaims(token as Record<string, unknown>, {
          nowMs: now,
          remember,
          isNewSession: true,
        });
        if (!withClaims) return null;
      } else {
        // Enforce sessionVersion on server-side token refreshes.
        if (token?.id) {
          const dbUser = await prisma.user.findUnique({
            where: { id: String(token.id) },
            select: { sessionVersion: true },
          });
          if (!dbUser) return null;
          const tokenVersion = typeof token.sessionVersion === "number" ? token.sessionVersion : 0;
          if (dbUser.sessionVersion !== tokenVersion) {
            return null;
          }
        }

        const remember = Boolean((token as { remember?: boolean }).remember);
        const withClaims = applySessionClaims(token as Record<string, unknown>, {
          nowMs: now,
          remember,
          isNewSession: false,
        });
        if (!withClaims) return null;
      }

      if (
        typeof token.picture === "string" &&
        token.picture.trim().toLowerCase().startsWith("data:")
      ) {
        delete token.picture;
      }
      return token;
    },
  },
});

export function isGoogleAuthConfigured(): boolean {
  return getGoogleOAuthCredentials() !== null;
}
