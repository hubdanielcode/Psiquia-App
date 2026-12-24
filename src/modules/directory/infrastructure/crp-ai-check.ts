import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getServerGeminiApiKey, isCrpAi1Enabled, isTestRuntime } from "@/shared/config/ai/gemini";
import {
  ANTHROPIC_API_VERSION,
  getServerAnthropicApiKey,
  getServerAnthropicCrpModel,
  isCrpAi2Enabled,
} from "@/shared/config/ai/anthropic";
import { getGeminiCandidateModels, isTransientGeminiError } from "@/modules/assistant/application/copilot-engine";
import {
  computeCrpAiConsensus,
  evaluateCrpAiCheckResult,
  evaluateCrpFraudAiResult,
  type CrpAiCheckStatus,
  type CrpAiConsensusStatus,
  type CrpAiFraudCheckStatus,
  type CrpDocumentMimeType,
} from "@/modules/directory/domain/crp-validation";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { recordAiUsageLog } from "@/modules/assistant/infrastructure/ai-usage-logger";

/** Wall-clock budget for IA 1 (Gemini) covering candidate models. */
const CRP_AI_TOTAL_BUDGET_MS = 12_000;
/** Per-attempt budget for IA 1 (Gemini). */
const CRP_AI_ATTEMPT_TIMEOUT_MS = 7_500;
/** Timeout budget for IA 2 (Claude). */
const CRP_AI2_TIMEOUT_MS = 12_000;

const crpAiResponseSchema = z.object({
  isOfficialCrpDocument: z.boolean(),
  extractedCrpCode: z.string().nullable(),
  extractedName: z.string().nullable(),
  isOfficialIdentityDocument: z.boolean().nullable().optional(),
  extractedIdentityName: z.string().nullable().optional(),
  confidence: z.enum(["high", "medium", "low"]),
  notes: z.string(),
});

const crpFraudResponseSchema = z.object({
  tamperingDetected: z.boolean(),
  documentsReadable: z.boolean(),
  findings: z.array(z.string()).default([]),
  confidence: z.enum(["high", "medium", "low"]),
  notes: z.string(),
});

const CRP_AI1_JSON_SCHEMA = {
  type: "object",
  properties: {
    isOfficialCrpDocument: {
      type: "boolean",
      description:
        "True only if the first file clearly looks like an official Brazilian CRP (Conselho Regional de Psicologia) professional ID card or official CRP certificate/declaration.",
    },
    extractedCrpCode: {
      type: ["string", "null"],
      description:
        "The CRP registration number read from the CRP document in XX/NNNNN format (e.g. 06/123456), or null if unreadable or absent.",
    },
    extractedName: {
      type: ["string", "null"],
      description:
        "The psychologist full name read from the CRP document, or null if unreadable or absent.",
    },
    isOfficialIdentityDocument: {
      type: ["boolean", "null"],
      description:
        "If an identity document (RG/CNH) is attached, true only if it clearly looks like an official Brazilian RG or CNH; null if not provided.",
    },
    extractedIdentityName: {
      type: ["string", "null"],
      description:
        "If an identity document (RG/CNH) is attached, the full name read from it, or null if unreadable or not provided.",
    },
    confidence: {
      type: "string",
      enum: ["high", "medium", "low"],
    },
    notes: {
      type: "string",
      description:
        "One short sentence in PT-BR summarizing what was observed in the documents (no sensitive numbers beyond the CRP).",
    },
  },
  required: [
    "isOfficialCrpDocument",
    "extractedCrpCode",
    "extractedName",
    "confidence",
    "notes",
  ],
} as const;

export interface RunCrpAiPreCheckResult {
  status: CrpAiCheckStatus;
  summary: string;
  model?: string | null;
}

export interface RunCrpFraudAiCheckResult {
  status: CrpAiFraudCheckStatus;
  summary: string;
  model?: string | null;
}

export interface RunDualCrpAiCheckResult {
  ai1: RunCrpAiPreCheckResult;
  ai2: RunCrpFraudAiCheckResult;
  consensus: CrpAiConsensusStatus;
}

function extractBase64Payload(dataUrl: string): string | null {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx < 0) return null;
  const payload = dataUrl.slice(commaIdx + 1).trim();
  return payload.length > 0 ? payload : null;
}

function buildGeminiMediaBlock(base64Data: string, mimeType: CrpDocumentMimeType) {
  return mimeType === "application/pdf"
    ? ({
        type: "document",
        data: base64Data,
        mime_type: "application/pdf",
      } as const)
    : ({
        type: "image",
        data: base64Data,
        mime_type: mimeType,
      } as const);
}

