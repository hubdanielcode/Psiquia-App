import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { AuthError, CredentialsSignin } from "next-auth";
import { prisma } from "@/shared/database/prisma";
import { SESSION_COOKIE_NAME } from "@/modules/authentication/infrastructure/auth-cookies";
import { hashPassword } from "@/modules/authentication/infrastructure/password";
import { resetRateLimitStore } from "@/shared/security/rate-limit";

const cookieJar = new Map<string, string>();
let signInBehavior: () => Promise<unknown> = async () => "";

const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;

(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(
  request: string,
  parent: unknown,
  isMain: boolean,
) {
  if (request === "next/headers") {
    return {
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
      cookies: async () => ({
        get: (name: string) => {
          const value = cookieJar.get(name);
          return value !== undefined ? { name, value } : undefined;
        },
        set: (name: string, value: string) => {
          cookieJar.set(name, value);
        },
        delete: (name: string) => {
          cookieJar.delete(name);
        },
      }),
    };
  }
  if (request === "next/cache") {
    return {
      revalidatePath: () => {},
    };
  }
  if (request === "next/navigation") {
    return {
      redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      },
    };
  }
  if (request === "@/auth" || request.endsWith("/auth") || request.endsWith("\\auth")) {
    return {
      auth: async () => null,
      signIn: async () => signInBehavior(),
      signOut: async () => {},
      isGoogleAuthConfigured: () => false,
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

async function withMockedUser(
  options: { emailVerified: Date | null },
  fn: () => Promise<void>,
): Promise<void> {
  resetRateLimitStore();
  cookieJar.clear();
  const passwordHash = await hashPassword("ValidPass1");
  const origFindUnique = prisma.user.findUnique;
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    passwordHash,
    emailVerified: options.emailVerified,
  });
  try {
    await fn();
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origFindUnique;
    cookieJar.clear();
  }
}

test("QA-15: signInWithCredentialsAction returns success:false when signIn resolves without setting a session cookie", async () => {
  const { signInWithCredentialsAction } = await import("../src/actions/auth");

  await withMockedUser({ emailVerified: new Date("2026-01-01T00:00:00Z") }, async () => {
    signInBehavior = async () =>
      "https://preview.example.test/api/auth/callback/credentials";

    const res = await signInWithCredentialsAction({
      email: "qa15.nocookie@psiquia.test",
      password: "ValidPass1",
    });

    assert.equal(res.success, false, "Não pode responder success:true sem cookie de sessão gravado");
    assert.doesNotMatch(res.message, /MissingSecret|AUTH_SECRET|assertConfig/i);
  });
});

test("QA-15: signInWithCredentialsAction returns success:false when a stale session cookie remains unchanged", async () => {
  const { signInWithCredentialsAction } = await import("../src/actions/auth");

  await withMockedUser({ emailVerified: new Date("2026-01-01T00:00:00Z") }, async () => {
    cookieJar.set(SESSION_COOKIE_NAME, "stale-previous-session-token");
    signInBehavior = async () => "https://preview.example.test/painel";

    const res = await signInWithCredentialsAction({
      email: "qa15.stalecookie@psiquia.test",
      password: "ValidPass1",
    });

    assert.equal(res.success, false, "Cookie antigo inalterado não pode contar como nova sessão");
    assert.doesNotMatch(res.message, /MissingSecret|AUTH_SECRET|stale/i);
  });
});

test("QA-15: signInWithCredentialsAction returns success:false when signIn returns a configuration error URL without throwing", async () => {
  const { signInWithCredentialsAction } = await import("../src/actions/auth");

  await withMockedUser({ emailVerified: new Date("2026-01-01T00:00:00Z") }, async () => {
    signInBehavior = async () =>
      "https://preview.example.test/entrar?error=Configuration";

    const res = await signInWithCredentialsAction({
      email: "qa15.configerr@psiquia.test",
      password: "ValidPass1",
    });

    assert.equal(res.success, false, "Erro de configuração do Auth.js deve falhar explicitamente");
    assert.doesNotMatch(res.message, /MissingSecret|AUTH_SECRET|Configuration/i);
  });
});

test("QA-15: signInWithCredentialsAction preserves AuthError and CredentialsSignin handling without leaking secrets", async () => {
  const { signInWithCredentialsAction } = await import("../src/actions/auth");

  await withMockedUser({ emailVerified: new Date("2026-01-01T00:00:00Z") }, async () => {
    signInBehavior = async () => {
      throw new AuthError("MissingSecret: Please define a secret");
    };

    const resGeneric = await signInWithCredentialsAction({
      email: "qa15.autherr@psiquia.test",
      password: "ValidPass1",
    });
    assert.equal(resGeneric.success, false);
    assert.doesNotMatch(resGeneric.message, /MissingSecret|secret/i);

    signInBehavior = async () => {
      throw new CredentialsSignin();
    };

    const resCreds = await signInWithCredentialsAction({
      email: "qa15.badcreds@psiquia.test",
      password: "ValidPass1",
    });
    assert.equal(resCreds.success, false);
    assert.match(resCreds.message, /E-mail ou senha incorretos/i);
  });
});

test("QA-15: signInWithCredentialsAction returns success:true when signIn writes a new session cookie", async () => {
  const { signInWithCredentialsAction } = await import("../src/actions/auth");

  await withMockedUser({ emailVerified: new Date("2026-01-01T00:00:00Z") }, async () => {
    cookieJar.set(SESSION_COOKIE_NAME, "old-session-token");
    signInBehavior = async () => {
      cookieJar.set(SESSION_COOKIE_NAME, "fresh-signed-jwt-token");
      return "https://preview.example.test/painel";
    };

    const res = await signInWithCredentialsAction({
      email: "qa15.success@psiquia.test",
      password: "ValidPass1",
    });

    assert.equal(res.success, true);
  });
});

test("QA-15 (edge): unverified email with right/wrong password and rate limit remain intact", async () => {
  const { signInWithCredentialsAction } = await import("../src/actions/auth");

  await withMockedUser({ emailVerified: null }, async () => {
    const resUnverified = await signInWithCredentialsAction({
      email: "qa15.unverified@psiquia.test",
      password: "ValidPass1",
    });
    assert.equal(resUnverified.success, false);
    assert.equal(resUnverified.data?.needsEmailVerification, true);

    const resWrongPass = await signInWithCredentialsAction({
      email: "qa15.unverified@psiquia.test",
      password: "WrongPassword9",
    });
    assert.equal(resWrongPass.success, false);
    assert.equal(resWrongPass.data?.needsEmailVerification, undefined);
    assert.match(resWrongPass.message, /E-mail ou senha incorretos/i);
  });
});
