import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";
import { NextRequest } from "next/server";
import { prisma } from "@/shared/database/prisma";
import {
  canAccessProfessionalWorkspace,
  explainProfessionalWorkspaceDenial,
  isCrpVerifiedForWorkspace,
  resolveProfessionalRouteRedirect,
  type GuardedProfessionalRoute,
  type ProfessionalAccessInput,
} from "@/modules/authentication/domain/professional-access";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;

// Stub Next.js request-scoped modules and `@/auth` before loading server actions/routes so
// they execute end-to-end against mocked Prisma edges without a Next.js HTTP server.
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

// Minimal valid 1x1 PNG (starts with real PNG magic bytes 89 50 4E 47 0D 0A 1A 0A).
const VALID_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

// Executable payload ("MZ..." PE header) disguised as application/pdf.
const FAKE_PDF_EXE_DATA_URL = `data:application/pdf;base64,${Buffer.from("MZ\x90\x00FAKE_EXECUTABLE_PAYLOAD").toString("base64")}`;

// Valid PNG magic header padded beyond the 2 MB limit (2 * 1024 * 1024 + 1024 bytes).
const OVERSIZED_PNG_DATA_URL = (() => {
  const buf = Buffer.alloc(2 * 1024 * 1024 + 1024, 0x41);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  return `data:image/png;base64,${buf.toString("base64")}`;
})();