function buildAnthropicMediaBlock(base64Data: string, mimeType: CrpDocumentMimeType) {
  return mimeType === "application/pdf"
    ? ({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: base64Data,
        },
      } as const)
    : ({
        type: "image",
        source: {
          type: "base64",
          media_type: mimeType,
          data: base64Data,
        },
      } as const);
}

export interface GeminiInteractionCreateFn {
  (
    request: {
      model: string;
      system_instruction: string;
      input: Array<
        | { type: "text"; text: string }
        | { type: "document"; data: string; mime_type: "application/pdf" }
        | { type: "image"; data: string; mime_type: Exclude<CrpDocumentMimeType, "application/pdf"> }
      >;
      store: boolean;
      response_format: {
        type: "text";
        mime_type: "application/json";
        schema: typeof CRP_AI1_JSON_SCHEMA;
      };
      generation_config: {
        max_output_tokens: number;
        thinking_level: "low";
      };
    },
    options: {
      timeout_ms: number;
      retries: { strategy: "none" };
    }
  ): Promise<{
    output_text?: string | null;
    usage?: {
      total_input_tokens?: number | null;
      total_output_tokens?: number | null;
      total_thought_tokens?: number | null;
      total_cached_tokens?: number | null;
      total_tokens?: number | null;
    } | null;
  }>;
}

export interface CrpGeminiBoundaryDeps {
  createInteraction?: GeminiInteractionCreateFn;
  apiKeyOverride?: string | null;
}

export interface CrpClaudeBoundaryDeps {
  fetchImpl?: typeof fetch;
  apiKeyOverride?: string | null;
  timeoutMs?: number;
}

/**
 * IA 1 (Gemini): checks format, validity, CRP number, full names, and whether the CRP
 * and optional RG/CNH documents APPEAR legitimate. Never auto-approves.
 */
