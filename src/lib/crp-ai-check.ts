import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getServerGeminiApiKey } from "@/lib/gemini-env";
import { getGeminiCandidateModels, isTransientGeminiError } from "@/lib/assistant-copilot";
import {
  evaluateCrpAiCheckResult,
  type CrpAiCheckStatus,
  type CrpDocumentMimeType,
} from "@/lib/crp-validation";
import { logSafeError } from "@/lib/log-safe-error";
import { recordAiUsageLog } from "@/lib/ai-usage-logger";

/** Wall-clock budget for the whole pre-check, covering every candidate model. */
const CRP_AI_TOTAL_BUDGET_MS = 20_000;
/** Per-attempt budget. The flagships answered in ~0.5-2.5 s; 8 s only let a hang eat the budget. */
const CRP_AI_ATTEMPT_TIMEOUT_MS = 8_000;

const crpAiResponseSchema = z.object({
  isOfficialCrpDocument: z.boolean(),
  extractedCrpCode: z.string().nullable(),
  extractedName: z.string().nullable(),
  confidence: z.enum(["high", "medium", "low"]),
  notes: z.string(),
});

const CRP_AI_JSON_SCHEMA = {
  type: "object",
  properties: {
    isOfficialCrpDocument: {
      type: "boolean",
      description:
        "True only if the file clearly looks like an official Brazilian CRP (Conselho Regional de Psicologia) professional ID card or official CRP certificate/declaration.",
    },
    extractedCrpCode: {
      type: ["string", "null"],
      description:
        "The CRP registration number read from the document in XX/NNNNN format (e.g. 06/123456), or null if unreadable or absent.",
    },
    extractedName: {
      type: ["string", "null"],
      description:
        "The psychologist full name read from the document, or null if unreadable or absent.",
    },
    confidence: {
      type: "string",
      enum: ["high", "medium", "low"],
    },
    notes: {
      type: "string",
      description:
        "One short sentence in PT-BR summarizing what was observed in the document (no sensitive numbers beyond the CRP).",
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
}

/**
 * Runs a fail-safe Gemini multimodal pre-check on an uploaded CRP card/PDF to assist human admin review.
 * Never auto-approves a psychologist and never throws to block submission when Gemini is unavailable.
 *
 * @param params - Validated document data URL, MIME type, submitted CRP code, and account name.
 * @returns Pre-check status (`MATCH`, `MISMATCH`, `UNREADABLE`, `SKIPPED`, or `ERROR`) and PT-BR summary.
 */
export async function runCrpDocumentAiPreCheck(params: {
  userId?: string | null;
  documentDataUrl: string;
  mimeType: CrpDocumentMimeType;
  submittedCrpCode: string;
  accountName: string | null | undefined;
}): Promise<RunCrpAiPreCheckResult> {
  const apiKey = getServerGeminiApiKey();
  if (!apiKey) {
    return {
      status: "SKIPPED",
      summary: "Pré-análise por IA indisponível (GEMINI_API_KEY não configurada). Realize revisão manual.",
    };
  }

  const commaIdx = params.documentDataUrl.indexOf(",");
  if (commaIdx < 0) {
    return {
      status: "ERROR",
      summary: "Não foi possível decodificar o anexo para pré-análise por IA.",
    };
  }
  const base64Data = params.documentDataUrl.slice(commaIdx + 1);

  const systemInstruction = [
    "Você é um auditor de documentos de registro profissional (CRP - Conselho Regional de Psicologia do Brasil).",
    "Analise o documento anexado e extraia exclusivamente: se aparenta ser uma Carteira de Identidade Profissional (CIP) ou declaração/certidão oficial do CRP/CFP, o número do CRP no formato XX/NNNNN e o nome completo do psicólogo.",
    "Nunca invente dados que não estejam visíveis no documento. Se estiver borrado, cortado ou ilegível, retorne null nos campos ilegíveis e confidence='low'.",
    "Responda estritamente no JSON especificado, com notes em Português do Brasil.",
  ].join("\n");

  const mediaBlock =
    params.mimeType === "application/pdf"
      ? ({
          type: "document",
          data: base64Data,
          mime_type: "application/pdf",
        } as const)
      : ({
          type: "image",
          data: base64Data,
          mime_type: params.mimeType,
        } as const);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const candidateModels = getGeminiCandidateModels(process.env.GEMINI_MODEL);
    let rawText = "";
    const budgetDeadline = Date.now() + CRP_AI_TOTAL_BUDGET_MS;

    for (const candidateModel of candidateModels) {
      // Never start an attempt that the overall budget cannot cover: callers cap the whole
      // pre-check at ~8 s, so a model that only answers after the deadline is useless.
      const remainingMs = budgetDeadline - Date.now();
      if (remainingMs < 1_500) {
        break;
      }
      const startedAt = Date.now();
      try {
        const interaction = await ai.interactions.create(
          {
            model: candidateModel,
            system_instruction: systemInstruction,
            input: [
              {
                type: "text",
                text: "Extraia o número do CRP, o nome do profissional e informe se este anexo parece ser um documento oficial do CRP.",
              },
              mediaBlock,
            ],
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: CRP_AI_JSON_SCHEMA,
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
        const elapsedMs = Date.now() - startedAt;
        console.info(
          `[crp-ai-check] model=${candidateModel} ok=${Boolean(text)} latencyMs=${elapsedMs}`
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
          break;
        }
      } catch (modelError) {
        const latencyMs = Date.now() - startedAt;
        const isTransient = isTransientGeminiError(modelError);
        // Only the HTTP status and a short reason: never the document, never the API key.
        const status =
          (typeof modelError === "object" && modelError !== null
            ? ((modelError as { status?: unknown; statusCode?: unknown }).status ??
              (modelError as { statusCode?: unknown }).statusCode)
            : null) ?? "?";
        console.warn(
          `[crp-ai-check] model=${candidateModel} failed status=${String(status)} transient=${isTransient} latencyMs=${latencyMs}`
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
          "A IA não retornou análise desta vez (limite de uso ou instabilidade do provedor). Realize a conferência manual no Cadastro Nacional do CFP.",
      };
    }

    const parsedJson = JSON.parse(rawText) as unknown;
    const validated = crpAiResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return {
        status: "ERROR",
        summary: "Resposta inesperada na pré-análise por IA. Realize a conferência manual.",
      };
    }

    return evaluateCrpAiCheckResult(
      validated.data,
      params.submittedCrpCode,
      params.accountName
    );
  } catch (error) {
    logSafeError("runCrpDocumentAiPreCheck", error);
    return {
      status: "ERROR",
      summary: "Não foi possível concluir a pré-análise por IA agora. Realize a conferência manual.",
    };
  }
}
