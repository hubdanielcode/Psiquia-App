/**
 * Pure, browser-safe voice recording and audio validation utilities for the AI Copilot.
 */

export const MAX_VOICE_DURATION_SECONDS = 45;
export const MIN_VOICE_DURATION_SECONDS = 0.4;
export const MIN_VOICE_AUDIO_BYTES = 1_000;
/** ~1.5 MB raw audio (~2 MB base64), well within Next.js 3 MB Server Action body limit. */
export const MAX_VOICE_AUDIO_BYTES = 1_500_000;

export const ALLOWED_VOICE_MIME_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/m4a",
  "audio/aac",
  "audio/wav",
  "audio/mpeg",
] as const;

export type SupportedVoiceMimeType = (typeof ALLOWED_VOICE_MIME_TYPES)[number];

const MIME_ALIASES: Record<string, SupportedVoiceMimeType> = {
  "audio/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/opus": "audio/ogg",
  "audio/mp4": "audio/mp4",
  "audio/x-m4a": "audio/m4a",
  "audio/m4a": "audio/m4a",
  "audio/aac": "audio/aac",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
};

const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

/**
 * Strips codec parameters (e.g. `audio/webm;codecs=opus` -> `audio/webm`) and validates
 * against supported Gemini audio MIME types.
 */
export function normalizeAudioMimeType(
  rawMime: string | null | undefined
): SupportedVoiceMimeType | null {
  if (!rawMime || typeof rawMime !== "string") return null;
  const base = rawMime.split(";")[0]?.trim().toLowerCase() ?? "";
  return MIME_ALIASES[base] ?? null;
}

/**
 * Picks the best MediaRecorder MIME type supported by the current browser.
 * Returns `""` when the browser should pick its own default container.
 */
export function pickPreferredRecorderMimeType(
  isTypeSupported?: ((mimeType: string) => boolean) | null
): string {
  if (typeof isTypeSupported !== "function") return "";
  for (const candidate of RECORDER_MIME_CANDIDATES) {
    try {
      if (isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore browser-specific MediaRecorder.isTypeSupported throws
    }
  }
  return "";
}

/**
 * Estimates the decoded byte length of a base64 string without allocating a Buffer.
 * Returns `-1` when the input contains invalid base64 characters.
 */
export function estimateBase64DecodedBytes(base64: string): number {
  const cleaned = base64.replace(/\s+/g, "");
  if (!cleaned) return 0;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    return -1;
  }
  const padding = cleaned.endsWith("==") ? 2 : cleaned.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}

/**
 * Formats recording elapsed seconds as `MM:SS` (e.g. `00:12`).
 */
export function formatRecordingDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Maps browser microphone / MediaRecorder errors into clear PT-BR user messages.
 */
export function mapMicrophoneErrorToMessage(error: unknown): string {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";

  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    message.includes("permission denied") ||
    message.includes("not allowed")
  ) {
    return "Permissão de microfone bloqueada. Libere o microfone nas configurações do navegador para agendar por voz.";
  }

  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Nenhum microfone foi encontrado neste dispositivo.";
  }

  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Não foi possível acessar o microfone. Verifique se outro aplicativo (como WhatsApp ou Meet) está usando o áudio.";
  }

  if (name === "SecurityError") {
    return "O reconhecimento de voz exige uma conexão segura (HTTPS) ou localhost.";
  }

  if (name === "OverconstrainedError") {
    return "Não foi possível iniciar a gravação com as configurações de áudio deste dispositivo.";
  }

  return "Não foi possível iniciar o microfone agora. Você pode continuar digitando normalmente.";
}
