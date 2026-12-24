import "server-only";
import { prisma } from "@/shared/database/prisma";
import { calculateTokenCostUsdMicros, type AiFeatureKey } from "@/modules/assistant/domain/ai-pricing";
import { logSafeError } from "@/shared/observability/log-safe-error";

export interface ExtractedTokenUsage {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  cachedTokens: number;
  totalTokens: number;
}

interface InteractionUsageLike {
  total_input_tokens?: number | null;
  total_output_tokens?: number | null;
  total_thought_tokens?: number | null;
  total_cached_tokens?: number | null;
  total_tokens?: number | null;
}

/**
 * Safely extracts token counters from a `@google/genai` Interactions API response.
 */
export function extractInteractionTokenUsage(
  usage: InteractionUsageLike | null | undefined
): ExtractedTokenUsage {
  const inputTokens = Math.max(0, Math.floor(usage?.total_input_tokens ?? 0));
  const outputTokens = Math.max(0, Math.floor(usage?.total_output_tokens ?? 0));
  const thoughtTokens = Math.max(0, Math.floor(usage?.total_thought_tokens ?? 0));
  const cachedTokens = Math.max(0, Math.floor(usage?.total_cached_tokens ?? 0));
  const rawTotal = Math.max(0, Math.floor(usage?.total_tokens ?? 0));
  const totalTokens = rawTotal > 0 ? rawTotal : inputTokens + outputTokens + thoughtTokens;

  return {
    inputTokens,
    outputTokens,
    thoughtTokens,
    cachedTokens,
    totalTokens,
  };
}

/**
 * Best-effort, non-throwing server logger for Gemini API token usage & cost.
 * Never throws so AI calls in Copilot or CRP verification are never disrupted.
 */
export async function recordAiUsageLog(params: {
  userId?: string | null;
  feature: AiFeatureKey;
  model: string;
  usage?: InteractionUsageLike | null;
  latencyMs?: number | null;
  success: boolean;
  errorCode?: string | null;
}): Promise<void> {
  try {
    const tokens = extractInteractionTokenUsage(params.usage);
    const estimatedCostUsdMicros = params.success
      ? calculateTokenCostUsdMicros({
          model: params.model,
          inputTokens: tokens.inputTokens,
          outputTokens: tokens.outputTokens,
          thoughtTokens: tokens.thoughtTokens,
          cachedTokens: tokens.cachedTokens,
        })
      : 0;

    await prisma.aiUsageLog.create({
      data: {
        userId: params.userId ?? null,
        feature: params.feature,
        model: params.model,
        inputTokens: tokens.inputTokens,
        outputTokens: tokens.outputTokens,
        thoughtTokens: tokens.thoughtTokens,
        cachedTokens: tokens.cachedTokens,
        totalTokens: tokens.totalTokens,
        estimatedCostUsdMicros,
        latencyMs:
          typeof params.latencyMs === "number" && Number.isFinite(params.latencyMs)
            ? Math.max(0, Math.round(params.latencyMs))
            : null,
        success: params.success,
        errorCode: params.errorCode ? params.errorCode.slice(0, 120) : null,
      },
    });
  } catch (error) {
    logSafeError("recordAiUsageLog", error);
  }
}
