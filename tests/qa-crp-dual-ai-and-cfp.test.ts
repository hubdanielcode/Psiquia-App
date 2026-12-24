import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Module from "node:module";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;
const revalidatedPaths: string[] = [];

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
  return origLoad.call(this, request, parent, isMain);
};

import { prisma } from "@/shared/database/prisma";
import { getServerAnthropicApiKey } from "@/shared/config/ai/anthropic";
import * as crpValidation from "@/modules/directory/domain/crp-validation";
import * as crpAiCheck from "@/modules/directory/infrastructure/crp-ai-check";

const adminCrpActionsPromise = import("../src/actions/admin-crp");
const directoryActionsPromise = import("../src/actions/directory");
const adminActionsPromise = import("../src/actions/admin");

const VALID_CRP_PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]).toString("base64")}`;
const VALID_ID_PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.7\n%rg-doc\n").toString("base64")}`;

const ADMIN_ID = "00000000-0000-4000-8000-000000009001";
const PROF_ID = "00000000-0000-4000-8000-000000009002";
const CONFIG_ID = "00000000-0000-4000-8000-000000009102";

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
  crpAiCheck1Model: string | null;
  crpAiCheck2Status: string | null;
  crpAiCheck2Summary: string | null;
  crpAiCheck2Model: string | null;
  crpAiConsensusStatus: string | null;
  cfpCheckStatus: string | null;
  cfpNameMatches: boolean | null;
  cfpCheckedAt: Date | null;
  cfpCheckedByUserId: string | null;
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

function seedFixtures(overrides?: Partial<StoredConfig>) {
  mockedSession = { user: { id: ADMIN_ID, email: "admin@psiquia.test" } };
  revalidatedPaths.length = 0;
  users.clear();
  configs.clear();

  users.set(ADMIN_ID, {
    id: ADMIN_ID,
    name: "Admin QA",
    email: "admin@psiquia.test",
    image: null,
    role: "ADMIN",
  });
  users.set(PROF_ID, {
    id: PROF_ID,
    name: "Dra. Helena Campos",
    email: "helena@psiquia.test",
    image: null,
    role: "PROFESSIONAL",
  });

  configs.set(PROF_ID, {
    id: CONFIG_ID,
    userId: PROF_ID,
    clinicName: "Clínica Helena",
    bookingSlug: "dra-helena",
    crpCode: "06/123456",
    professionalRegistry: "CRP 06/123456",
    professionalCpf: "12345678901",
    crpDocumentData: VALID_CRP_PNG,
    crpDocumentName: "crp.png",
    crpDocumentMimeType: "image/png",
    identityDocumentData: VALID_ID_PDF,
    identityDocumentName: "rg.pdf",
    identityDocumentMimeType: "application/pdf",
    crpVerificationStatus: "SUBMITTED",
    crpRejectionReason: null,
    crpAiCheckStatus: "MATCH",
    crpAiCheckSummary: "IA 1 ok",
    crpAiCheck1Model: "gemini-4-hydrogen",
    crpAiCheck2Status: "NO_SIGNALS",
    crpAiCheck2Summary: "Nenhum sinal de adulteração encontrado.",
    crpAiCheck2Model: "claude-haiku-5-5",
    crpAiConsensusStatus: "BOTH_OK",
    cfpCheckStatus: null,
    cfpNameMatches: null,
    cfpCheckedAt: null,
    cfpCheckedByUserId: null,
    crpSubmittedAt: new Date("2026-12-21T15:00:00.000Z"),
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-21T15:00:00.000Z"),
    ...overrides,
  });
}