test("QA-02: activateProfessionalAccountAction rejects activation without CRP and RG/CNH documents", async () => {
  const { activateProfessionalAccountAction } = await import("../src/actions/patient-portal");

  let transactionCalled = false;
  let userUpdateCalled = false;
  let configUpsertCalled = false;

  const origUserUpdate = prisma.user.update;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const origTransaction = prisma.$transaction;

  mockedSession = {
    user: { id: "00000000-0000-4000-8000-000000000201", email: "paciente.qa02@psiquia.test" },
  };
  (prisma.user as unknown as Record<string, unknown>).update = () => {
    userUpdateCalled = true;
    return Promise.resolve({ id: "00000000-0000-4000-8000-000000000201", name: "Paciente" });
  };
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = () => {
    configUpsertCalled = true;
    return Promise.resolve({ id: "00000000-0000-4000-8000-000000000202" });
  };
  (prisma as unknown as Record<string, unknown>).$transaction = async (ops: Promise<unknown>[]) => {
    transactionCalled = true;
    return Promise.all(ops);
  };

  try {
    const res = await activateProfessionalAccountAction({
      crpCode: "06/123456",
      cpf: "52998224725",
    } as Parameters<typeof activateProfessionalAccountAction>[0]);

    assert.equal(res.success, false, "activateProfessionalAccountAction não pode aprovar sem Carteira CRP e RG/CNH");
    assert.equal(transactionCalled, false, "prisma.$transaction não deve rodar sem documentos válidos");
    assert.equal(userUpdateCalled, false, "User.role não pode ser promovido a PROFESSIONAL sem documentos");
    assert.equal(configUpsertCalled, false, "ClinicScheduleConfig não deve ser gravado sem documentos");
  } finally {
    mockedSession = null;
    (prisma.user as unknown as Record<string, unknown>).update = origUserUpdate;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
});

test("QA-02: activateProfessionalAccountAction with valid documents persists crpVerificationStatus = SUBMITTED and both documents (AI pre-check optional)", async () => {
  const { activateProfessionalAccountAction } = await import("../src/actions/patient-portal");

  let capturedUpsertArgs: {
    where?: Record<string, unknown>;
    create?: Record<string, unknown>;
    update?: Record<string, unknown>;
  } | null = null;
  let capturedUserWhere: Record<string, unknown> | null = null;

  const origUserFindUnique = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const origConfigUpdate = prisma.clinicScheduleConfig.update;
  const origTransaction = prisma.$transaction;
  const origGeminiKey = process.env.GEMINI_API_KEY;
  const origGoogleKey = process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  const sessionUserId = "00000000-0000-4000-8000-000000000203";
  mockedSession = {
    user: { id: sessionUserId, email: "paciente.qa02.ok@psiquia.test" },
  };
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    role: "PATIENT",
    email: "paciente.qa02.ok@psiquia.test",
    scheduleConfig: null,
  });
  (prisma.user as unknown as Record<string, unknown>).update = (args: { where?: Record<string, unknown> }) => {
    capturedUserWhere = args.where ?? null;
    return Promise.resolve({ id: sessionUserId, name: "Maria Silva" });
  };
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = (args: {
    where?: Record<string, unknown>;
    create?: Record<string, unknown>;
    update?: Record<string, unknown>;
  }) => {
    capturedUpsertArgs = args;
    return Promise.resolve({ id: "00000000-0000-4000-8000-000000000204" });
  };
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = async () => ({
    id: "00000000-0000-4000-8000-000000000204",
  });
  (prisma as unknown as Record<string, unknown>).$transaction = async (ops: Promise<unknown>[]) =>
    Promise.all(ops);

  try {
    // Also inject a foreign userId in payload to verify documents are strictly bound to session.user.id.
    const res = await activateProfessionalAccountAction({
      crpCode: "06/123456",
      cpf: "52998224725",
      crpDocumentDataUrl: VALID_PNG_DATA_URL,
      crpDocumentName: "../../carteira-crp.png",
      identityDocumentDataUrl: VALID_PNG_DATA_URL,
      identityDocumentName: "C:\\temp\\rg-frente.png",
      userId: "00000000-0000-4000-8000-999999999999",
    } as Parameters<typeof activateProfessionalAccountAction>[0]);

    assert.equal(res.success, true, `Ativação com documentos válidos deve ter sucesso mesmo sem GEMINI_API_KEY: ${res.message}`);
    assert.equal(res.data?.crpVerificationStatus, "SUBMITTED");
    assert.deepEqual(capturedUserWhere, { id: sessionUserId });
    assert.ok(capturedUpsertArgs !== null, "clinicScheduleConfig.upsert deve ser chamado");
    const upsert = capturedUpsertArgs as {
      where?: Record<string, unknown>;
      create?: Record<string, unknown>;
      update?: Record<string, unknown>;
    };
    assert.deepEqual(upsert.where, { userId: sessionUserId });
    assert.equal(upsert.create?.userId, sessionUserId);
    assert.equal(upsert.create?.crpVerificationStatus, "SUBMITTED");
    assert.equal(upsert.update?.crpVerificationStatus, "SUBMITTED");
    assert.equal(upsert.create?.crpDocumentData, VALID_PNG_DATA_URL);
    assert.equal(upsert.create?.crpDocumentName, "carteira-crp.png");
    assert.equal(upsert.create?.crpDocumentMimeType, "image/png");
    assert.equal(upsert.create?.identityDocumentData, VALID_PNG_DATA_URL);
    assert.equal(upsert.create?.identityDocumentName, "rg-frente.png");
    assert.equal(upsert.create?.identityDocumentMimeType, "image/png");
    assert.equal(upsert.create?.directoryListed, false);
    assert.equal(upsert.update?.directoryListed, false);
    assert.ok(upsert.create?.crpSubmittedAt instanceof Date);
    assert.ok(upsert.update?.crpSubmittedAt instanceof Date);
  } finally {
    mockedSession = null;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
    if (origGoogleKey === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = origGoogleKey;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.user as unknown as Record<string, unknown>).update = origUserUpdate;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = origConfigUpdate;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
});

