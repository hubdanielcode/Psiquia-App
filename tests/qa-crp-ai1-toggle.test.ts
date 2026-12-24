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
import * as geminiEnv from "@/shared/config/ai/gemini";
import * as crpValidation from "@/modules/directory/domain/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/modules/directory/infrastructure/crp-ai-check";

const adminCrpActionsPromise = import("../src/actions/admin-crp");

const VALID_CRP_PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]).toString("base64")}`;
const VALID_ID_PDF = `data:application/pdf;base64,${Buffer.from("%PDF-1.7\n%rg-doc\n").toString("base64")}`;

const ADMIN_ID = "00000000-0000-4000-8000-000000009701";
const PROF_ID = "00000000-0000-4000-8000-000000009702";
const CONFIG_ID = "00000000-0000-4000-8000-000000009802";

async function withAiFlags(
  ai1: string | undefined,
  ai2: string | undefined,
  fn: () => Promise<void> | void
) {
  const prev1 = process.env.CRP_AI1_ENABLED;
  const prev2 = process.env.CRP_AI2_ENABLED;
  if (ai1 === undefined) delete process.env.CRP_AI1_ENABLED;
  else process.env.CRP_AI1_ENABLED = ai1;
  if (ai2 === undefined) delete process.env.CRP_AI2_ENABLED;
  else process.env.CRP_AI2_ENABLED = ai2;
  try {
    await fn();
  } finally {
    if (prev1 === undefined) delete process.env.CRP_AI1_ENABLED;
    else process.env.CRP_AI1_ENABLED = prev1;
    if (prev2 === undefined) delete process.env.CRP_AI2_ENABLED;
    else process.env.CRP_AI2_ENABLED = prev2;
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
  cfpDocumentsChecked: boolean | null;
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
    crpAiCheckStatus: "DISABLED",
    crpAiCheckSummary: "IA 1 desativada",
    crpAiCheck1Model: null,
    crpAiCheck2Status: "DISABLED",
    crpAiCheck2Summary: "IA 2 desativada",
    crpAiCheck2Model: null,
    crpAiConsensusStatus: "NO_AI",
    cfpCheckStatus: null,
    cfpNameMatches: null,
    cfpDocumentsChecked: null,
    cfpCheckedAt: null,
    cfpCheckedByUserId: null,
    crpSubmittedAt: new Date("2026-12-21T20:40:00.000Z"),
    crpVerifiedAt: null,
    directoryListed: false,
    stripeConnectOnboardingComplete: false,
    stripeConnectChargesEnabled: false,
    stripeConnectPayoutsEnabled: false,
    updated_at: new Date("2026-12-21T20:40:00.000Z"),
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

test("1. isCrpAi1Enabled so desativa quando CRP_AI1_ENABLED='false' e mantem ativo em qualquer outro valor ou ausente", async () => {
  const fn = (geminiEnv as unknown as { isCrpAi1Enabled?: () => boolean }).isCrpAi1Enabled;
  assert.equal(typeof fn, "function", "isCrpAi1Enabled deve existir em src/shared/config/ai/gemini.ts");

  await withAiFlags("false", undefined, () => {
    assert.equal(fn!(), false);
  });
  await withAiFlags(" FALSE ", undefined, () => {
    assert.equal(fn!(), false);
  });
  for (const val of [undefined, "", "true", "1", "0", "no", "off", "qualquer"]) {
    await withAiFlags(val, undefined, () => {
      assert.equal(fn!(), true, `CRP_AI1_ENABLED=${String(val)} deve manter IA 1 obrigatoria`);
    });
  }
});

test("2. Com ambas as IAs desligadas, nenhuma IA e chamada e o envio fica marcado 'Sem análise de IA'", async () => {
  await withAiFlags("false", "false", async () => {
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
          return { status: "MATCH", summary: "Nao deveria rodar", model: "gemini-4-hydrogen" };
        },
        runAi2: async () => {
          ai2Called = true;
          return { status: "NO_SIGNALS", summary: "Nao deveria rodar", model: "claude-haiku-5-5" };
        },
      }
    );

    assert.equal(ai1Called, false, "IA 1 NAO pode ser chamada quando CRP_AI1_ENABLED='false'");
    assert.equal(ai2Called, false, "IA 2 NAO pode ser chamada quando CRP_AI2_ENABLED='false'");
    assert.equal(result.ai1.status, "DISABLED");
    assert.equal(result.ai2.status, "DISABLED");
    assert.equal(result.consensus, "NO_AI");
    assert.equal(crpValidation.formatCrpAiConsensusStatusLabel("NO_AI"), "Sem análise de IA");
    assert.equal(crpValidation.formatCrpAiCheckStatusLabel("DISABLED"), "IA 1 desativada");
  });
});

test("3. Com ambas desligadas, vai direto para a fila do Admin e servidor exige documentos conferidos + CFP ativo + nome conferido", async () => {
  await withAiFlags("false", "false", async () => {
    setupMockDb();
    const {
      getAdminCrpQueueForCurrentUser,
      recordCfpManualCheckAction,
      reviewCrpVerificationAction,
    } = await adminCrpActionsPromise;

    const queue = await getAdminCrpQueueForCurrentUser();
    assert.equal(queue?.[0].bothAiChecksComplete, true, "Com ambas desligadas, vai direto para a fila de decisao");
    assert.equal(queue?.[0].hasCrpDocument, true, "Admin pode abrir o CRP");
    assert.equal(queue?.[0].hasIdentityDocument, true, "Admin pode abrir o RG/CNH");

    // Registrar CFP ativo + nome confere, mas SEM confirmar conferencia dos documentos -> servidor bloqueia aprovacao
    const checkWithoutDocs = await (
      recordCfpManualCheckAction as unknown as (input: {
        configId: string;
        cfpCheckStatus: "ACTIVE" | "OTHER_STATUS" | "NOT_FOUND";
        cfpNameMatches: boolean;
        cfpDocumentsChecked?: boolean;
      }) => Promise<{ success: boolean; message: string }>
    )({
      configId: CONFIG_ID,
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
      cfpDocumentsChecked: false,
    });
    assert.equal(checkWithoutDocs.success, true);

    const blockedWithoutDocs = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(
      blockedWithoutDocs.success,
      false,
      "Servidor deve bloquear aprovacao sem confirmar conferencia manual dos documentos"
    );

    // Agora confirma documentos + CFP ativo + nome confere -> grava quem/quando e aprova
    const checkWithDocs = await (
      recordCfpManualCheckAction as unknown as (input: {
        configId: string;
        cfpCheckStatus: "ACTIVE" | "OTHER_STATUS" | "NOT_FOUND";
        cfpNameMatches: boolean;
        cfpDocumentsChecked?: boolean;
      }) => Promise<{ success: boolean; message: string }>
    )({
      configId: CONFIG_ID,
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
      cfpDocumentsChecked: true,
    });
    assert.equal(checkWithDocs.success, true);
    assert.equal(storedConfig.cfpDocumentsChecked, true);
    assert.equal(storedConfig.cfpCheckedByUserId, ADMIN_ID);
    assert.ok(storedConfig.cfpCheckedAt instanceof Date);

    const approved = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(approved.success, true);
    assert.equal(storedConfig.crpVerificationStatus, "VERIFIED");
  });
});

test("4. Com flags ausentes, registro 'NO_AI' / 'DISABLED' continua bloqueado no servidor (ambas as IAs obrigatorias)", async () => {
  await withAiFlags(undefined, undefined, async () => {
    setupMockDb({
      cfpCheckStatus: "ACTIVE",
      cfpNameMatches: true,
      cfpDocumentsChecked: true,
    });

    const { getAdminCrpQueueForCurrentUser, reviewCrpVerificationAction } =
      await adminCrpActionsPromise;

    const queue = await getAdminCrpQueueForCurrentUser();
    assert.equal(queue?.[0].bothAiChecksComplete, false);

    const blocked = await reviewCrpVerificationAction({
      configId: CONFIG_ID,
      decision: "VERIFIED",
    });
    assert.equal(blocked.success, false);
  });
});
