import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

type Loader = { _load: (request: string, parent: unknown, isMain: boolean) => unknown };
type JwtCallback = (params: {
  token: Record<string, unknown>;
  user?: { id: string; sessionVersion: number };
}) => Promise<Record<string, unknown> | null>;

let jwt: JwtCallback | undefined;

const loader = Module as unknown as Loader;
const originalLoad = loader._load;
loader._load = function (request, parent, isMain) {
  if (request === "next-auth") {
    return {
      __esModule: true,
      default: (config: { callbacks: { jwt: JwtCallback } }) => {
        jwt = config.callbacks.jwt;
        return { handlers: {}, auth: async () => null, signIn: async () => "", signOut: async () => {} };
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function refreshWithDatabaseVersion(databaseVersion: number) {
  const { prisma } = await import("@/shared/database/prisma");
  Object.defineProperty(prisma, "user", {
    value: { findUnique: async () => ({ sessionVersion: databaseVersion }) },
    configurable: true,
  });
  await import("@/auth");
  assert.ok(jwt, "callback jwt nao capturado");
  const token = await jwt({ token: {}, user: { id: "u1", sessionVersion: 1 } });
  assert.ok(token);
  return jwt({ token });
}

test("token stays valid while sessionVersion matches", async () => {
  assert.ok(await refreshWithDatabaseVersion(1));
});

test("token is rejected after sessionVersion is bumped", async () => {
  assert.equal(await refreshWithDatabaseVersion(2), null);
});