test("QA-02: activateProfessionalAccountAction blocks VERIFIED, SUBMITTED, REJECTED, and ADMIN accounts from being downgraded or overwritten, allowing only PATIENT and PROFESSIONAL+UNSUBMITTED", async () => {
  const { activateProfessionalAccountAction } = await import("../src/actions/patient-portal");

  const origUserFindUnique = prisma.user.findUnique;
  const origUserUpdate = prisma.user.update;
  const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
  const origConfigUpdate = prisma.clinicScheduleConfig.update;
  const origTransaction = prisma.$transaction;
  const origGeminiKey = process.env.GEMINI_API_KEY;
  const origGoogleKey = process.env.GOOGLE_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  let transactionCalls = 0;
  let currentUserMock: {
    role: string;
    email: string;
    scheduleConfig: { crpVerificationStatus: string } | null;
  } = { role: "PATIENT", email: "user@psiquia.test", scheduleConfig: null };

  mockedSession = {
    user: { id: "00000000-0000-4000-8000-000000000230", email: "user@psiquia.test" },
  };
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => currentUserMock;
  (prisma.user as unknown as Record<string, unknown>).update = () =>
    Promise.resolve({ id: "00000000-0000-4000-8000-000000000230", name: "Psico Teste" });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = () =>
    Promise.resolve({ id: "00000000-0000-4000-8000-000000000231" });
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = async () => ({
    id: "00000000-0000-4000-8000-000000000231",
  });
  (prisma as unknown as Record<string, unknown>).$transaction = async (ops: Promise<unknown>[]) => {
    transactionCalls += 1;
    return Promise.all(ops);
  };

  const validPayload = {
    crpCode: "06/123456",
    cpf: "52998224725",
    crpDocumentDataUrl: VALID_PNG_DATA_URL,
    crpDocumentName: "crp.png",
    identityDocumentDataUrl: VALID_PNG_DATA_URL,
    identityDocumentName: "rg.png",
  };

  try {
    const blockedStates: Array<{
      label: string;
      user: typeof currentUserMock;
    }> = [
      {
        label: "PROFESSIONAL VERIFIED",
        user: { role: "PROFESSIONAL", email: "psico.pro@psiquia.test", scheduleConfig: { crpVerificationStatus: "VERIFIED" } },
      },
      {
        label: "PROFESSIONAL SUBMITTED",
        user: { role: "PROFESSIONAL", email: "psico.pendente@psiquia.test", scheduleConfig: { crpVerificationStatus: "SUBMITTED" } },
      },
      {
        label: "PROFESSIONAL REJECTED",
        user: { role: "PROFESSIONAL", email: "psico.rejeitado@psiquia.test", scheduleConfig: { crpVerificationStatus: "REJECTED" } },
      },
      {
        label: "ADMIN",
        user: { role: "ADMIN", email: "admin.qa@psiquia.test", scheduleConfig: { crpVerificationStatus: "VERIFIED" } },
      },
    ];

    for (const item of blockedStates) {
      currentUserMock = item.user;
      const res = await activateProfessionalAccountAction(validPayload);
      assert.equal(res.success, false, `activateProfessionalAccountAction deve bloquear ${item.label}`);
    }
    assert.equal(transactionCalls, 0, "prisma.$transaction não deve rodar para VERIFIED/SUBMITTED/REJECTED/ADMIN");

    // PROFESSIONAL with UNSUBMITTED must still be allowed to submit documents and move to SUBMITTED.
    currentUserMock = {
      role: "PROFESSIONAL",
      email: "psico.unsubmitted@psiquia.test",
      scheduleConfig: { crpVerificationStatus: "UNSUBMITTED" },
    };
    const allowedRes = await activateProfessionalAccountAction(validPayload);
    assert.equal(allowedRes.success, true, "PROFESSIONAL com UNSUBMITTED deve poder enviar documentos");
    assert.equal(allowedRes.data?.crpVerificationStatus, "SUBMITTED");
    assert.equal(transactionCalls, 1);
  } finally {
    mockedSession = null;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
    if (origGoogleKey === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = origGoogleKey;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.user as unknown as Record<string, unknown>).update = origUserUpdate;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).upsert = origConfigUpsert;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).update = origConfigUpdate;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
});

