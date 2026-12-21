/**
 * Pure, browser-safe Gemini model token pricing and USD/BRL conversion helpers.
 *
 * Costs are stored and computed in integer micro-dollars (`1 USD = 1,000,000 micros`)
 * so fractional-cent AI calls (e.g. $0.00035) never suffer floating-point drift.
 */

export const DEFAULT_USD_TO_BRL_RATE = 5.8;

export type AiFeatureKey = "COPILOT" | "COPILOT_VOICE" | "CRP_CHECK" | "CRP_CHECK_CLAUDE";

export interface GeminiModelRate {
  /** USD per 1,000,000 input tokens */
  inputUsdPer1M: number;
  /** USD per 1,000,000 output tokens (also applied to thinking tokens) */
  outputUsdPer1M: number;
  /** USD per 1,000,000 cached input tokens */
  cachedUsdPer1M: number;
  /** Friendly short label for charts */
  label: string;
}

/**
 * Reference Gemini API pricing table (USD per 1M tokens).
 * Unknown/custom `GEMINI_MODEL` values fall back to `DEFAULT_GEMINI_RATE`.
 */
export const GEMINI_MODEL_RATES: Record<string, GeminiModelRate> = {
  "gemini-4-hydrogen": {
    inputUsdPer1M: 0.3,
    outputUsdPer1M: 2.5,
    cachedUsdPer1M: 0.075,
    label: "Gemini 4 Hydrogen",
  },
  "gemini-3.5-flash-lite": {
    inputUsdPer1M: 0.1,
    outputUsdPer1M: 0.4,
    cachedUsdPer1M: 0.025,
    label: "Gemini 3.5 Flash-Lite",
  },
  "gemini-4-argon": {
    inputUsdPer1M: 0.5,
    outputUsdPer1M: 3.0,
    cachedUsdPer1M: 0.125,
    label: "Gemini 4 Argon",
  },
  "gemini-2.5-flash": {
    inputUsdPer1M: 0.3,
    outputUsdPer1M: 2.5,
    cachedUsdPer1M: 0.075,
    label: "Gemini 2.5 Flash",
  },
  "gemini-2.5-flash-lite": {
    inputUsdPer1M: 0.1,
    outputUsdPer1M: 0.4,
    cachedUsdPer1M: 0.025,
    label: "Gemini 2.5 Flash-Lite",
  },
  // ESTIMATIVA NÃO CONFIRMADA: valores abaixo não foram lidos diretamente na página oficial
  // de preços da Anthropic nesta sessão; confirme em https://docs.anthropic.com/en/docs/about-claude/pricing
  // (e https://www.anthropic.com/pricing) antes de usar para apuração financeira exata.
  "claude-haiku-5-5": {
    inputUsdPer1M: 0.1,
    outputUsdPer1M: 0.5,
    cachedUsdPer1M: 0.01,
    label: "Claude Haiku 5.5 (estimativa)",
  },
  "claude-sonnet-5-5": {
    inputUsdPer1M: 2.0,
    outputUsdPer1M: 10.0,
    cachedUsdPer1M: 0.2,
    label: "Claude Sonnet 5.5 (estimativa)",
  },
};

export const DEFAULT_GEMINI_RATE: GeminiModelRate = {
  inputUsdPer1M: 0.3,
  outputUsdPer1M: 2.5,
  cachedUsdPer1M: 0.075,
  label: "Outro Modelo Gemini",
};

/**
 * Looks up the pricing tier for a Gemini model name (case-insensitive, strips `models/` prefix).
 */
