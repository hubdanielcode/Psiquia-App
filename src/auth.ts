import "server-only";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/shared/database/prisma";
import { authConfig, getGoogleOAuthCredentials } from "@/auth.config";
import { signInSchema } from "@/modules/authentication/presentation/schemas/auth.schema";
import { applySessionClaims } from "@/modules/authentication/domain/session-policy";
import { comparePassword, DUMMY_PASSWORD_HASH, hashPassword, needsRehash } from "@/modules/authentication/infrastructure/password";
import { sanitizeOAuthPersonName } from "@/shared/validation/masks-and-regex";

const prismaAdapter = PrismaAdapter(prisma);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: {
    ...prismaAdapter,
    async createUser(user) {
      return prismaAdapter.createUser!({
        ...user,
        name: sanitizeOAuthPersonName(user.name),
      });
    },
    async linkAccount(account) {
      // Psiquia uses JWT sessions and never calls Google with these tokens, so they must not be stored.
      const safeAccount = { ...account };
      delete safeAccount.access_token;
      delete safeAccount.refresh_token;
      delete safeAccount.id_token;
      await prismaAdapter.linkAccount!(safeAccount);
    },
  },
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
            emailVerified: true,
            image: true,
            passwordHash: true,
            sessionVersion: true,
          },
        });

        if (!user || !user.passwordHash) {
          await comparePassword(password, DUMMY_PASSWORD_HASH);
          return null;
        }

        const isValid = await comparePassword(password, user.passwordHash);
        if (!isValid) {
          return null;
        }

        if (!user.emailVerified) {
          return null;
        }

        if (needsRehash(user.passwordHash)) {
          // Rehashing is not a password change, so `sessionVersion` is intentionally untouched.
          await prisma.user.update({
            where: { id: user.id },
            data: { passwordHash: await hashPassword(password) },
          });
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
  events: {
    async signIn({ user, account, profile }) {
      // Google OAuth verifies email ownership cryptographically; mirror that into `emailVerified`
      // so Google-authenticated patients can safely download their clinical PDFs by email match.
      if (account?.provider === "google" && profile?.email_verified === true && user?.id) {
        await prisma.user.updateMany({
          where: { id: user.id, emailVerified: null },
          data: { emailVerified: new Date() },
        });
      }
    },
  },
  callbacks: {
    ...authConfig.callbacks,
    async signIn({ account, profile }) {
      if (account?.provider === "google" && profile?.email_verified !== true) {
        return false;
      }
      return true;
    },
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