test("QA-02: activateProfessionalAccountAction rejects forged MIME, >2MB file, single document, invalid CRP, and empty strings", async () => {
  const { activateProfessionalAccountAction } = await import("../src/actions/patient-portal");

  let transactionCalls = 0;
  const origTransaction = prisma.$transaction;
  mockedSession = {
    user: { id: "00000000-0000-4000-8000-000000000205", email: "paciente.contorno@psiquia.test" },
  };
  (prisma as unknown as Record<string, unknown>).$transaction = async (ops: Promise<unknown>[]) => {
    transactionCalls += 1;
    return Promise.all(ops);
  };

  const invalidCases: Array<{ label: string; payload: Parameters<typeof activateProfessionalAccountAction>[0] }> = [
    {
      label: "arquivo com tipo falso (MIME application/pdf, conteúdo executável MZ)",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: FAKE_PDF_EXE_DATA_URL,
        crpDocumentName: "falso.pdf",
        identityDocumentDataUrl: VALID_PNG_DATA_URL,
        identityDocumentName: "rg.png",
      },
    },
    {
      label: "identidade com tipo falso (MIME application/pdf, conteúdo executável MZ)",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: VALID_PNG_DATA_URL,
        crpDocumentName: "crp.png",
        identityDocumentDataUrl: FAKE_PDF_EXE_DATA_URL,
        identityDocumentName: "rg-falso.pdf",
      },
    },
    {
      label: "arquivo acima de 2 MB",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: OVERSIZED_PNG_DATA_URL,
        crpDocumentName: "grande.png",
        identityDocumentDataUrl: VALID_PNG_DATA_URL,
        identityDocumentName: "rg.png",
      },
    },
    {
      label: "apenas Carteira CRP sem RG/CNH",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: VALID_PNG_DATA_URL,
        crpDocumentName: "crp.png",
      },
    },
    {
      label: "apenas RG/CNH sem Carteira CRP",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        identityDocumentDataUrl: VALID_PNG_DATA_URL,
        identityDocumentName: "rg.png",
      },
    },
    {
      label: "CRP inválido (região 99)",
      payload: {
        crpCode: "99/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: VALID_PNG_DATA_URL,
        crpDocumentName: "crp.png",
        identityDocumentDataUrl: VALID_PNG_DATA_URL,
        identityDocumentName: "rg.png",
      },
    },
    {
      label: "CRP inválido (dígitos repetidos 06/111111)",
      payload: {
        crpCode: "06/111111",
        cpf: "52998224725",
        crpDocumentDataUrl: VALID_PNG_DATA_URL,
        crpDocumentName: "crp.png",
        identityDocumentDataUrl: VALID_PNG_DATA_URL,
        identityDocumentName: "rg.png",
      },
    },
    {
      label: "documentos enviados como string vazia",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: "",
        identityDocumentDataUrl: "",
      },
    },
    {
      label: "documentos enviados como espaços em branco",
      payload: {
        crpCode: "06/123456",
        cpf: "52998224725",
        crpDocumentDataUrl: "   ",
        identityDocumentDataUrl: "   ",
      },
    },
  ];

  try {
    for (const tc of invalidCases) {
      const res = await activateProfessionalAccountAction(tc.payload);
      assert.equal(res.success, false, `Deve rejeitar: ${tc.label}`);
    }
    assert.equal(transactionCalls, 0, "prisma.$transaction nunca deve ser chamado para payloads inválidos");
  } finally {
    mockedSession = null;
    (prisma as unknown as Record<string, unknown>).$transaction = origTransaction;
  }
});

test("QA-02: isCrpVerifiedForWorkspace strictly allowlists VERIFIED (case/whitespace) and rejects all other values", () => {
  // Allowed
  assert.equal(isCrpVerifiedForWorkspace("VERIFIED"), true);
  assert.equal(isCrpVerifiedForWorkspace("verified"), true);
  assert.equal(isCrpVerifiedForWorkspace("  Verified \t\n"), true);

  // Denied
  assert.equal(isCrpVerifiedForWorkspace("UNSUBMITTED"), false);
  assert.equal(isCrpVerifiedForWorkspace("SUBMITTED"), false);
  assert.equal(isCrpVerifiedForWorkspace("REJECTED"), false);
  assert.equal(isCrpVerifiedForWorkspace(null), false);
  assert.equal(isCrpVerifiedForWorkspace(undefined), false);
  assert.equal(isCrpVerifiedForWorkspace(""), false);
  assert.equal(isCrpVerifiedForWorkspace("   "), false);
  assert.equal(isCrpVerifiedForWorkspace("APPROVED"), false);
  assert.equal(isCrpVerifiedForWorkspace("PENDING"), false);
  assert.equal(isCrpVerifiedForWorkspace("UNKNOWN_STATUS"), false);

  assert.equal(
    canAccessProfessionalWorkspace({
      role: "PROFESSIONAL",
      crpCode: "06/123456",
      professionalRegistry: "CRP 06/123456",
      crpVerificationStatus: "UNSUBMITTED",
    }),
    false,
  );
  assert.equal(
    explainProfessionalWorkspaceDenial({
      role: "PROFESSIONAL",
      crpCode: "06/123456",
      professionalRegistry: "CRP 06/123456",
      crpVerificationStatus: "UNSUBMITTED",
    }),
    "CRP_UNSUBMITTED",
  );
});