function patchPrismaMock() {
  const userDelegate = prisma.user as unknown as Record<string, unknown>;
  const configDelegate = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;
  const prismaRecord = prisma as unknown as Record<string, unknown>;

  userDelegate.findUnique = async (args: { where: { id?: string } }) => {
    const u = args.where.id ? users.get(args.where.id) : undefined;
    if (!u) return null;
    const cfg = configs.get(u.id) ?? null;
    return { ...u, scheduleConfig: cfg };
  };

  userDelegate.update = async (args: { where: { id: string }; data: Record<string, unknown> }) => {
    const u = users.get(args.where.id);
    if (!u) throw new Error("User not found");
    const next = { ...u, ...args.data } as StoredUser;
    users.set(u.id, next);
    return next;
  };

  configDelegate.findUnique = async (args: { where: { id?: string; userId?: string } }) => {
    const cfg = args.where.userId
      ? configs.get(args.where.userId)
      : Array.from(configs.values()).find((c) => c.id === args.where.id);
    if (!cfg) return null;
    const owner = users.get(cfg.userId);
    const checker = cfg.cfpCheckedByUserId ? users.get(cfg.cfpCheckedByUserId) ?? null : null;
    return {
      ...cfg,
      user: owner ? { name: owner.name, email: owner.email, role: owner.role } : undefined,
      cfpCheckedByUser: checker ? { id: checker.id, name: checker.name, email: checker.email } : null,
    };
  };

  configDelegate.findMany = async () => {
    return Array.from(configs.values()).map((cfg) => {
      const owner = users.get(cfg.userId)!;
      const checker = cfg.cfpCheckedByUserId ? users.get(cfg.cfpCheckedByUserId) ?? null : null;
      return {
        ...cfg,
        user: { name: owner.name, email: owner.email },
        cfpCheckedByUser: checker ? { id: checker.id, name: checker.name, email: checker.email } : null,
      };
    });
  };

  configDelegate.update = async (args: { where: { id?: string; userId?: string }; data: Record<string, unknown> }) => {
    const cfg = args.where.userId
      ? configs.get(args.where.userId)
      : Array.from(configs.values()).find((c) => c.id === args.where.id);
    if (!cfg) throw new Error("Config not found");
    const next = { ...cfg, ...args.data, updated_at: new Date() } as StoredConfig;
    configs.set(cfg.userId, next);
    return next;
  };

  configDelegate.upsert = async (args: {
    where: { userId: string };
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }) => {
    const existing = configs.get(args.where.userId);
    const next = existing
      ? ({ ...existing, ...args.update, updated_at: new Date() } as StoredConfig)
      : ({ id: CONFIG_ID, ...args.create, updated_at: new Date() } as StoredConfig);
    configs.set(args.where.userId, next);
    return next;
  };

  prismaRecord.$transaction = async (arg: unknown) => {
    if (typeof arg === "function") {
      return (arg as (tx: unknown) => Promise<unknown>)(prisma);
    }
    if (Array.isArray(arg)) {
      return Promise.all(arg);
    }
    return arg;
  };
}

test("1. getCrpRegionInfo extrai regiao e numero sem prefixo para busca no CFP", () => {
  const fn = (crpValidation as unknown as {
    getCrpRegionInfo?: (code: string) => { regionCode: string; registrationNumber: string; ufLabel: string; label: string } | null;
  }).getCrpRegionInfo;
  assert.equal(typeof fn, "function", "getCrpRegionInfo deve existir em src/modules/directory/domain/crp-validation.ts");
  const info = fn!("06/123456");
  assert.deepEqual(info, {
    regionCode: "06",
    registrationNumber: "123456",
    ufLabel: "SP",
    label: "CRP-06 (SP)",
  });
});

test("2. IA 1 (Gemini) -> IA 2 (Claude) executam em sequencia lendo CRP e RG/CNH e geram consenso", async () => {
  const runDual = (crpAiCheck as unknown as {
    runDualCrpDocumentAiCheck?: (
      params: {
        userId?: string | null;
        crpDocumentDataUrl: string;
        crpMimeType: "image/png" | "image/jpeg" | "image/webp" | "application/pdf";
        identityDocumentDataUrl: string | null;
        identityMimeType: "image/png" | "image/jpeg" | "image/webp" | "application/pdf" | null;
        submittedCrpCode: string;
        accountName: string | null;
      },
      deps?: {
        runAi1?: () => Promise<{ status: string; summary: string; model: string | null }>;
        runAi2?: () => Promise<{ status: string; summary: string; model: string | null }>;
      }
    ) => Promise<{
      ai1: { status: string; summary: string; model: string | null };
      ai2: { status: string; summary: string; model: string | null };
      consensus: string;
    }>;
  }).runDualCrpDocumentAiCheck;

  assert.equal(typeof runDual, "function", "runDualCrpDocumentAiCheck deve existir em src/modules/directory/infrastructure/crp-ai-check.ts");

  const order: string[] = [];
  const res = await runDual!(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      runAi1: async () => {
        order.push("AI1_GEMINI");
        return { status: "MATCH", summary: "CRP e RG parecem legítimos.", model: "gemini-4-hydrogen" };
      },
      runAi2: async () => {
        order.push("AI2_CLAUDE");
        return {
          status: "NO_SIGNALS",
          summary: "Nenhum sinal de adulteração encontrado. Atenção: não significa autêntico.",
          model: "claude-haiku-5-5",
        };
      },
    }
  );

  assert.deepEqual(order, ["AI1_GEMINI", "AI2_CLAUDE"], "IA 2 deve rodar após IA 1 em sequência");
  assert.equal(res.ai1.status, "MATCH");
  assert.equal(res.ai2.status, "NO_SIGNALS");
  assert.equal(res.consensus, "BOTH_OK");
});

