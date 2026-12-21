import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/**
 * Detects whether the current Node.js process is running automated tests
 * (including tests in subdirectories run directly without `test-setup.cjs`).
 */
export function isTestRuntime(): boolean {
  if (
    process.env.NODE_ENV === "test" ||
    process.env.PSIQUIA_TEST_ENV === "1" ||
    Boolean(process.env.NODE_TEST_CONTEXT) ||
    Boolean(process.env.VITEST)
  ) {
    return true;
  }

  return (
    process.execArgv.some((arg) => arg === "--test" || arg.startsWith("--test-")) ||
    process.argv.some((arg) => arg === "--test" || /\.test\.[cm]?[jt]sx?$/i.test(arg))
  );
}

/**
 * Resolves `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) on the Node.js server.
 * Falls back to re-reading `.env` from `process.cwd()` when `process.env` is empty
 * (e.g. when `.env` was edited while `next dev` was already running), except in test
 * runtimes where reading `.env` from disk is always disabled.
 *
 * @returns Trimmed API key string, or `null` if neither variable is configured.
 */
export function getServerGeminiApiKey(): string | null {
  const existing =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";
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
      const fromFile =
        parsed.GEMINI_API_KEY?.trim() ||
        parsed.GOOGLE_API_KEY?.trim() ||
        "";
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
 * Reports whether a Gemini API key is available on the server.
 *
 * @returns `true` when `GEMINI_API_KEY` or `GOOGLE_API_KEY` is set.
 */
export function isServerGeminiConfigured(): boolean {
  return Boolean(getServerGeminiApiKey());
}

/**
 * Controls whether IA 1 (Gemini) is enabled for CRP validation.
 * Only `"false"` (case-insensitive, trimmed) disables IA 1; absent or any other value keeps IA 1 active.
 */
export function isCrpAi1Enabled(): boolean {
  return process.env.CRP_AI1_ENABLED?.trim().toLowerCase() !== "false";
}
