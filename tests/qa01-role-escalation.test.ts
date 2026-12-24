import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Module from "node:module";
import { prisma } from "@/shared/database/prisma";
import { parsePublicSignUpRole } from "@/modules/authentication/domain/professional-access";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;

// Stub Next.js request-scoped modules and `@/auth` before loading server actions so
// actions execute end-to-end against mocked Prisma edges without a Next.js HTTP server.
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
      auth: async () => mockedSession,
      signIn: async () => "",
      signOut: async () => {},
      isGoogleAuthConfigured: () => false,
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

const VALID_SIGNUP_BASE = {
  name: "Joao Silva",
  cpf: "52998224725",
  phone: "(11) 99999-8888",
  email: "qa01.test@psiquia.test",
  password: "StrongPassword1",
  confirmPassword: "StrongPassword1",
};

test("QA-01: signUpAction rejects accountType ADMIN and never persists User.role = ADMIN", async () => {
  const { signUpAction } = await import("../src/actions/auth");

  let createdRole: string | undefined;
  let createCalled = false;

  const origFindUnique = prisma.user.findUnique;
  const origCreate = prisma.user.create;
  const origEmailTokenCreate = prisma.emailVerificationToken.create;

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => null;
  (prisma.user as unknown as Record<string, unknown>).create = async (args: { data: { role?: string } }) => {
    createCalled = true;
    createdRole = args.data.role;
    return { id: "00000000-0000-4000-8000-000000000001", scheduleConfig: null };
  };
  (prisma.emailVerificationToken as unknown as Record<string, unknown>).create = async () => ({
    id: "00000000-0000-4000-8000-000000000002",
  });

  try {
    const result = await signUpAction({
      ...VALID_SIGNUP_BASE,
      accountType: "ADMIN" as unknown as "PATIENT",
    });

    assert.equal(result.success, false, "signUpAction não pode aceitar accountType='ADMIN'");
    assert.equal(createCalled, false, "prisma.user.create não deve ser chamado com accountType='ADMIN'");
    assert.notEqual(createdRole, "ADMIN", "User.role nunca pode ser gravado como ADMIN no cadastro público");
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.user as unknown as Record<string, unknown>).create = origCreate;
    (prisma.emailVerificationToken as unknown as Record<string, unknown>).create = origEmailTokenCreate;
  }
});

test("QA-01: parsePublicSignUpRole rejects ADMIN variants and unexpected types, allowing only PATIENT/PROFESSIONAL", () => {
  assert.equal(parsePublicSignUpRole(undefined), "PATIENT");
  assert.equal(parsePublicSignUpRole("PATIENT"), "PATIENT");
  assert.equal(parsePublicSignUpRole("  patient  "), "PATIENT");
  assert.equal(parsePublicSignUpRole("PROFESSIONAL"), "PROFESSIONAL");
  assert.equal(parsePublicSignUpRole("  professional\t"), "PROFESSIONAL");

  const forbidden: unknown[] = [
    "ADMIN",
    "admin",
    "Admin",
    "  ADMIN  ",
    "aDmIn\n",
    "SUPERADMIN",
    "",
    "   ",
    null,
    0,
    1,
    true,
    false,
    {},
    { role: "ADMIN" },
    { toString: () => "ADMIN" },
    ["ADMIN"],
    ["PATIENT"],
  ];

  for (const value of forbidden) {
    assert.equal(
      parsePublicSignUpRole(value),
      null,
      `parsePublicSignUpRole deve rejeitar ${JSON.stringify(value)}`,
    );
  }
});

test("QA-01: signUpAction rejects ADMIN case/whitespace variants and non-string accountType payloads", async () => {
  const { signUpAction } = await import("../src/actions/auth");

  let createCalls = 0;
  const origFindUnique = prisma.user.findUnique;
  const origCreate = prisma.user.create;

  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => null;
  (prisma.user as unknown as Record<string, unknown>).create = async () => {
    createCalls += 1;
    return { id: "00000000-0000-4000-8000-000000000001", scheduleConfig: null };
  };

  const maliciousAccountTypes: unknown[] = [
    "admin",
    "Admin",
    "  ADMIN  ",
    "SUPER_ADMIN",
    null,
    42,
    { accountType: "ADMIN" },
    ["ADMIN"],
  ];

  try {
    for (const badType of maliciousAccountTypes) {
      const res = await signUpAction({
        ...VALID_SIGNUP_BASE,
        accountType: badType as unknown as "PATIENT",
      });
      assert.equal(res.success, false, `signUpAction deve rejeitar accountType=${JSON.stringify(badType)}`);
    }
    assert.equal(createCalls, 0, "prisma.user.create nunca deve ser chamado para accountType inválido");
  } finally {
    (prisma.user as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.user as unknown as Record<string, unknown>).create = origCreate;
  }
});

