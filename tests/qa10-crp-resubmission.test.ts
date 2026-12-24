import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;
const revalidatedPaths: string[] = [];
const aiPreCheckCalls: Array<{
  userId: string;
  documentDataUrl: string;
  mimeType: string;
  submittedCrpCode: string;
  accountName: string | null;
}> = [];
let nextAiPreCheckResult: { status: "MATCH" | "MISMATCH" | "UNREADABLE" | "ERROR" | "SKIPPED"; summary: string } = {
  status: "MATCH",
  summary: "Documento novo validado pela pré-análise IA.",
};

const origLoad = (
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load;
(
  Module as unknown as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  }
)._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
  if (request === "next/headers") {
    return {
      headers: async () => new Headers({ "x-forwarded-for": "127.0.0.1" }),
      cookies: async () => ({ get: () => undefined }),
    };
  }
  if (request === "next/cache") {
    return {
      revalidatePath: (path: string) => {
        revalidatedPaths.push(path);
      },
    };
  }
  if (request === "next/navigation") {
    return {
      redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      },
    };
  }
  if (request === "server-only") {
    return {};
  }
  if (request === "react") {
    const actualReact = origLoad.call(this, request, parent, isMain) as Record<string, unknown>;
    return {
      ...actualReact,
      cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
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
  if (
    request === "@/modules/directory/infrastructure/crp-ai-check" ||
    request.endsWith("/crp-ai-check") ||
    request.endsWith("\\crp-ai-check")
  ) {
    return {
      runCrpDocumentAiPreCheck: async (input: {
        userId: string;
        documentDataUrl: string;
        mimeType: string;
        submittedCrpCode: string;
        accountName: string | null;
      }) => {
        aiPreCheckCalls.push(input);
        return nextAiPreCheckResult;
      },
      runDualCrpDocumentAiCheck: async (input: {
        userId: string;
        crpDocumentDataUrl: string;
        crpMimeType: string;
        submittedCrpCode: string;
        accountName: string | null;
      }) => {
        aiPreCheckCalls.push({
          userId: input.userId,
          documentDataUrl: input.crpDocumentDataUrl,
          mimeType: input.crpMimeType,
          submittedCrpCode: input.submittedCrpCode,
          accountName: input.accountName,
        });
        return {
          ai1: { ...nextAiPreCheckResult, model: "gemini-4-hydrogen" },
          ai2: {
            status: "NO_SIGNALS",
            summary: "Nenhum sinal de adulteração encontrado.",
            model: "claude-haiku-5-5",
          },
          consensus: nextAiPreCheckResult.status === "MATCH" ? "BOTH_OK" : "DISAGREEMENT",
        };
      },
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import { prisma } from "@/shared/database/prisma";
import {
  canAccessProfessionalWorkspace,
  canSubmitCrpVerification,
  resolveProfessionalRouteRedirect,
} from "@/modules/authentication/domain/professional-access";

const directoryActionsPromise = import("../src/actions/directory");
const adminCrpActionsPromise = import("../src/actions/admin-crp");
const professionalAccessServerPromise = import("@/modules/authentication/application/professional-access.application");

// Valid minimal magic-byte payloads (PNG and PDF)
const OLD_CRP_PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]).toString("base64")}`;
const NEW_CRP_PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.7\n%new-crp-doc\n").toString("base64")}`;
const OLD_ID_PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x05, 0x06, 0x07, 0x08,
]).toString("base64")}`;
const NEW_ID_PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.7\n%new-rg-cnh\n").toString("base64")}`;

const USER_REJECTED_ID = "00000000-0000-4000-8000-000000001001";
const USER_OTHER_REJECTED_ID = "00000000-0000-4000-8000-000000001002";
const USER_PATIENT_ID = "00000000-0000-4000-8000-000000001003";
const USER_UNSUBMITTED_ID = "00000000-0000-4000-8000-000000001004";
const USER_SUBMITTED_ID = "00000000-0000-4000-8000-000000001005";
const USER_ADMIN_ID = "00000000-0000-4000-8000-000000001006";