test("QA-02: redirect graph across /painel, /crp-em-analise, and /ativar-psicologo has zero loops for all account states", () => {
  const routes: GuardedProfessionalRoute[] = ["/painel", "/crp-em-analise", "/ativar-psicologo"];
  const states: Array<{ name: string; input: ProfessionalAccessInput }> = [
    { name: "UNSUBMITTED", input: { role: "PROFESSIONAL", crpCode: "06/123456", crpVerificationStatus: "UNSUBMITTED" } },
    { name: "SUBMITTED", input: { role: "PROFESSIONAL", crpCode: "06/123456", crpVerificationStatus: "SUBMITTED" } },
    { name: "REJECTED", input: { role: "PROFESSIONAL", crpCode: "06/123456", crpVerificationStatus: "REJECTED" } },
    { name: "VERIFIED", input: { role: "PROFESSIONAL", crpCode: "06/123456", crpVerificationStatus: "VERIFIED" } },
    { name: "ADMIN", input: { role: "ADMIN", isAdmin: true, crpCode: null, crpVerificationStatus: null } },
    { name: "PATIENT", input: { role: "PATIENT", crpCode: null, crpVerificationStatus: null } },
  ];

  // Verify exact expected destinations for UNSUBMITTED
  assert.equal(resolveProfessionalRouteRedirect("/painel", states[0].input), "/ativar-psicologo");
  assert.equal(resolveProfessionalRouteRedirect("/crp-em-analise", states[0].input), "/ativar-psicologo");
  assert.equal(resolveProfessionalRouteRedirect("/ativar-psicologo", states[0].input), null);

  for (const state of states) {
    for (const startRoute of routes) {
      const target = resolveProfessionalRouteRedirect(startRoute, state.input);
      if (!target) continue;

      const targetPath = target.split("?")[0] as GuardedProfessionalRoute;
      if (routes.includes(targetPath)) {
        const secondHop = resolveProfessionalRouteRedirect(targetPath, state.input);
        assert.equal(
          secondHop,
          null,
          `Loop/multi-hop detectado para estado=${state.name}: ${startRoute} -> ${target} -> ${secondHop}`,
        );
      }
    }
  }
});

test("QA-02: /api/documents/[documentId]/pdf guard returns 403 for REJECTED and UNSUBMITTED, and allows VERIFIED past the CRP check", async () => {
  const { GET } = await import("../src/app/api/documents/[documentId]/pdf/route");

  const origUserFindUnique = prisma.user.findUnique;
  const origSubFindUnique = prisma.subscription.findUnique;
  const origDocFindFirst = prisma.clinicalDocument.findFirst;
  const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;

  let currentCrpStatus = "UNSUBMITTED";
  const userId = "00000000-0000-4000-8000-000000000210";
  const docId = "00000000-0000-4000-8000-000000000211";

  mockedSession = { user: { id: userId, email: "psico.pdf@psiquia.test" } };
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    role: "PROFESSIONAL",
    email: "psico.pdf@psiquia.test",
    cpf: "52998224725",
  });
  (prisma.subscription as unknown as Record<string, unknown>).findUnique = async () => ({
    plan: "PRO",
    status: "ACTIVE",
    currentPeriodEnd: new Date(Date.now() + 86_400_000),
  });
  (prisma.clinicalDocument as unknown as Record<string, unknown>).findFirst = async () => null;
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = async () => ({
    crpCode: "06/123456",
    professionalRegistry: "CRP 06/123456",
    crpVerificationStatus: currentCrpStatus,
  });

  try {
    const req = new NextRequest(`http://localhost/api/documents/${docId}/pdf`);
    const ctx = { params: Promise.resolve({ documentId: docId }) };

    currentCrpStatus = "UNSUBMITTED";
    const unsubmittedRes = await GET(req, ctx);
    assert.equal(unsubmittedRes.status, 403, "UNSUBMITTED deve receber 403 no endpoint de PDF");

    currentCrpStatus = "REJECTED";
    const rejectedRes = await GET(req, ctx);
    assert.equal(rejectedRes.status, 403, "REJECTED deve receber 403 no endpoint de PDF");

    currentCrpStatus = "VERIFIED";
    const verifiedRes = await GET(req, ctx);
    // Passes CRP guard and Pro guard, reaching the document lookup (404 because mock doc is null).
    assert.equal(verifiedRes.status, 404, "VERIFIED deve passar pelo guard de CRP (chegando à busca do documento)");
  } finally {
    mockedSession = null;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.subscription as unknown as Record<string, unknown>).findUnique = origSubFindUnique;
    (prisma.clinicalDocument as unknown as Record<string, unknown>).findFirst = origDocFindFirst;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findUnique = origConfigFindUnique;
  }
});

