import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { isTestRuntime } from "@/shared/config/ai/gemini";

export const DEFAULT_ANTHROPIC_CRP_MODEL = "claude-haiku-5-5";
export const ANTHROPIC_API_VERSION = "2023-06-01";

/**
 * Resolves `ANTHROPIC_API_KEY` on the Node.js server.
 * Never reads `.env` from disk during automated tests.
 */
export function getServerAnthropicApiKey(): string | null {
  const existing = process.env.ANTHROPIC_API_KEY?.trim() || "";
  if (existing.length > 0) {
    return existing;
  }

  if (isTestRuntime()) {
    return null;
  }

  try {
    const envPath = path.join(process.cwd(), ".env");
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath, "utf8"));
      const fromFile = parsed.ANTHROPIC_API_KEY?.trim() || "";
      if (fromFile.length > 0) {
        return fromFile;
      }
    }
  } catch {
    // Ignore filesystem errors in restricted serverless environments
  }

  return null;
}

/**
 * Resolves the configured Claude model for CRP fraud/tampering inspection.
 * Defaults to `claude-haiku-5-5`.
 */
export function getServerAnthropicCrpModel(): string {
  const configured = process.env.ANTHROPIC_CRP_MODEL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_ANTHROPIC_CRP_MODEL;
}

/**
 * Reports whether an Anthropic API key is configured on the server.
 */
export function isServerAnthropicConfigured(): boolean {
  return Boolean(getServerAnthropicApiKey());
}

/**
 * Controls whether IA 2 (Claude) is enabled for CRP validation.
 * Only `"false"` (case-insensitive, trimmed) disables IA 2; absent or any other value keeps both AIs mandatory.
 */
export function isCrpAi2Enabled(): boolean {
  return process.env.CRP_AI2_ENABLED?.trim().toLowerCase() !== "false";
}