interface StoredConfig {
  id: string;
  userId: string;
  clinicName: string | null;
  bookingSlug: string | null;
  crpCode: string | null;
  professionalRegistry: string | null;
  professionalCpf: string | null;
  crpDocumentData: string | null;
  crpDocumentName: string | null;
  crpDocumentMimeType: string | null;
  identityDocumentData: string | null;
  identityDocumentName: string | null;
  identityDocumentMimeType: string | null;
  crpVerificationStatus: string;
  crpRejectionReason: string | null;
  crpAiCheckStatus: string | null;
  crpAiCheckSummary: string | null;
  crpSubmittedAt: Date | null;
  crpVerifiedAt: Date | null;
  directoryListed: boolean;
  stripeConnectOnboardingComplete: boolean;
  stripeConnectChargesEnabled: boolean;
  stripeConnectPayoutsEnabled: boolean;
  updated_at: Date;
}

interface StoredUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
}

const users = new Map<string, StoredUser>();
const configs = new Map<string, StoredConfig>();

function resetFixtures() {
  mockedSession = null;
  revalidatedPaths.length = 0;
  aiPreCheckCalls.length = 0;
  nextAiPreCheckResult = {
    status: "MATCH",
    summary: "Documento novo validado pela pré-análise IA.",
  };

  users.clear();
  configs.clear();

  users.set(USER_REJECTED_ID, {
    id: USER_REJECTED_ID,
    name: "Dra. Carla Rejeitada",
    email: "carla.rejeitada@example.com",
    image: null,
    role: "PROFESSIONAL",
  });
  configs.set(USER_REJECTED_ID, {
    id: "cfg-rejected-1",
    userId: USER_REJECTED_ID,
    clinicName: "Clínica Carla",
    bookingSlug: "carla-rejeitada",
    crpCode: "06/123456",
    professionalRegistry: "CRP 06/123456",
    professionalCpf: "12345678909",
    crpDocumentData: OLD_CRP_PNG,
    crpDocumentName: "crp-antigo.png",
    crpDocumentMimeType: "image/png",
    identityDocumentData: OLD_ID_PNG,
    identityDocumentName: "rg-antigo.png",
    identityDocumentMimeType: "image/png",
    crpVerificationStatus: "REJECTED",
    crpRejectionReason: "Foto do CRP ilegível.",
    crpAiCheckStatus: "UNREADABLE",
    crpAiCheckSummary: "Foto anterior ilegível.",
    crpSubmittedAt: new Date("2026-12-01T12:00:00Z"),
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-02T12:00:00Z"),
  });

  users.set(USER_OTHER_REJECTED_ID, {
    id: USER_OTHER_REJECTED_ID,
    name: "Dr. Outro Profissional",
    email: "outro.rejeitado@example.com",
    image: null,
    role: "PROFESSIONAL",
  });
  configs.set(USER_OTHER_REJECTED_ID, {
    id: "cfg-other-2",
    userId: USER_OTHER_REJECTED_ID,
    clinicName: "Clínica Outro",
    bookingSlug: null,
    crpCode: "06/654321",
    professionalRegistry: "CRP 06/654321",
    professionalCpf: "12345678909",
    crpDocumentData: OLD_CRP_PNG,
    crpDocumentName: "crp-outro.png",
    crpDocumentMimeType: "image/png",
    identityDocumentData: OLD_ID_PNG,
    identityDocumentName: "rg-outro.png",
    identityDocumentMimeType: "image/png",
    crpVerificationStatus: "REJECTED",
    crpRejectionReason: "RG vencido.",
    crpAiCheckStatus: "MISMATCH",
    crpAiCheckSummary: "Divergência.",
    crpSubmittedAt: new Date("2026-12-01T12:00:00Z"),
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-02T12:00:00Z"),
  });

  users.set(USER_PATIENT_ID, {
    id: USER_PATIENT_ID,
    name: "Paciente Comum",
    email: "paciente@example.com",
    image: null,
    role: "PATIENT",
  });

  users.set(USER_UNSUBMITTED_ID, {
    id: USER_UNSUBMITTED_ID,
    name: "Psicólogo Sem Envio",
    email: "unsubmitted@example.com",
    image: null,
    role: "PROFESSIONAL",
  });
  configs.set(USER_UNSUBMITTED_ID, {
    id: "cfg-unsubmitted-4",
    userId: USER_UNSUBMITTED_ID,
    clinicName: null,
    bookingSlug: null,
    crpCode: "06/234567",
    professionalRegistry: "CRP 06/234567",
    professionalCpf: null,
    crpDocumentData: null,
    crpDocumentName: null,
    crpDocumentMimeType: null,
    identityDocumentData: null,
    identityDocumentName: null,
    identityDocumentMimeType: null,
    crpVerificationStatus: "UNSUBMITTED",
    crpRejectionReason: null,
    crpAiCheckStatus: null,
    crpAiCheckSummary: null,
    crpSubmittedAt: null,
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-01T12:00:00Z"),
  });

  users.set(USER_SUBMITTED_ID, {
    id: USER_SUBMITTED_ID,
    name: "Psicólogo Em Análise",
    email: "submitted@example.com",
    image: null,
    role: "PROFESSIONAL",
  });
  configs.set(USER_SUBMITTED_ID, {
    id: "cfg-submitted-5",
    userId: USER_SUBMITTED_ID,
    clinicName: null,
    bookingSlug: null,
    crpCode: "06/345678",
    professionalRegistry: "CRP 06/345678",
    professionalCpf: "12345678909",
    crpDocumentData: OLD_CRP_PNG,
    crpDocumentName: "crp-em-analise.png",
    crpDocumentMimeType: "image/png",
    identityDocumentData: OLD_ID_PNG,
    identityDocumentName: "rg-em-analise.png",
    identityDocumentMimeType: "image/png",
    crpVerificationStatus: "SUBMITTED",
    crpRejectionReason: null,
    crpAiCheckStatus: "MATCH",
    crpAiCheckSummary: "Aguardando revisão.",
    crpSubmittedAt: new Date("2026-12-03T12:00:00Z"),
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-03T12:00:00Z"),
  });

  users.set(USER_ADMIN_ID, {
    id: USER_ADMIN_ID,
    name: "Admin Psiquia",
    email: "admin@example.com",
    image: null,
    role: "ADMIN",
  });
}