test("QA-02: admin Users table keeps psico.pendente (SUBMITTED) labeled as PROFESSIONAL", async () => {
  const { getAdminHubDataForCurrentUser } = await import("../src/actions/admin");

  const origUserFindUnique = prisma.user.findUnique;
  const origUserFindMany = prisma.user.findMany;
  const origApptCount = prisma.appointment.count;
  const origConfigFindMany = prisma.clinicScheduleConfig.findMany;
  const origLeadFindMany = prisma.acquisitionLead.findMany;
  const origWaFindMany = prisma.whatsAppReminderLog.findMany;
  const origGoogleFindMany = prisma.googleCalendarIntegration.findMany;
  const origAiFindMany = prisma.aiUsageLog.findMany;

  mockedSession = {
    user: { id: "00000000-0000-4000-8000-000000000220", email: "admin.qa@psiquia.test" },
  };
  (prisma.user as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "00000000-0000-4000-8000-000000000220",
    name: "Admin QA",
    email: "admin.qa@psiquia.test",
    image: null,
    role: "ADMIN",
    scheduleConfig: { crpCode: "06/100001", professionalRegistry: "CRP 06/100001", crpVerificationStatus: "VERIFIED" },
  });
  (prisma.user as unknown as Record<string, unknown>).findMany = async () => [
    {
      id: "00000000-0000-4000-8000-000000000221",
      name: "Dr. Rafael Pendente QA",
      email: "psico.pendente@psiquia.test",
      role: "PROFESSIONAL",
      created_at: new Date("2026-12-10T12:00:00Z"),
      subscription: null,
      scheduleConfig: {
        crpCode: "06/500005",
        professionalRegistry: "CRP 06/500005",
        crpVerificationStatus: "SUBMITTED",
        directoryListed: false,
        bookingSlug: "dr-rafael-pendente-qa",
      },
      _count: { appointments: 0, patients: 0 },
    },
  ];
  (prisma.appointment as unknown as Record<string, unknown>).count = async () => 0;
  (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.acquisitionLead as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.whatsAppReminderLog as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.aiUsageLog as unknown as Record<string, unknown>).findMany = async () => [];

  try {
    const hub = await getAdminHubDataForCurrentUser();
    assert.ok(hub !== null, "Admin deve carregar o hub");
    const row = hub.users.find((u) => u.email === "psico.pendente@psiquia.test");
    assert.ok(row, "psico.pendente@psiquia.test deve aparecer na tabela do admin");
    assert.equal(row.role, "PROFESSIONAL", "psico.pendente (SUBMITTED) deve continuar rotulada como Psicólogo (PROFESSIONAL)");
    assert.equal(row.crpVerificationStatus, "SUBMITTED");
  } finally {
    mockedSession = null;
    (prisma.user as unknown as Record<string, unknown>).findUnique = origUserFindUnique;
    (prisma.user as unknown as Record<string, unknown>).findMany = origUserFindMany;
    (prisma.appointment as unknown as Record<string, unknown>).count = origApptCount;
    (prisma.clinicScheduleConfig as unknown as Record<string, unknown>).findMany = origConfigFindMany;
    (prisma.acquisitionLead as unknown as Record<string, unknown>).findMany = origLeadFindMany;
    (prisma.whatsAppReminderLog as unknown as Record<string, unknown>).findMany = origWaFindMany;
    (prisma.googleCalendarIntegration as unknown as Record<string, unknown>).findMany = origGoogleFindMany;
    (prisma.aiUsageLog as unknown as Record<string, unknown>).findMany = origAiFindMany;
  }
});