export async function runCrpDocumentAiPreCheck(
  params: {
    userId?: string | null;
    documentDataUrl: string;
    mimeType: CrpDocumentMimeType;
    identityDocumentDataUrl?: string | null;
    identityMimeType?: CrpDocumentMimeType | null;
    submittedCrpCode: string;
    accountName: string | null | undefined;
  },
  deps?: CrpGeminiBoundaryDeps
): Promise<RunCrpAiPreCheckResult> {
  if (isTestRuntime() && !deps?.createInteraction) {
    return {
      status: "SKIPPED",
      summary: "Pré-análise por IA 1 (Gemini) desabilitada em ambiente de teste.",
      model: null,
    };
  }

  const apiKey =
    deps && "apiKeyOverride" in deps
      ? (deps.apiKeyOverride?.trim() || null)
      : getServerGeminiApiKey();
  if (!apiKey) {
    return {
      status: "SKIPPED",
      summary: "IA 1 (Gemini) indisponível (GEMINI_API_KEY não configurada). Reexecute após configurar.",
      model: null,
    };
  }

  const crpBase64 = extractBase64Payload(params.documentDataUrl);
  if (!crpBase64) {
    return {
      status: "ERROR",
      summary: "Não foi possível decodificar o anexo do CRP para análise pela IA 1 (Gemini).",
      model: null,
    };
  }

  const identityBase64 =
    params.identityDocumentDataUrl && params.identityMimeType
      ? extractBase64Payload(params.identityDocumentDataUrl)
      : null;

  const systemInstruction = [
    "Você é a IA 1 de auditoria cadastral do Psiquia (formato, validade, dados e nomes).",
    "Analise o primeiro anexo (Carteira de Identidade Profissional ou declaração oficial do CRP) e, quando presente, o segundo anexo (RG ou CNH brasileiro).",
    "Extraia exclusivamente: se o CRP aparenta ser oficial, o número do CRP no formato XX/NNNNN, o nome completo no CRP, se o RG/CNH aparenta ser oficial e o nome completo no RG/CNH.",
    "Nunca invente dados que não estejam visíveis. Se estiver borrado, cortado ou ilegível, retorne null nos campos ilegíveis e confidence='low'.",
    "Responda estritamente no JSON especificado, com notes em Português do Brasil sem incluir CPF ou número de RG.",
  ].join("\n");

  const inputBlocks: Array<
    | { type: "text"; text: string }
    | ReturnType<typeof buildGeminiMediaBlock>
  > = [
    {
      type: "text",
      text: identityBase64
        ? "Anexo 1: documento do CRP. Anexo 2: documento de identidade (RG/CNH). Extraia os dados de ambos e informe se aparentam ser documentos oficiais legítimos."
        : "Extraia o número do CRP, o nome do profissional e informe se este anexo parece ser um documento oficial do CRP.",
    },
    buildGeminiMediaBlock(crpBase64, params.mimeType),
  ];

  if (identityBase64 && params.identityMimeType) {
    inputBlocks.push(buildGeminiMediaBlock(identityBase64, params.identityMimeType));
  }

  try {
    const createInteraction: GeminiInteractionCreateFn =
      deps?.createInteraction ??
      (() => {
        const ai = new GoogleGenAI({ apiKey });
        return (req, opts) => ai.interactions.create(req, opts);
      })();
    const candidateModels = getGeminiCandidateModels(process.env.GEMINI_MODEL);
    let rawText = "";
    let usedModel: string | null = null;
    const budgetDeadline = Date.now() + CRP_AI_TOTAL_BUDGET_MS;

    for (const candidateModel of candidateModels) {
      const remainingMs = budgetDeadline - Date.now();
      if (remainingMs < 1_500) {
        break;
      }
      const startedAt = Date.now();
      try {
        const interaction = await createInteraction(
          {
            model: candidateModel,
            system_instruction: systemInstruction,
            input: inputBlocks,
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: CRP_AI1_JSON_SCHEMA,
            },
            generation_config: {
              max_output_tokens: 512,
              thinking_level: "low",
            },
          },
          {
            timeout_ms: Math.min(CRP_AI_ATTEMPT_TIMEOUT_MS, remainingMs),
            retries: { strategy: "none" },
          }
        );

        const latencyMs = Date.now() - startedAt;
        const text = interaction.output_text?.trim() ?? "";
        console.info(
          `[crp-ai1-gemini] model=${candidateModel} ok=${Boolean(text)} latencyMs=${latencyMs}`
        );

        await recordAiUsageLog({
          userId: params.userId ?? null,
          feature: "CRP_CHECK",
          model: candidateModel,
          usage: interaction.usage,
          latencyMs,
          success: Boolean(text),
          errorCode: text ? null : "EMPTY_RESPONSE",
        });

        if (text) {
          rawText = text;
          usedModel = candidateModel;
          break;
        }
      } catch (modelError) {
        const latencyMs = Date.now() - startedAt;
        const isTransient = isTransientGeminiError(modelError);
        const status =
          (typeof modelError === "object" && modelError !== null
            ? ((modelError as { status?: unknown; statusCode?: unknown }).status ??
              (modelError as { statusCode?: unknown }).statusCode)
            : null) ?? "?";
        console.warn(
          `[crp-ai1-gemini] model=${candidateModel} failed status=${String(status)} transient=${isTransient} latencyMs=${latencyMs}`
        );

        await recordAiUsageLog({
          userId: params.userId ?? null,
          feature: "CRP_CHECK",
          model: candidateModel,
          usage: undefined,
          latencyMs,
          success: false,
          errorCode: isTransient ? "TRANSIENT_ERROR" : "GEMINI_ERROR",
        });

        if (!isTransient) {
          throw modelError;
        }
      }
    }

    if (!rawText) {
      return {
        status: "ERROR",
        summary:
          "A IA 1 (Gemini) não retornou análise desta vez (limite de uso ou instabilidade). Reexecute a validação antes de decidir.",
        model: usedModel,
      };
    }

    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = crpAiResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return {
        status: "ERROR",
        summary: "Resposta inesperada da IA 1 (Gemini). Reexecute a validação antes de decidir.",
        model: usedModel,
      };
    }

    const evaluated = evaluateCrpAiCheckResult(
      validated.data,
      params.submittedCrpCode,
      params.accountName
    );
    return {
      ...evaluated,
      model: usedModel,
    };
  } catch (error) {
    logSafeError("runCrpDocumentAiPreCheck", error);
    return {
      status: "ERROR",
      summary: "Não foi possível concluir a análise da IA 1 (Gemini). Reexecute a validação.",
      model: null,
    };
  }
}

function extractJsonObjectString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

/**
 * IA 2 (Claude via native fetch): inspects CRP + RG/CNH specifically for signs of forgery,
 * digital editing, or tampering, pointing out concrete findings.
 * "No signals found" NEVER means authentic.
 */