// Install in-memory Prisma delegates
const origUserFindUnique = prisma.user.findUnique;
const origConfigFindUnique = prisma.clinicScheduleConfig.findUnique;
const origConfigFindMany = prisma.clinicScheduleConfig.findMany;
const origConfigUpsert = prisma.clinicScheduleConfig.upsert;
const origConfigUpdate = prisma.clinicScheduleConfig.update;

function installPrismaMock() {
  (prisma.user as unknown as { findUnique: unknown }).findUnique = async (args: {
    where: { id?: string };
  }) => {
    const id = args.where.id;
    if (!id) return null;
    const u = users.get(id);
    if (!u) return null;
    const cfg = configs.get(id) ?? null;
    return {
      ...u,
      scheduleConfig: cfg
        ? {
            crpCode: cfg.crpCode,
            professionalRegistry: cfg.professionalRegistry,
            crpVerificationStatus: cfg.crpVerificationStatus,
          }
        : null,
    };
  };

  (prisma.clinicScheduleConfig as unknown as { findUnique: unknown }).findUnique = async (args: {
    where: { userId?: string; id?: string };
  }) => {
    if (args.where.userId) {
      return configs.get(args.where.userId) ?? null;
    }
    if (args.where.id) {
      for (const cfg of configs.values()) {
        if (cfg.id === args.where.id) return cfg;
      }
    }
    return null;
  };

  (prisma.clinicScheduleConfig as unknown as { findMany: unknown }).findMany = async () => {
    const out: Array<StoredConfig & { user: { name: string; email: string } }> = [];
    for (const cfg of configs.values()) {
      const u = users.get(cfg.userId);
      if (!u) continue;
      if (
        cfg.crpCode !== null ||
        ["SUBMITTED", "VERIFIED", "REJECTED"].includes(cfg.crpVerificationStatus) ||
        cfg.crpDocumentData !== null
      ) {
        out.push({
          ...cfg,
          user: { name: u.name, email: u.email },
        });
      }
    }
    return out;
  };

  (prisma.clinicScheduleConfig as unknown as { upsert: unknown }).upsert = async (args: {
    where: { userId: string };
    create: Partial<StoredConfig> & { userId: string };
    update: Partial<StoredConfig>;
  }) => {
    const existing = configs.get(args.where.userId);
    if (existing) {
      const merged: StoredConfig = {
        ...existing,
        ...args.update,
        updated_at: new Date(),
      };
      configs.set(args.where.userId, merged);
      return { id: merged.id, bookingSlug: merged.bookingSlug };
    }
    const created: StoredConfig = {
      id: `cfg-created-${args.where.userId}`,
      clinicName: null,
      bookingSlug: null,
      crpCode: null,
      professionalRegistry: null,
      professionalCpf: null,
      crpDocumentData: null,
      crpDocumentName: null,
      crpDocumentMimeType: null,
      identityDocumentData: null,
      identityDocumentName: null,
      identityDocumentMimeType: null,
      crpVerificationStatus: "UNSUBMITTED",
      crpRejectionReason: null,
      crpAiCheckStatus: null,
      crpAiCheckSummary: null,
      crpSubmittedAt: null,
      crpVerifiedAt: null,
      directoryListed: false,
      stripeConnectOnboardingComplete: false,
      stripeConnectChargesEnabled: false,
      stripeConnectPayoutsEnabled: false,
      updated_at: new Date(),
      ...args.create,
      userId: args.where.userId,
    };
    configs.set(args.where.userId, created);
    return { id: created.id, bookingSlug: created.bookingSlug };
  };

  (prisma.clinicScheduleConfig as unknown as { update: unknown }).update = async (args: {
    where: { id: string };
    data: Partial<StoredConfig>;
  }) => {
    for (const [userId, cfg] of configs.entries()) {
      if (cfg.id === args.where.id) {
        const merged: StoredConfig = { ...cfg, ...args.data, updated_at: new Date() };
        configs.set(userId, merged);
        return merged;
      }
    }
    throw new Error(`Config not found: ${args.where.id}`);
  };
}