test("3. Servidor bloqueia aprovacao sem as duas IAs concluidas ou sem CFP ativo + nome conferido", async () => {
  seedFixtures({
    crpAiCheckStatus: "MATCH",
    crpAiCheck2Status: "ERROR",
    crpAiConsensusStatus: "FAILED",
    cfpCheckStatus: "ACTIVE",
    cfpNameMatches: true,
  });
  patchPrismaMock();

  const { reviewCrpVerificationAction } = await adminCrpActionsPromise;

  const blockedAi2 = await reviewCrpVerificationAction({
    configId: CONFIG_ID,
    decision: "VERIFIED",
  });
  assert.equal(blockedAi2.success, false, "Não pode aprovar quando IA 2 falhou");

  const blockedRejectBeforeAi2 = await reviewCrpVerificationAction({
    configId: CONFIG_ID,
    decision: "REJECTED",
    rejectionReason: "Tentativa antes das duas IAs",
  });
  assert.equal(blockedRejectBeforeAi2.success, false, "Não pode recusar antes das duas IAs terminarem");

  // Agora com as duas IAs concluídas, mas sem conferência do CFP
  seedFixtures({
    crpAiCheckStatus: "MATCH",
    crpAiCheck2Status: "NO_SIGNALS",
    crpAiConsensusStatus: "BOTH_OK",
    cfpCheckStatus: null,
    cfpNameMatches: null,
  });
  const blockedNoCfp = await reviewCrpVerificationAction({
    configId: CONFIG_ID,
    decision: "VERIFIED",
  });
  assert.equal(blockedNoCfp.success, false, "Não pode aprovar sem conferência manual do CFP");

  // Com CFP OTHER_STATUS -> bloqueado aprovar, mas permitido recusar
  seedFixtures({
    crpAiCheckStatus: "MATCH",
    crpAiCheck2Status: "NO_SIGNALS",
    crpAiConsensusStatus: "BOTH_OK",
    cfpCheckStatus: "OTHER_STATUS",
    cfpNameMatches: true,
  });
  const blockedOtherStatus = await reviewCrpVerificationAction({
    configId: CONFIG_ID,
    decision: "VERIFIED",
  });
  assert.equal(blockedOtherStatus.success, false, "Não pode aprovar se CFP não está ACTIVE");

  const allowedReject = await reviewCrpVerificationAction({
    configId: CONFIG_ID,
    decision: "REJECTED",
    rejectionReason: "Registro suspenso no Cadastro Nacional do CFP.",
  });
  assert.equal(allowedReject.success, true, "Recusa deve ser permitida após as duas IAs");
});