export async function runCrpClaudeTamperingCheck(
  params: {
    userId?: string | null;
    crpDocumentDataUrl: string;
    crpMimeType: CrpDocumentMimeType;
    identityDocumentDataUrl: string | null;
    identityMimeType: CrpDocumentMimeType | null;
  },
  deps?: CrpClaudeBoundaryDeps
): Promise<RunCrpFraudAiCheckResult> {
  if (isTestRuntime() && !deps?.fetchImpl) {
    return {
      status: "SKIPPED",
      summary: "Perícia por IA 2 (Claude) desabilitada em ambiente de teste.",
      model: null,
    };
  }

  const apiKey =
    deps && "apiKeyOverride" in deps
      ? (deps.apiKeyOverride?.trim() || null)
      : getServerAnthropicApiKey();
  const model = getServerAnthropicCrpModel();
  if (!apiKey) {
    return {
      status: "SKIPPED",
      summary: "IA 2 (Claude) indisponível (ANTHROPIC_API_KEY não configurada). Reexecute após configurar.",
      model: null,
    };
  }

  const crpBase64 = extractBase64Payload(params.crpDocumentDataUrl);
  if (!crpBase64) {
    return {
      status: "ERROR",
      summary: "Não foi possível decodificar o anexo do CRP para perícia pela IA 2 (Claude).",
      model: model,
    };
  }

  const identityBase64 =
    params.identityDocumentDataUrl && params.identityMimeType
      ? extractBase64Payload(params.identityDocumentDataUrl)
      : null;

  const systemPrompt = [
    "Você é a IA 2 de perícia visual de documentos do Psiquia.",
    "Sua função NÃO é aprovar autenticidade, mas procurar sinais de falsificação, montagem ou alteração nos dois documentos enviados (Carteira do CRP e documento de identidade RG/CNH).",
    "Procure especificamente: fontes inconsistentes, alinhamento irregular de texto, caixas/recortes sobrepostos, diferenças de compressão/ruído ao redor de nome/CRP/foto, borrões seletivos em campos críticos, artefatos de edição digital ou inconsistências visuais evidentes.",
    "Se os documentos estiverem ilegíveis demais para inspecionar sinais de adulteração, marque documentsReadable=false.",
    "Nunca inclua CPF, número de RG ou dados sensíveis no texto de saída.",
    'Responda APENAS com um JSON válido no formato: {"tamperingDetected": boolean, "documentsReadable": boolean, "findings": string[], "confidence": "high"|"medium"|"low", "notes": string} com textos em Português do Brasil.',
  ].join("\n");

  const contentBlocks: Array<
    | ReturnType<typeof buildAnthropicMediaBlock>
    | { type: "text"; text: string }
  > = [
    buildAnthropicMediaBlock(crpBase64, params.crpMimeType),
  ];

  if (identityBase64 && params.identityMimeType) {
    contentBlocks.push(buildAnthropicMediaBlock(identityBase64, params.identityMimeType));
  }

  contentBlocks.push({
    type: "text",
    text: identityBase64
      ? "Inspecione visualmente os dois anexos (Anexo 1: CRP; Anexo 2: RG/CNH) procurando sinais de falsificação ou alteração digital e retorne apenas o JSON."
      : "Inspecione visualmente o anexo do CRP procurando sinais de falsificação ou alteração digital e retorne apenas o JSON.",
  });

  const fetchFn = deps?.fetchImpl ?? fetch;
  const timeoutMs = deps?.timeoutMs ?? CRP_AI2_TIMEOUT_MS;
  const startedAt = Date.now();
  try {
    const response = await fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_API_VERSION,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_tokens: 512,
        system: systemPrompt,
        messages: [
          {
            role: "user",
            content: contentBlocks,
          },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      console.warn(
        `[crp-ai2-claude] model=${model} failed status=${response.status} latencyMs=${latencyMs}`
      );
      await recordAiUsageLog({
        userId: params.userId ?? null,
        feature: "CRP_CHECK_CLAUDE",
        model,
        usage: undefined,
        latencyMs,
        success: false,
        errorCode: `HTTP_${response.status}`,
      });
      return {
        status: "ERROR",
        summary: `IA 2 (Claude) retornou erro HTTP ${response.status}. Reexecute a validação antes de decidir.`,
        model,
      };
    }

    const payload = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        cache_read_input_tokens?: number;
      };
    };

    const rawText =
      payload.content
        ?.filter((block) => block.type === "text" && typeof block.text === "string")
        .map((block) => block.text ?? "")
        .join("\n")
        .trim() ?? "";

    console.info(
      `[crp-ai2-claude] model=${model} ok=${Boolean(rawText)} latencyMs=${latencyMs}`
    );

    await recordAiUsageLog({
      userId: params.userId ?? null,
      feature: "CRP_CHECK_CLAUDE",
      model,
      usage: {
        total_input_tokens: payload.usage?.input_tokens ?? 0,
        total_output_tokens: payload.usage?.output_tokens ?? 0,
        total_cached_tokens: payload.usage?.cache_read_input_tokens ?? 0,
      },
      latencyMs,
      success: Boolean(rawText),
      errorCode: rawText ? null : "EMPTY_RESPONSE",
    });

    if (!rawText) {
      return {
        status: "ERROR",
        summary: "IA 2 (Claude) retornou resposta vazia. Reexecute a validação antes de decidir.",
        model,
      };
    }

    const parsedJson = JSON.parse(extractJsonObjectString(rawText)) as unknown;
    const validated = crpFraudResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return {
        status: "ERROR",
        summary: "Resposta inesperada da IA 2 (Claude). Reexecute a validação antes de decidir.",
        model,
      };
    }

    const evaluated = evaluateCrpFraudAiResult(validated.data);
    return {
      ...evaluated,
      model,
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    logSafeError("runCrpClaudeTamperingCheck", error);
    await recordAiUsageLog({
      userId: params.userId ?? null,
      feature: "CRP_CHECK_CLAUDE",
      model,
      usage: undefined,
      latencyMs,
      success: false,
      errorCode: "CLAUDE_ERROR",
    });
    return {
      status: "ERROR",
      summary: "Não foi possível concluir a perícia da IA 2 (Claude) agora. Reexecute a validação.",
      model,
    };
  }
}

