import test from "node:test";
import assert from "node:assert/strict";
import Module from "node:module";

let mockedSession: { user?: { id?: string; email?: string } } | null = null;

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
    return { revalidatePath: () => {} };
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
import * as anthropicEnv from "@/shared/config/ai/anthropic";
import * as crpValidation from "@/modules/directory/domain/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/modules/directory/infrastructure/crp-ai-check";

const adminCrpActionsPromise = import("../src/actions/admin-crp");

const VALID_CRP_PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]).toString("base64")}`;
const VALID_ID_PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.7\n%rg-doc\n").toString("base64")}`;

const ADMIN_ID = "00000000-0000-4000-8000-000000009501";
const PROF_ID = "00000000-0000-4000-8000-000000009502";
const CONFIG_ID = "00000000-0000-4000-8000-000000009602";

async function withCrpAi2Env(value: string | undefined, fn: () => Promise<void> | void) {
  const prev = process.env.CRP_AI2_ENABLED;
  if (value === undefined) delete process.env.CRP_AI2_ENABLED;
  else process.env.CRP_AI2_ENABLED = value;
  try {
    await fn();
  } finally {
    if (prev === undefined) delete process.env.CRP_AI2_ENABLED;
    else process.env.CRP_AI2_ENABLED = prev;
  }
}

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

let storedConfig: StoredConfig;

function setupMockDb(overrides?: Partial<StoredConfig>) {
  mockedSession = { user: { id: ADMIN_ID, email: "admin@psiquia.test" } };
  storedConfig = {
    id: CONFIG_ID,
    userId: PROF_ID,
    clinicName: "Clínica Teste",
    bookingSlug: "dra-teste",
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
    crpAiCheck2Status: "DISABLED",
    crpAiCheck2Summary: "IA 2 desativada",
    crpAiCheck2Model: null,
    crpAiConsensusStatus: "AI1_ONLY_OK",
    cfpCheckStatus: null,
    cfpNameMatches: null,
    cfpCheckedAt: null,
    cfpCheckedByUserId: null,
    crpSubmittedAt: new Date("2026-12-21T20:00:00.000Z"),
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-21T20:00:00.000Z"),
    ...overrides,
  };

  const userDelegate = prisma.user as unknown as Record<string, unknown>;
  const configDelegate = prisma.clinicScheduleConfig as unknown as Record<string, unknown>;

  userDelegate.findUnique = async (args: { where: { id?: string } }) => {
    if (args.where.id === ADMIN_ID) {
      return {
        id: ADMIN_ID,
        name: "Admin QA",
        email: "admin@psiquia.test",
        image: null,
        role: "ADMIN",
        scheduleConfig: null,
      };
    }
    if (args.where.id === PROF_ID) {
      return {
        id: PROF_ID,
        name: "Dra. Helena Campos",
        email: "helena@psiquia.test",
        image: null,
        role: "PROFESSIONAL",
        scheduleConfig: storedConfig,
      };
    }
    return null;
  };

  configDelegate.findUnique = async (args: { where: { id?: string } }) => {
    if (args.where.id !== CONFIG_ID) return null;
    return {
      ...storedConfig,
      user: { name: "Dra. Helena Campos", email: "helena@psiquia.test" },
      cfpCheckedByUser: storedConfig.cfpCheckedByUserId
        ? { name: "Admin QA", email: "admin@psiquia.test" }
        : null,
    };
  };

  configDelegate.findMany = async () => [
    {
      ...storedConfig,
      user: { name: "Dra. Helena Campos", email: "helena@psiquia.test" },
      cfpCheckedByUser: storedConfig.cfpCheckedByUserId
        ? { name: "Admin QA", email: "admin@psiquia.test" }
        : null,
    },
  ];

  configDelegate.update = async (args: { data: Record<string, unknown> }) => {
    storedConfig = { ...storedConfig, ...args.data, updated_at: new Date() } as StoredConfig;
    return storedConfig;
  };
}

test("1. isCrpAi2Enabled so desativa quando CRP_AI2_ENABLED='false' e mantem ativo em qualquer outro valor ou ausente", async () => {
  const fn = (anthropicEnv as unknown as { isCrpAi2Enabled?: () => boolean }).isCrpAi2Enabled;
  assert.equal(typeof fn, "function", "isCrpAi2Enabled deve existir em src/shared/config/ai/anthropic.ts");

  await withCrpAi2Env("false", () => {
    assert.equal(fn!(), false);
  });
  await withCrpAi2Env(" FALSE ", () => {
    assert.equal(fn!(), false);
  });
  for (const val of [undefined, "", "true", "1", "0", "no", "off", "qualquer"]) {
    await withCrpAi2Env(val, () => {
      assert.equal(fn!(), true, `CRP_AI2_ENABLED=${String(val)} deve manter IA 2 obrigatoria`);
    });
  }
});