test("QA-01: signUpAction ignores extra role/isAdmin fields injected in payload and persists PATIENT", async () => {
  const { signUpAction } = await import("../src/actions/auth");

  let persistedData: Record<string, unknown> | null = null;

  const origFindUnique = prisma.user.findUnique;
  const origCreate = prisma.user.create;
  const origEmailTokenCreate = prisma.emailVerificationToken.create;
  const origLog = console.log;

  console.log = () => {};
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => null;
  (prisma.user as unknown as Record<string, unknown>).create = async (args: { data: Record<string, unknown> }) => {
    persistedData = args.data;
    return { id: "00000000-0000-4000-8000-000000000003", scheduleConfig: null };
  };
  (prisma.emailVerificationToken as unknown as Record<string, unknown>).create = async () => ({
    id: "00000000-0000-4000-8000-000000000004",
  });

  try {
    const injectedPayload = {
      ...VALID_SIGNUP_BASE,
      email: "qa01.extrafields@psiquia.test",
      accountType: "PATIENT" as const,
      role: "ADMIN",
      isAdmin: true,
    };

    const res = await signUpAction(injectedPayload);
    assert.equal(res.success, true);
    assert.ok(persistedData !== null);
    assert.equal((persistedData as Record<string, unknown>).role, "PATIENT");
    assert.equal("isAdmin" in (persistedData as Record<string, unknown>), false);
  } finally {
    console.log = origLog;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.user as unknown as Record<string, unknown>).create = origCreate;
    (prisma.emailVerificationToken as unknown as Record<string, unknown>).create = origEmailTokenCreate;
  }
});

test("QA-01: adminUpdateUserRoleAction rejects non-admin caller trying to self-promote to ADMIN", async () => {
  const { adminUpdateUserRoleAction } = await import("../src/actions/admin");

  let updateCalled = false;
  const origFindUnique = prisma.user.findUnique;
  const origUpdate = prisma.user.update;

  mockedSession = {
    user: { id: "00000000-0000-4000-8000-000000000010", email: "paciente.comum@psiquia.test" },
  };
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "00000000-0000-4000-8000-000000000010",
    name: "Paciente Comum",
    email: "paciente.comum@psiquia.test",
    image: null,
    role: "PATIENT",
    scheduleConfig: null,
  });
  (prisma.user as unknown as Record<string, unknown>).update = async () => {
    updateCalled = true;
    return {};
  };

  try {
    const res = await adminUpdateUserRoleAction({
      userId: "00000000-0000-4000-8000-000000000010",
      role: "ADMIN",
    });
    assert.equal(res.success, false);
    assert.match(res.message, /administradores/i);
    assert.equal(updateCalled, false, "prisma.user.update não pode ser chamado por não-admin");
  } finally {
    mockedSession = null;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.user as unknown as Record<string, unknown>).update = origUpdate;
  }
});

test("QA-01: activateProfessionalAccountAction ignores injected role ADMIN and only writes PROFESSIONAL", async () => {
  const { activateProfessionalAccountAction } = await import("../src/actions/patient-portal");

  const validPngDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  let writtenRole: string | undefined;
  const origUserFindUnique = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const origConfigUpdate = prisma.clinicScheduleConfig.update;
  const origTransaction = prisma.$transaction;

  mockedSession = {
    user: { id: "00000000-0000-4000-8000-000000000011", email: "paciente.ativacao@psiquia.test" },
  };
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    role: "PATIENT",
    email: "paciente.ativacao@psiquia.test",
    scheduleConfig: null,
  });
  (prisma.user as unknown as Record<string, unknown>).update = (args: { data: { role?: string } }) => {
    writtenRole = args.data.role;
    return Promise.resolve({ id: "00000000-0000-4000-8000-000000000011", name: "Paciente Ativacao" });
  };
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = () =>
    Promise.resolve({ id: "00000000-0000-4000-8000-000000000012" });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = async () => ({
    id: "00000000-0000-4000-8000-000000000012",
  });
  (prisma as unknown as Record<string, unknown>).$transaction = async (ops: Promise<unknown>[]) => Promise.all(ops);

  try {
    const res = await activateProfessionalAccountAction({
      crpCode: "06/123456",
      cpf: "52998224725",
      crpDocumentDataUrl: validPngDataUrl,
      crpDocumentName: "crp.png",
      identityDocumentDataUrl: validPngDataUrl,
      identityDocumentName: "rg.png",
      role: "ADMIN",
    } as Parameters<typeof activateProfessionalAccountAction>[0]);

    assert.equal(res.success, true);
    assert.equal(writtenRole, "PROFESSIONAL");
    assert.notEqual(writtenRole, "ADMIN");
  } finally {
    mockedSession = null;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.user as unknown as Record<string, unknown>).update = origUserUpdate;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = origConfigUpdate;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
});

test("QA-01: Prisma schema default for User.role (used by Google OAuth PrismaAdapter) stays PATIENT", () => {
  const schema = fs.readFileSync(path.join(process.cwd(), "src/prisma/schema.prisma"), "utf8");
  assert.match(schema, /role\s+String\s+@default\("PATIENT"\)/);
});