function restorePrismaMock() {
  (prisma.user as unknown as { findUnique: unknown }).findUnique = origUserFindUnique;
  (prisma.clinicScheduleConfig as unknown as { findUnique: unknown }).findUnique = origConfigFindUnique;
  (prisma.clinicScheduleConfig as unknown as { findMany: unknown }).findMany = origConfigFindMany;
  (prisma.clinicScheduleConfig as unknown as { upsert: unknown }).upsert = origConfigUpsert;
  (prisma.clinicScheduleConfig as unknown as { update: unknown }).update = origConfigUpdate;
}

test.beforeEach(() => {
  resetFixtures();
  installPrismaMock();
});

test.after(() => {
  restorePrismaMock();
});

test("QA-10: REJECTED consegue reenviar com novo CRP; status volta para SUBMITTED, IA e fila do admin usam o arquivo novo", async () => {
  const { submitCrpVerificationAction } = await directoryActionsPromise;
  const { getAdminCrpQueueForCurrentUser } = await adminCrpActionsPromise;

  mockedSession = { user: { id: USER_REJECTED_ID, email: "carla.rejeitada@example.com" } };

  const res = await submitCrpVerificationAction({
    crpCode: "06/123456",
    documentDataUrl: NEW_CRP_PDF,
    documentName: "crp-novo-nitido.pdf",
  });

  assert.equal(res.success, true, `esperava reenvio liberado para REJECTED, recebeu: ${res.message}`);
  assert.equal(res.data?.crpVerificationStatus, "SUBMITTED");
  assert.equal(res.data?.crpDocumentName, "crp-novo-nitido.pdf");

  const updated = configs.get(USER_REJECTED_ID)!;
  assert.equal(updated.crpVerificationStatus, "SUBMITTED");
  assert.equal(updated.crpRejectionReason, null);
  assert.equal(updated.crpDocumentData, NEW_CRP_PDF);
  assert.equal(updated.crpDocumentName, "crp-novo-nitido.pdf");
  assert.equal(updated.crpDocumentMimeType, "application/pdf");
  assert.equal(updated.identityDocumentData, OLD_ID_PNG, "RG/CNH existente deve ser preservado quando não reenviado");

  // Pré-análise de IA deve ter recebido o arquivo NOVO
  assert.equal(aiPreCheckCalls.length, 1);
  assert.equal(aiPreCheckCalls[0]?.documentDataUrl, NEW_CRP_PDF);
  assert.equal(aiPreCheckCalls[0]?.mimeType, "application/pdf");
  assert.equal(updated.crpAiCheckStatus, "MATCH");
  assert.equal(updated.crpAiCheckSummary, "Documento novo validado pela pré-análise IA.");

  // Revalidação de /crp-em-analise
  assert.ok(revalidatedPaths.includes("/crp-em-analise"), "deve revalidar /crp-em-analise");

  // Outra conta REJECTED não foi tocada
  const other = configs.get(USER_OTHER_REJECTED_ID)!;
  assert.equal(other.crpVerificationStatus, "REJECTED");
  assert.equal(other.crpDocumentName, "crp-outro.png");

  // Fila do admin passa a exibir o arquivo novo e status SUBMITTED
  mockedSession = { user: { id: USER_ADMIN_ID, email: "admin@example.com" } };
  const queue = await getAdminCrpQueueForCurrentUser();
  assert.ok(Array.isArray(queue));
  const row = queue.find((item) => item.configId === "cfg-rejected-1");
  assert.ok(row, "envio deve aparecer na fila do admin");
  assert.equal(row.crpVerificationStatus, "SUBMITTED");
  assert.equal(row.crpDocumentName, "crp-novo-nitido.pdf");
  assert.equal(row.crpRejectionReason, null);
  assert.equal(row.crpAiCheckStatus, "MATCH");
});

