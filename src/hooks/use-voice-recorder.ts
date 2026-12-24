"use client";

import * as React from "react";
import {
  mapMicrophoneErrorToMessage,
  MAX_VOICE_AUDIO_BYTES,
  MAX_VOICE_DURATION_SECONDS,
  MIN_VOICE_AUDIO_BYTES,
  normalizeAudioMimeType,
  pickPreferredRecorderMimeType,
  type SupportedVoiceMimeType,
} from "@/modules/assistant/presentation/voice-utils";

export type VoiceRecorderStatus = "idle" | "requesting" | "recording" | "stopping";

export interface CapturedVoiceAudio {
  audioBase64: string;
  mimeType: SupportedVoiceMimeType;
  durationSeconds: number;
}

interface UseVoiceRecorderOptions {
  /** Called automatically when the recording hits MAX_VOICE_DURATION_SECONDS (45s). */
  onAutoCaptured?: (audio: CapturedVoiceAudio) => void;
  /** Called when recording fails due to permissions, hardware, or empty audio. */
  onError?: (message: string) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("Falha ao ler áudio gravado."));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error("Não foi possível converter o áudio gravado."));
    reader.readAsDataURL(blob);
  });
}

export function useVoiceRecorder(options: UseVoiceRecorderOptions = {}) {
  const [isSupported, setIsSupported] = React.useState(false);
  const [status, setStatus] = React.useState<VoiceRecorderStatus>("idle");
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [audioLevel, setAudioLevel] = React.useState(0);
  const [isSilentWarning, setIsSilentWarning] = React.useState(false);

  const onAutoCapturedRef = React.useRef(options.onAutoCaptured);
  const onErrorRef = React.useRef(options.onError);
  onAutoCapturedRef.current = options.onAutoCaptured;
  onErrorRef.current = options.onError;

  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<BlobPart[]>([]);
  const mimeTypeRef = React.useRef<string>("");
  const startedAtRef = React.useRef<number>(0);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const peakLevelRef = React.useRef<number>(0);
  const cancelledRef = React.useRef<boolean>(false);
  const stopResolverRef = React.useRef<((value: CapturedVoiceAudio | null) => void) | null>(null);

  React.useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    setIsSupported(supported);
  }, []);

  const releaseResources = React.useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => {});
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    peakLevelRef.current = 0;
    setAudioLevel(0);
    setIsSilentWarning(false);
  }, []);

  const cancelRecording = React.useCallback(() => {
    cancelledRef.current = true;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
    releaseResources();
    chunksRef.current = [];
    setElapsedSeconds(0);
    setStatus("idle");
    if (stopResolverRef.current) {
      const resolve = stopResolverRef.current;
      stopResolverRef.current = null;
      resolve(null);
    }
  }, [releaseResources]);

  const stopAndCapture = React.useCallback((): Promise<CapturedVoiceAudio | null> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === "inactive") {
      releaseResources();
      setStatus("idle");
      return Promise.resolve(null);
    }

    cancelledRef.current = false;
    setStatus("stopping");

    return new Promise<CapturedVoiceAudio | null>((resolve) => {
      stopResolverRef.current = resolve;
      try {
        recorder.stop();
      } catch {
        stopResolverRef.current = null;
        releaseResources();
        setStatus("idle");
        resolve(null);
      }
    });
  }, [releaseResources]);

  const startRecording = React.useCallback(async (): Promise<boolean> => {
    if (status !== "idle") return false;

    if (
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      onErrorRef.current?.("Seu navegador não suporta gravação de voz. Você pode continuar digitando normalmente.");
      return false;
    }

    setStatus("requesting");
    cancelledRef.current = false;
    chunksRef.current = [];
    peakLevelRef.current = 0;
    setElapsedSeconds(0);
    setIsSilentWarning(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // Guard against drawer close / unmount while the browser permission dialog was open
      if (cancelledRef.current) {
        for (const track of stream.getTracks()) {
          try {
            track.stop();
          } catch {
            // Ignore track stop errors
          }
        }
        setStatus("idle");
        return false;
      }

      streamRef.current = stream;

      const preferredMime = pickPreferredRecorderMimeType(
        typeof MediaRecorder.isTypeSupported === "function"
          ? (m) => MediaRecorder.isTypeSupported(m)
          : null
      );
      mimeTypeRef.current = preferredMime;

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime, audioBitsPerSecond: 32_000 })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        const resolvePending = stopResolverRef.current;
        stopResolverRef.current = null;
        chunksRef.current = [];
        releaseResources();
        setElapsedSeconds(0);
        setStatus("idle");
        onErrorRef.current?.("A gravação foi interrompida pelo dispositivo de áudio. Tente novamente.");
        resolvePending?.(null);
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelledRef.current;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        const durationSeconds = Math.max(
          0.1,
          (Date.now() - startedAtRef.current) / 1000
        );
        const rawMime = recorder.mimeType || mimeTypeRef.current || "audio/webm";
        const resolvePending = stopResolverRef.current;
        stopResolverRef.current = null;

        releaseResources();
        setElapsedSeconds(0);
        setStatus("idle");

        if (wasCancelled) {
          resolvePending?.(null);
          return;
        }

        const blob = new Blob(chunks, { type: rawMime });
        if (blob.size < MIN_VOICE_AUDIO_BYTES) {
          onErrorRef.current?.("O áudio ficou muito curto ou silencioso. Tente falar mais perto do microfone.");
          resolvePending?.(null);
          return;
        }

        if (blob.size > MAX_VOICE_AUDIO_BYTES) {
          onErrorRef.current?.("O áudio ficou grande demais. Tente um comando mais direto (até 45 segundos).");
          resolvePending?.(null);
          return;
        }

        const normalizedMime = normalizeAudioMimeType(blob.type || rawMime) ?? "audio/webm";

        try {
          const audioBase64 = await blobToBase64(blob);
          const captured: CapturedVoiceAudio = {
            audioBase64,
            mimeType: normalizedMime,
            durationSeconds: Number(durationSeconds.toFixed(1)),
          };

          if (resolvePending) {
            resolvePending(captured);
          } else {
            onAutoCapturedRef.current?.(captured);
          }
        } catch {
          onErrorRef.current?.("Não foi possível processar o áudio gravado. Tente novamente.");
          resolvePending?.(null);
        }
      };

      // Optional audio level meter for visual feedback (non-fatal if unsupported)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          audioCtxRef.current = audioCtx;
          if (audioCtx.state === "suspended") {
            void audioCtx.resume().catch(() => {});
          }
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          let lastLevelCommitAt = 0;

          const tickLevel = (nowTs: number) => {
            if (!audioCtxRef.current) return;
            analyser.getByteTimeDomainData(data);
            let sumSquares = 0;
            for (let i = 0; i < data.length; i++) {
              const normalized = (data[i] - 128) / 128;
              sumSquares += normalized * normalized;
            }
            const rms = Math.sqrt(sumSquares / data.length);
            const scaled = Math.min(1, rms * 4);
            if (scaled > peakLevelRef.current) {
              peakLevelRef.current = scaled;
            }
            if (nowTs - lastLevelCommitAt >= 75) {
              lastLevelCommitAt = nowTs;
              if (peakLevelRef.current >= 0.04) {
                setIsSilentWarning(false);
              }
              setAudioLevel(scaled);
            }
            rafRef.current = requestAnimationFrame(tickLevel);
          };
          rafRef.current = requestAnimationFrame(tickLevel);
        }
      } catch {
        // Proceed without visual level meter
      }

      startedAtRef.current = Date.now();
      recorder.start(250);
      setStatus("recording");

      timerRef.current = setInterval(() => {
        const elapsedMs = Date.now() - startedAtRef.current;
        const secs = Math.floor(elapsedMs / 1000);
        setElapsedSeconds(secs);
        if (elapsedMs >= 2500 && peakLevelRef.current < 0.04) {
          setIsSilentWarning(true);
        }
        if (secs >= MAX_VOICE_DURATION_SECONDS) {
          if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
          }
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
            setStatus("stopping");
            try {
              mediaRecorderRef.current.stop();
            } catch {
              releaseResources();
              setStatus("idle");
            }
          }
        }
      }, 250);

      return true;
    } catch (error) {
      releaseResources();
      setStatus("idle");
      onErrorRef.current?.(mapMicrophoneErrorToMessage(error));
      return false;
    }
  }, [releaseResources, status]);

  React.useEffect(() => {
    return () => {
      cancelledRef.current = true;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Ignore unmount stop errors
        }
      }
      releaseResources();
    };
  }, [releaseResources]);

  return {
    isSupported,
    status,
    elapsedSeconds,
    audioLevel,
    isSilentWarning,
    startRecording,
    stopAndCapture,
    cancelRecording,
  };
}
