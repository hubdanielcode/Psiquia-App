import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/**
 * Resolves `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) on the Node.js server.
 * Falls back to re-reading `.env` from `process.cwd()` when `process.env` is empty
 * (e.g. when `.env` was edited while `next dev` was already running).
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