test("QA-10: REJECTED consegue reenviar trocando apenas o RG/CNH; fila do admin usa o novo RG/CNH e status volta para SUBMITTED", async () => {
  const { submitCrpVerificationAction } = await directoryActionsPromise;
  const { getAdminCrpQueueForCurrentUser } = await adminCrpActionsPromise;

  mockedSession = { user: { id: USER_REJECTED_ID, email: "carla.rejeitada@example.com" } };

  const res = await submitCrpVerificationAction({
    crpCode: "06/123456",
    identityDocumentDataUrl: NEW_ID_PDF,
    identityDocumentName: "cnh-nova.pdf",
  });

  assert.equal(res.success, true, `esperava reenvio liberado com novo RG/CNH, recebeu: ${res.message}`);
  assert.equal(res.data?.crpVerificationStatus, "SUBMITTED");

  const updated = configs.get(USER_REJECTED_ID)!;
  assert.equal(updated.crpVerificationStatus, "SUBMITTED");
  assert.equal(updated.crpRejectionReason, null);
  assert.equal(updated.identityDocumentData, NEW_ID_PDF);
  assert.equal(updated.identityDocumentName, "cnh-nova.pdf");
  assert.equal(updated.identityDocumentMimeType, "application/pdf");
  assert.equal(updated.crpDocumentData, OLD_CRP_PNG, "CRP anterior preservado");

  // Fila do admin reflete o novo RG/CNH e status SUBMITTED
  mockedSession = { user: { id: USER_ADMIN_ID, email: "admin@example.com" } };
  const queue = await getAdminCrpQueueForCurrentUser();
  assert.ok(Array.isArray(queue));
  const row = queue.find((item) => item.configId === "cfg-rejected-1");
  assert.ok(row);
  assert.equal(row.crpVerificationStatus, "SUBMITTED");
  assert.equal(row.identityDocumentName, "cnh-nova.pdf");
  assert.equal(row.hasIdentityDocument, true);
});

test("QA-10 (C1+D1): REJECTED sem nenhum arquivo novo é negado no servidor", async () => {
  const { submitCrpVerificationAction } = await directoryActionsPromise;

  mockedSession = { user: { id: USER_REJECTED_ID, email: "carla.rejeitada@example.com" } };

  const res = await submitCrpVerificationAction({
    crpCode: "06/123456",
  });

  assert.equal(res.success, false, "não pode aceitar reenvio de REJECTED sem arquivo novo");
  assert.equal(aiPreCheckCalls.length, 0);
  const unchanged = configs.get(USER_REJECTED_ID)!;
  assert.equal(unchanged.crpVerificationStatus, "REJECTED");
  assert.equal(unchanged.crpRejectionReason, "Foto do CRP ilegível.");
});