export interface DualCrpAiDeps {
  runAi1?: () => Promise<RunCrpAiPreCheckResult>;
  runAi2?: () => Promise<RunCrpFraudAiCheckResult>;
}

/**
 * Runs the mandatory sequential dual-AI pipeline:
 *   1. IA 1 (Gemini) — format, validity, CRP number, names, apparent legitimacy of CRP + RG/CNH
 *   2. IA 2 (Claude) — visual forgery/tampering inspection of CRP + RG/CNH
 * Computes the combined consensus status. Never auto-approves.
 */
export async function runDualCrpDocumentAiCheck(
  params: {
    userId?: string | null;
    crpDocumentDataUrl: string;
    crpMimeType: CrpDocumentMimeType;
    identityDocumentDataUrl: string | null;
    identityMimeType: CrpDocumentMimeType | null;
    submittedCrpCode: string;
    accountName: string | null | undefined;
  },
  deps?: DualCrpAiDeps
): Promise<RunDualCrpAiCheckResult> {
  const ai1Enabled = isCrpAi1Enabled();
  const ai1: RunCrpAiPreCheckResult = !ai1Enabled
    ? {
        status: "DISABLED",
        summary:
          "IA 1 desativada temporariamente (CRP_AI1_ENABLED=false). Conferência manual dos documentos e do CFP obrigatória.",
        model: null,
      }
    : deps?.runAi1
      ? await deps.runAi1()
      : await runCrpDocumentAiPreCheck({
          userId: params.userId,
          documentDataUrl: params.crpDocumentDataUrl,
          mimeType: params.crpMimeType,
          identityDocumentDataUrl: params.identityDocumentDataUrl,
          identityMimeType: params.identityMimeType,
          submittedCrpCode: params.submittedCrpCode,
          accountName: params.accountName,
        });

  const ai2Enabled = isCrpAi2Enabled();
  const ai2: RunCrpFraudAiCheckResult = !ai2Enabled
    ? {
        status: "DISABLED",
        summary:
          "IA 2 desativada temporariamente (CRP_AI2_ENABLED=false). Conferência manual no CFP continua obrigatória.",
        model: null,
      }
    : deps?.runAi2
      ? await deps.runAi2()
      : await runCrpClaudeTamperingCheck({
          userId: params.userId,
          crpDocumentDataUrl: params.crpDocumentDataUrl,
          crpMimeType: params.crpMimeType,
          identityDocumentDataUrl: params.identityDocumentDataUrl,
          identityMimeType: params.identityMimeType,
        });

  const consensus = computeCrpAiConsensus(ai1.status, ai2.status, { ai1Enabled, ai2Enabled });
  return { ai1, ai2, consensus };
}