test("4. Admin registra conferencia CFP (quem e quando) e servidor aprova quando tudo esta cumprido", async () => {
  seedFixtures({
    crpAiCheckStatus: "MATCH",
    crpAiCheck2Status: "NO_SIGNALS",
    crpAiConsensusStatus: "BOTH_OK",
    cfpCheckStatus: null,
    cfpNameMatches: null,
  });
  patchPrismaMock();

  const adminCrp = (await adminCrpActionsPromise) as unknown as {
    recordCfpManualCheckAction?: (input: {
      configId: string;
      cfpCheckStatus: "ACTIVE" | "OTHER_STATUS" | "NOT_FOUND";
      cfpNameMatches: boolean;
    }) => Promise<{ success: boolean; message: string }>;
    reviewCrpVerificationAction: (input: {
      configId: string;
      decision: "VERIFIED" | "REJECTED";
      rejectionReason?: string | null;
    }) => Promise<{ success: boolean; message: string }>;
  };

  assert.equal(typeof adminCrp.recordCfpManualCheckAction, "function", "recordCfpManualCheckAction deve existir");

  const checkRes = await adminCrp.recordCfpManualCheckAction!({
    configId: CONFIG_ID,
    cfpCheckStatus: "ACTIVE",
    cfpNameMatches: true,
  });
  assert.equal(checkRes.success, true);

  const savedAfterCheck = configs.get(PROF_ID)!;
  assert.equal(savedAfterCheck.cfpCheckStatus, "ACTIVE");
  assert.equal(savedAfterCheck.cfpNameMatches, true);
  assert.equal(savedAfterCheck.cfpCheckedByUserId, ADMIN_ID);
  assert.ok(savedAfterCheck.cfpCheckedAt instanceof Date);

  const approveRes = await adminCrp.reviewCrpVerificationAction({
    configId: CONFIG_ID,
    decision: "VERIFIED",
  });
  assert.equal(approveRes.success, true);
  assert.equal(configs.get(PROF_ID)!.crpVerificationStatus, "VERIFIED");
});

test("5. Reenvio apaga conferencia anterior do CFP e resultados anteriores das IAs", async () => {
  seedFixtures({
    crpVerificationStatus: "REJECTED",
    crpRejectionReason: "Foto borrada",
    cfpCheckStatus: "NOT_FOUND",
    cfpNameMatches: false,
    cfpCheckedAt: new Date("2026-12-20T12:00:00.000Z"),
    cfpCheckedByUserId: ADMIN_ID,
    crpAiCheckStatus: "MISMATCH",
    crpAiCheck2Status: "SUSPICIOUS",
    crpAiConsensusStatus: "BOTH_ALERT",
  });
  mockedSession = { user: { id: PROF_ID, email: "helena@psiquia.test" } };
  patchPrismaMock();

  const { submitCrpVerificationAction } = await directoryActionsPromise;
  const res = await submitCrpVerificationAction({
    crpCode: "06/123456",
    documentDataUrl: VALID_CRP_PNG,
    documentName: "crp-novo.png",
    identityDocumentDataUrl: VALID_ID_PDF,
    identityDocumentName: "rg-novo.pdf",
  });

  assert.equal(res.success, true);
  const updated = configs.get(PROF_ID)!;
  assert.equal(updated.cfpCheckStatus, null, "Reenvio deve apagar cfpCheckStatus anterior");
  assert.equal(updated.cfpNameMatches, null, "Reenvio deve apagar cfpNameMatches anterior");
  assert.equal(updated.cfpCheckedAt, null, "Reenvio deve apagar cfpCheckedAt anterior");
  assert.equal(updated.cfpCheckedByUserId, null, "Reenvio deve apagar cfpCheckedByUserId anterior");
});

test("6. adminUpdateUserRoleAction nao permite trocar CRP de conta ja VERIFIED mantendo VERIFIED", async () => {
  seedFixtures({
    crpVerificationStatus: "VERIFIED",
    crpCode: "06/123456",
    cfpCheckStatus: "ACTIVE",
    cfpNameMatches: true,
    cfpCheckedByUserId: ADMIN_ID,
    cfpCheckedAt: new Date("2026-12-20T12:00:00.000Z"),
  });
  mockedSession = { user: { id: ADMIN_ID, email: "admin@psiquia.test" } };
  patchPrismaMock();

  const { adminUpdateUserRoleAction } = await adminActionsPromise;
  const res = await adminUpdateUserRoleAction({
    userId: PROF_ID,
    role: "PROFESSIONAL",
    crpCode: "05/654321",
  });

  assert.equal(res.success, false, "Trocar CRP de conta VERIFIED sem fluxo das 2 IAs + CFP deve ser bloqueado");
  assert.match(res.message, /verificada|duas validações de IA/i);
  assert.equal(configs.get(PROF_ID)!.crpCode, "06/123456");
});