test("2. Com CRP_AI2_ENABLED='false', IA 2 nao e chamada, fica DISABLED com rotulo 'IA 2 desativada' e nunca como aprovada", async () => {
  await withCrpAi2Env("false", async () => {
    let ai1Called = false;
    let ai2Called = false;

    const result = await runDualCrpDocumentAiCheck(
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
          ai1Called = true;
          return { status: "MATCH", summary: "CRP e RG compatíveis.", model: "gemini-4-hydrogen" };
        },
        runAi2: async () => {
          ai2Called = true;
          return { status: "NO_SIGNALS", summary: "Não deveria rodar.", model: "claude-haiku-5-5" };
        },
      }
    );

    assert.equal(ai1Called, true, "IA 1 deve executar normalmente");
    assert.equal(ai2Called, false, "IA 2 NAO pode ser chamada quando CRP_AI2_ENABLED='false'");
    assert.equal(result.ai2.status, "DISABLED");
    assert.equal(result.ai2.model ?? null, null);
    assert.notEqual(result.consensus, "BOTH_OK", "Consenso nunca pode fingir que ambas as IAs aprovaram");
    assert.equal(crpValidation.formatCrpAiFraudStatusLabel("DISABLED"), "IA 2 desativada");
  });
});

test("3. Com CRP_AI2_ENABLED='false': falha na IA 1 bloqueia fila/aprovacao; IA 1 concluida exige CFP no servidor", async () => {
  await withCrpAi2Env("false", async () => {
    const {
      getAdminCrpQueueForCurrentUser,
      recordCfpManualCheckAction,
      reviewCrpVerificationAction,
    } = await adminCrpActionsPromise;

    // 3a. IA 1 falhou -> vai para aba de falha (bothAiChecksComplete === false) e servidor bloqueia aprovacao
    setupMockDb({
      crpAiCheckStatus: "ERROR",
      crpAiCheck2Status: "DISABLED",
      crpAiConsensusStatus: "FAILED",
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
    });

    const queueFailed = await getAdminCrpQueueForCurrentUser();
    assert.equal(queueFailed?.[0].bothAiChecksComplete, false, "Falha na IA 1 deve ir para aba de falha");

    const blockedOnAi1Error = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(blockedOnAi1Error.success, false, "Falha na IA 1 deve bloquear aprovacao no servidor");

    // 3b. IA 1 concluida + IA 2 DISABLED, mas SEM conferencia CFP -> servidor bloqueia aprovacao
    setupMockDb({
      crpAiCheckStatus: "MATCH",
      crpAiCheck2Status: "DISABLED",
      crpAiConsensusStatus: "AI1_ONLY_OK",
      cfpCheckStatus: null,
      cfpNameMatches: null,
    });

    const queueReady = await getAdminCrpQueueForCurrentUser();
    assert.equal(queueReady?.[0].bothAiChecksComplete, true, "Com IA 1 concluida e IA 2 desativada, entra na fila de decisao");

    const blockedNoCfp = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(blockedNoCfp.success, false, "Conferencia no CFP continua obrigatoria no servidor");

    // 3c. Admin registra CFP ACTIVE + nome confere -> servidor aprova
    const cfpRes = await recordCfpManualCheckAction({
      configId: CONFIG_ID,
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
    });
    assert.equal(cfpRes.success, true);

    const approveRes = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(approveRes.success, true);
    assert.equal(storedConfig.crpVerificationStatus, "VERIFIED");
  });
});

test("4. Quando CRP_AI2_ENABLED esta ausente ou diferente de 'false', IA 2 DISABLED continua bloqueando aprovacao", async () => {
  await withCrpAi2Env(undefined, async () => {
    setupMockDb({
      crpAiCheckStatus: "MATCH",
      crpAiCheck2Status: "DISABLED",
      crpAiConsensusStatus: "AI1_ONLY_OK",
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
    });

    const { getAdminCrpQueueForCurrentUser, reviewCrpVerificationAction } =
      await adminCrpActionsPromise;

    const queue = await getAdminCrpQueueForCurrentUser();
    assert.equal(queue?.[0].bothAiChecksComplete, false, "Sem CRP_AI2_ENABLED='false', IA 2 volta a ser obrigatoria");

    const blocked = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(blocked.success, false, "Servidor deve exigir IA 2 quando CRP_AI2_ENABLED nao e 'false'");
  });
});
