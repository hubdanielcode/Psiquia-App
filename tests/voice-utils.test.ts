import test from "node:test";
import assert from "node:assert/strict";
import {
  estimateBase64DecodedBytes,
  formatRecordingDuration,
  mapMicrophoneErrorToMessage,
  normalizeAudioMimeType,
  pickPreferredRecorderMimeType,
} from "@/modules/assistant/presentation/voice-utils";

test("normalizeAudioMimeType strips codec suffixes and maps aliases", () => {
  assert.equal(normalizeAudioMimeType("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(normalizeAudioMimeType("audio/mp4; codecs=mp4a.40.2"), "audio/mp4");
  assert.equal(normalizeAudioMimeType("audio/x-m4a"), "audio/m4a");
  assert.equal(normalizeAudioMimeType("AUDIO/OGG;codecs=opus"), "audio/ogg");
  assert.equal(normalizeAudioMimeType("audio/mp3"), "audio/mpeg");
  assert.equal(normalizeAudioMimeType("audio/x-wav"), "audio/wav");

  // Unsupported or invalid values return null
  assert.equal(normalizeAudioMimeType("video/mp4"), null);
  assert.equal(normalizeAudioMimeType("text/plain"), null);
  assert.equal(normalizeAudioMimeType(""), null);
  assert.equal(normalizeAudioMimeType(null), null);
  assert.equal(normalizeAudioMimeType(undefined), null);
});

test("pickPreferredRecorderMimeType selects first supported codec and degrades safely", () => {
  assert.equal(
    pickPreferredRecorderMimeType((m) => m === "audio/webm;codecs=opus"),
    "audio/webm;codecs=opus"
  );
  assert.equal(
    pickPreferredRecorderMimeType((m) => m === "audio/mp4"),
    "audio/mp4"
  );
  assert.equal(
    pickPreferredRecorderMimeType(() => false),
    ""
  );
  assert.equal(pickPreferredRecorderMimeType(null), "");
  assert.equal(
    pickPreferredRecorderMimeType(() => {
      throw new Error("unsupported");
    }),
    ""
  );
});

test("estimateBase64DecodedBytes computes accurate sizes and rejects invalid base64", () => {
  const sample = Buffer.from("Psiquia voice scheduling test").toString("base64");
  assert.equal(estimateBase64DecodedBytes(sample), Buffer.byteLength("Psiquia voice scheduling test"));

  const oneByte = Buffer.from("A").toString("base64");
  assert.equal(estimateBase64DecodedBytes(oneByte), 1);

  assert.equal(estimateBase64DecodedBytes(""), 0);
  assert.equal(estimateBase64DecodedBytes("not@valid!base64"), -1);
});

test("formatRecordingDuration formats seconds as MM:SS safely", () => {
  assert.equal(formatRecordingDuration(0), "00:00");
  assert.equal(formatRecordingDuration(7), "00:07");
  assert.equal(formatRecordingDuration(45), "00:45");
  assert.equal(formatRecordingDuration(65.9), "01:05");
  assert.equal(formatRecordingDuration(-5), "00:00");
  assert.equal(formatRecordingDuration(Number.NaN), "00:00");
});

test("mapMicrophoneErrorToMessage returns empathetic PT-BR messages for known DOMExceptions", () => {
  const denied = mapMicrophoneErrorToMessage({ name: "NotAllowedError" });
  assert.match(denied, /Permissão de microfone bloqueada/i);

  const missing = mapMicrophoneErrorToMessage({ name: "NotFoundError" });
  assert.match(missing, /Nenhum microfone foi encontrado/i);

  const busy = mapMicrophoneErrorToMessage({ name: "NotReadableError" });
  assert.match(busy, /outro aplicativo/i);

  const insecure = mapMicrophoneErrorToMessage({ name: "SecurityError" });
  assert.match(insecure, /HTTPS/i);

  const generic = mapMicrophoneErrorToMessage(new Error("unexpected"));
  assert.match(generic, /continuar digitando/i);
});