test("7. Isolamento de testes: runCrpClaudeTamperingCheck nunca chama fetch mesmo com ANTHROPIC_API_KEY em memoria", async () => {
  const origKey = process.env.ANTHROPIC_API_KEY;
  const origFetch = globalThis.fetch;
  let fetchCalled = false;

  process.env.ANTHROPIC_API_KEY = "sk-ant-fake-in-memory-test-key";
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("fetch nao pode ser chamado em testes");
  }) as unknown as typeof fetch;

  try {
    const res = await crpAiCheck.runCrpClaudeTamperingCheck({
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    });
    assert.equal(fetchCalled, false, "IA 2 (Claude) nao pode chamar fetch em testes");
    assert.equal(res.status, "SKIPPED");
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = origKey;
  }
});

test("8. Isolamento de testes: getServerAnthropicApiKey nunca le .env do disco e test-setup.cjs limpa ANTHROPIC_API_KEY", () => {
  const origKey = process.env.ANTHROPIC_API_KEY;
  const origCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "psiquia-anthropic-isolation-"));

  try {
    fs.writeFileSync(
      path.join(tmpDir, ".env"),
      "ANTHROPIC_API_KEY=sk-ant-fake-from-dotenv-file\n",
      "utf8"
    );
    delete process.env.ANTHROPIC_API_KEY;
    process.chdir(tmpDir);

    assert.equal(
      getServerAnthropicApiKey(),
      null,
      "getServerAnthropicApiKey nunca pode ler .env do disco durante testes"
    );
  } finally {
    process.chdir(origCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (origKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = origKey;
  }

  const setupSrc = fs.readFileSync(path.join(process.cwd(), "test-setup.cjs"), "utf8");
  assert.ok(
    setupSrc.includes("delete process.env.ANTHROPIC_API_KEY"),
    "test-setup.cjs deve limpar ANTHROPIC_API_KEY do ambiente antes dos testes"
  );
});