export function getGeminiModelRate(model: string | null | undefined): GeminiModelRate {
  if (!model) return DEFAULT_GEMINI_RATE;
  const normalized = model.trim().toLowerCase().replace(/^models\//, "");
  if (GEMINI_MODEL_RATES[normalized]) {
    return GEMINI_MODEL_RATES[normalized];
  }
  for (const [key, rate] of Object.entries(GEMINI_MODEL_RATES)) {
    if (normalized.startsWith(key)) {
      return rate;
    }
  }
  return { ...DEFAULT_GEMINI_RATE, label: model.trim() };
}

/**
 * Calculates estimated Gemini API cost in integer micro-dollars (`$1 = 1,000,000`).
 * Note: `total_input_tokens` from Interactions API may include cached tokens; we bill
 * `cachedTokens` at the discounted cached rate and the remaining billable input at input rate.
 * Thinking tokens are billed at the output token rate per Google AI pricing.
 */
export function calculateTokenCostUsdMicros(params: {
  model: string;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens?: number;
  cachedTokens?: number;
}): number {
  const rate = getGeminiModelRate(params.model);
  const safeInput = Math.max(0, Math.floor(params.inputTokens || 0));
  const safeOutput = Math.max(0, Math.floor(params.outputTokens || 0));
  const safeThought = Math.max(0, Math.floor(params.thoughtTokens || 0));
  const safeCached = Math.min(safeInput, Math.max(0, Math.floor(params.cachedTokens || 0)));
  const billableInput = Math.max(0, safeInput - safeCached);

  // Since rate is USD per 1,000,000 tokens, `tokens * rate` is ALREADY in micro-dollars!
  const micros =
    billableInput * rate.inputUsdPer1M +
    safeCached * rate.cachedUsdPer1M +
    (safeOutput + safeThought) * rate.outputUsdPer1M;

  return Math.max(0, Math.round(micros));
}

/**
 * Parses an optional USD→BRL exchange rate string safely, falling back to `DEFAULT_USD_TO_BRL_RATE`.
 */
export function resolveUsdToBrlRate(raw?: string | number | null): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0 && raw < 100) {
    return raw;
  }
  if (typeof raw === "string") {
    const parsed = Number(raw.trim().replace(",", "."));
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 100) {
      return parsed;
    }
  }
  return DEFAULT_USD_TO_BRL_RATE;
}

/**
 * Converts integer USD micro-dollars into integer BRL centavos.
 */
export function usdMicrosToBrlCents(usdMicros: number, usdToBrlRate: number = DEFAULT_USD_TO_BRL_RATE): number {
  if (!Number.isFinite(usdMicros) || usdMicros <= 0) return 0;
  const rate = resolveUsdToBrlRate(usdToBrlRate);
  // 1 USD = 1_000_000 micros; 1 BRL = 100 cents => brlCents = (usdMicros / 1_000_000) * rate * 100 = usdMicros * rate / 10_000
  return Math.round((usdMicros * rate) / 10_000);
}

/**
 * Formats integer USD micro-dollars cleanly (shows 4 decimals for small sub-dollar amounts, 2 for >= $1).
 */
export function formatUsdFromMicros(usdMicros: number): string {
  const usd = (Number.isFinite(usdMicros) ? usdMicros : 0) / 1_000_000;
  const decimals = usd > 0 && usd < 1 ? 4 : 2;
  return `US$ ${usd.toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Formats integer USD micro-dollars directly as BRL (shows 4 decimals for tiny sub-real amounts, 2 for >= R$ 1).
 */
export function formatBrlFromMicros(
  usdMicros: number,
  usdToBrlRate: number = DEFAULT_USD_TO_BRL_RATE
): string {
  const brl = ((Number.isFinite(usdMicros) ? usdMicros : 0) / 1_000_000) * resolveUsdToBrlRate(usdToBrlRate);
  const decimals = brl > 0 && brl < 1 ? 4 : 2;
  return `R$ ${brl.toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Formats large token counts compactly for PT-BR UI (e.g. `12,4 mil`, `1,25 mi`).
 */
export function formatCompactTokens(tokens: number): string {
  const n = Math.max(0, Math.floor(Number.isFinite(tokens) ? tokens : 0));
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  }
  return n.toLocaleString("pt-BR");
}

/**
 * Human-friendly PT-BR label for an AI feature key.
 */
export function formatAiFeatureLabel(feature: string): string {
  switch (feature) {
    case "COPILOT":
      return "Copiloto IA";
    case "COPILOT_VOICE":
      return "Copiloto IA (Voz)";
    case "CRP_CHECK":
      return "Pré-análise CRP (IA 1)";
    case "CRP_CHECK_CLAUDE":
      return "Perícia CRP (IA 2 - Claude)";
    default:
      return feature;
  }
}