test("QA-10 (A1): PATIENT, UNSUBMITTED, SUBMITTED e usuário sem sessão continuam negados em submitCrpVerificationAction", async () => {
  const { submitCrpVerificationAction } = await directoryActionsPromise;

  const deniedCases: Array<{
    label: string;
    session: { user?: { id?: string; email?: string } } | null;
    userId?: string;
    expectedStatus?: string;
  }> = [
    { label: "sem sessão", session: null },
    {
      label: "PATIENT",
      session: { user: { id: USER_PATIENT_ID, email: "paciente@example.com" } },
      userId: USER_PATIENT_ID,
    },
    {
      label: "UNSUBMITTED",
      session: { user: { id: USER_UNSUBMITTED_ID, email: "unsubmitted@example.com" } },
      userId: USER_UNSUBMITTED_ID,
      expectedStatus: "UNSUBMITTED",
    },
    {
      label: "SUBMITTED",
      session: { user: { id: USER_SUBMITTED_ID, email: "submitted@example.com" } },
      userId: USER_SUBMITTED_ID,
      expectedStatus: "SUBMITTED",
    },
  ];

  for (const tc of deniedCases) {
    mockedSession = tc.session;
    const res = await submitCrpVerificationAction({
      crpCode: "06/123456",
      documentDataUrl: NEW_CRP_PDF,
      documentName: "tentativa.pdf",
    });
    assert.equal(res.success, false, `${tc.label} deve ser negado em submitCrpVerificationAction`);
    if (tc.userId && tc.expectedStatus) {
      assert.equal(configs.get(tc.userId)?.crpVerificationStatus, tc.expectedStatus);
      assert.notEqual(configs.get(tc.userId)?.crpDocumentData, NEW_CRP_PDF);
    }
    if (tc.userId === USER_PATIENT_ID) {
      assert.equal(configs.has(USER_PATIENT_ID), false, "PATIENT não deve criar clinicScheduleConfig");
    }
  }
  assert.equal(aiPreCheckCalls.length, 0);
});

test("QA-10: resto do painel continua bloqueado para REJECTED", async () => {
  const { requireProfessionalActionContext } = await professionalAccessServerPromise;

  mockedSession = { user: { id: USER_REJECTED_ID, email: "carla.rejeitada@example.com" } };

  const profCheck = await requireProfessionalActionContext();
  assert.equal(profCheck.ok, false, "requireProfessionalActionContext deve continuar bloqueando REJECTED");

  const rejectedInput = {
    role: "PROFESSIONAL",
    isAdmin: false,
    crpCode: "06/123456",
    professionalRegistry: "CRP 06/123456",
    crpVerificationStatus: "REJECTED",
  };
  assert.equal(canAccessProfessionalWorkspace(rejectedInput), false);
  assert.equal(
    resolveProfessionalRouteRedirect("/painel", rejectedInput),
    "/crp-em-analise?estado=rejeitado"
  );
  assert.equal(
    resolveProfessionalRouteRedirect("/ativar-psicologo", rejectedInput),
    "/crp-em-analise?estado=rejeitado"
  );
  assert.equal(resolveProfessionalRouteRedirect("/crp-em-analise", rejectedInput), null);

  // Política pura canSubmitCrpVerification (A1)
  assert.equal(canSubmitCrpVerification(rejectedInput), true);
  assert.equal(canSubmitCrpVerification({ ...rejectedInput, crpVerificationStatus: "VERIFIED" }), true);
  assert.equal(canSubmitCrpVerification({ ...rejectedInput, crpVerificationStatus: "SUBMITTED" }), false);
  assert.equal(canSubmitCrpVerification({ ...rejectedInput, crpVerificationStatus: "UNSUBMITTED" }), false);
  assert.equal(canSubmitCrpVerification({ role: "PATIENT", isAdmin: false }), false);
  assert.equal(canSubmitCrpVerification({ role: "ADMIN", isAdmin: true }), true);
});