test("9. IA 2 (Claude) codigo real com fetch simulado: sem sinais, com sinais, malformada, erro HTTP, sem chave e timeout", async () => {
  const aiUsageDelegate = prisma.aiUsageLog as unknown as Record<string, unknown>;
  aiUsageDelegate.create = async () => ({ id: "mock-log-id" });

  // 9a. Sem sinais (NO_SIGNALS) — valida URL, headers, modelo e ambos os anexos (CRP + RG)
  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  const noSignals = await crpAiCheck.runCrpClaudeTamperingCheck(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    },
    {
      apiKeyOverride: "sk-ant-mock-only",
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(url);
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  tamperingDetected: false,
                  documentsReadable: true,
                  findings: [],
                  confidence: "high",
                  notes: "Sem artefatos visuais evidentes.",
                }),
              },
            ],
            usage: { input_tokens: 1200, output_tokens: 90 },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }) as typeof fetch,
    }
  );

  assert.equal(capturedUrl, "https://api.anthropic.com/v1/messages");
  assert.equal(capturedHeaders["x-api-key"], "sk-ant-mock-only");
  assert.equal(capturedHeaders["anthropic-version"], "2023-06-01");
  assert.equal(capturedBody.model, "claude-haiku-5-5");
  const messages = capturedBody.messages as Array<{ content: Array<{ type: string; source?: { media_type?: string } }> }>;
  assert.equal(messages[0].content[0].type, "image");
  assert.equal(messages[0].content[0].source?.media_type, "image/png");
  assert.equal(messages[0].content[1].type, "document");
  assert.equal(messages[0].content[1].source?.media_type, "application/pdf");
  assert.equal(noSignals.status, "NO_SIGNALS");
  assert.match(noSignals.summary, /não significa que o documento é autêntico/i);

  // 9b. Com sinais de adulteração (SUSPICIOUS)
  const suspicious = await crpAiCheck.runCrpClaudeTamperingCheck(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    },
    {
      apiKeyOverride: "sk-ant-mock-only",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  tamperingDetected: true,
                  documentsReadable: true,
                  findings: ["Fonte diferente sobre o número do CRP", "Recorte irregular na foto"],
                  confidence: "high",
                  notes: "Possível edição digital no número.",
                }),
              },
            ],
          }),
          { status: 200 }
        )) as typeof fetch,
    }
  );
  assert.equal(suspicious.status, "SUSPICIOUS");
  assert.match(suspicious.summary, /Fonte diferente sobre o número do CRP/);

  // 9c. Resposta malformada (JSON inválido) -> ERROR
  const malformed = await crpAiCheck.runCrpClaudeTamperingCheck(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    },
    {
      apiKeyOverride: "sk-ant-mock-only",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ content: [{ type: "text", text: "nao-e-json-valido{{{" }] }),
          { status: 200 }
        )) as typeof fetch,
    }
  );
  assert.equal(malformed.status, "ERROR");

  // 9d. Erro HTTP 500 -> ERROR
  const httpErr = await crpAiCheck.runCrpClaudeTamperingCheck(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    },
    {
      apiKeyOverride: "sk-ant-mock-only",
      fetchImpl: (async () => new Response("Internal Error", { status: 500 })) as typeof fetch,
    }
  );
  assert.equal(httpErr.status, "ERROR");
  assert.match(httpErr.summary, /HTTP 500/);

  // 9e. Falta de chave -> SKIPPED sem chamar fetch
  let fetchCalledWithoutKey = false;
  const noKey = await crpAiCheck.runCrpClaudeTamperingCheck(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    },
    {
      apiKeyOverride: null,
      fetchImpl: (async () => {
        fetchCalledWithoutKey = true;
        return new Response("", { status: 200 });
      }) as typeof fetch,
    }
  );
  assert.equal(fetchCalledWithoutKey, false);
  assert.equal(noKey.status, "SKIPPED");

  // 9f. Tempo esgotado (AbortError / TimeoutError) -> ERROR
  const timedOut = await crpAiCheck.runCrpClaudeTamperingCheck(
    {
      userId: PROF_ID,
      crpDocumentDataUrl: VALID_CRP_PNG,
      crpMimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
    },
    {
      apiKeyOverride: "sk-ant-mock-only",
      timeoutMs: 50,
      fetchImpl: (async () => {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      }) as typeof fetch,
    }
  );
  assert.equal(timedOut.status, "ERROR");

  // Prova de que SKIPPED, ERROR (HTTP/malformada/timeout) nunca contam como concluídas e bloqueiam aprovação
  for (const incompleteStatus of [noKey.status, malformed.status, httpErr.status, timedOut.status]) {
    assert.equal(crpValidation.areBothCrpAiChecksComplete("MATCH", incompleteStatus), false);
    assert.equal(crpValidation.computeCrpAiConsensus("MATCH", incompleteStatus), "FAILED");

    seedFixtures({
      crpAiCheckStatus: "MATCH",
      crpAiCheck2Status: incompleteStatus,
      crpAiConsensusStatus: "FAILED",
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
    });
    patchPrismaMock();
    const { reviewCrpVerificationAction } = await adminCrpActionsPromise;
    const blocked = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(blocked.success, false, `Servidor deve bloquear aprovação quando IA 2 = ${incompleteStatus}`);
  }
});

test("10. IA 1 (Gemini) codigo real com borda simulada: MATCH, MISMATCH, malformada, erro HTTP, sem chave e timeout", async () => {
  const aiUsageDelegate = prisma.aiUsageLog as unknown as Record<string, unknown>;
  aiUsageDelegate.create = async () => ({ id: "mock-log-id" });

  // 10a. MATCH enviando CRP (imagem) + RG/CNH (PDF)
  let capturedInputBlocks: Array<{ type: string; mime_type?: string }> = [];
  const matchRes = await crpAiCheck.runCrpDocumentAiPreCheck(
    {
      userId: PROF_ID,
      documentDataUrl: VALID_CRP_PNG,
      mimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      apiKeyOverride: "gemini-mock-only",
      createInteraction: async (req) => {
        assert.equal(req.store, false);
        capturedInputBlocks = req.input.map((b) => ({
          type: b.type,
          mime_type: "mime_type" in b ? b.mime_type : undefined,
        }));
        return {
          output_text: JSON.stringify({
            isOfficialCrpDocument: true,
            extractedCrpCode: "06/123456",
            extractedName: "Helena Campos",
            isOfficialIdentityDocument: true,
            extractedIdentityName: "Helena Campos",
            confidence: "high",
            notes: "CRP e RG compatíveis.",
          }),
        };
      },
    }
  );
  assert.equal(matchRes.status, "MATCH");
  assert.equal(capturedInputBlocks[1].type, "image");
  assert.equal(capturedInputBlocks[1].mime_type, "image/png");
  assert.equal(capturedInputBlocks[2].type, "document");
  assert.equal(capturedInputBlocks[2].mime_type, "application/pdf");

  // 10b. MISMATCH quando nome do RG/CNH diverge
  const mismatchRes = await crpAiCheck.runCrpDocumentAiPreCheck(
    {
      userId: PROF_ID,
      documentDataUrl: VALID_CRP_PNG,
      mimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      apiKeyOverride: "gemini-mock-only",
      createInteraction: async () => ({
        output_text: JSON.stringify({
          isOfficialCrpDocument: true,
          extractedCrpCode: "06/123456",
          extractedName: "Helena Campos",
          isOfficialIdentityDocument: true,
          extractedIdentityName: "Carlos Eduardo Silva",
          confidence: "high",
          notes: "Nome no RG não coincide.",
        }),
      }),
    }
  );
  assert.equal(mismatchRes.status, "MISMATCH");

  // 10c. Resposta malformada -> ERROR
  const malformedRes = await crpAiCheck.runCrpDocumentAiPreCheck(
    {
      userId: PROF_ID,
      documentDataUrl: VALID_CRP_PNG,
      mimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      apiKeyOverride: "gemini-mock-only",
      createInteraction: async () => ({ output_text: "{invalido" }),
    }
  );
  assert.equal(malformedRes.status, "ERROR");

  // 10d. Erro HTTP 503 em todos os modelos candidatos -> ERROR
  const httpErrRes = await crpAiCheck.runCrpDocumentAiPreCheck(
    {
      userId: PROF_ID,
      documentDataUrl: VALID_CRP_PNG,
      mimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      apiKeyOverride: "gemini-mock-only",
      createInteraction: async () => {
        const err = new Error("503 high demand") as Error & { status: number };
        err.status = 503;
        throw err;
      },
    }
  );
  assert.equal(httpErrRes.status, "ERROR");

  // 10e. Falta de chave -> SKIPPED sem chamar createInteraction
  let sdkCalledWithoutKey = false;
  const noKeyRes = await crpAiCheck.runCrpDocumentAiPreCheck(
    {
      userId: PROF_ID,
      documentDataUrl: VALID_CRP_PNG,
      mimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      apiKeyOverride: null,
      createInteraction: async () => {
        sdkCalledWithoutKey = true;
        return { output_text: "" };
      },
    }
  );
  assert.equal(sdkCalledWithoutKey, false);
  assert.equal(noKeyRes.status, "SKIPPED");

  // 10f. Timeout -> ERROR
  const timeoutRes = await crpAiCheck.runCrpDocumentAiPreCheck(
    {
      userId: PROF_ID,
      documentDataUrl: VALID_CRP_PNG,
      mimeType: "image/png",
      identityDocumentDataUrl: VALID_ID_PDF,
      identityMimeType: "application/pdf",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Helena Campos",
    },
    {
      apiKeyOverride: "gemini-mock-only",
      createInteraction: async () => {
        throw new Error("Request timeout aborted");
      },
    }
  );
  assert.equal(timeoutRes.status, "ERROR");

  // Prova de que SKIPPED / ERROR na IA 1 bloqueiam aprovação no servidor
  for (const incompleteStatus of [noKeyRes.status, malformedRes.status, httpErrRes.status, timeoutRes.status]) {
    assert.equal(crpValidation.areBothCrpAiChecksComplete(incompleteStatus, "NO_SIGNALS"), false);
    assert.equal(crpValidation.computeCrpAiConsensus(incompleteStatus, "NO_SIGNALS"), "FAILED");

    seedFixtures({
      crpAiCheckStatus: incompleteStatus,
      crpAiCheck2Status: "NO_SIGNALS",
      crpAiConsensusStatus: "FAILED",
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
    });
    patchPrismaMock();
    const { reviewCrpVerificationAction } = await adminCrpActionsPromise;
    const blocked = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(blocked.success, false, `Servidor deve bloquear aprovação quando IA 1 = ${incompleteStatus}`);
  }
});
