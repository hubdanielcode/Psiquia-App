import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getServerGeminiApiKey, isServerGeminiConfigured } from "@/shared/config/ai/gemini";
import { runCrpDocumentAiPreCheck } from "@/modules/directory/infrastructure/crp-ai-check";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("isolamento de testes: getServerGeminiApiKey nunca le .env do disco durante testes", () => {
  const origCwd = process.cwd();
  const origGemini = process.env.GEMINI_API_KEY;
  const origGoogle = process.env.GOOGLE_API_KEY;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "psiquia-gemini-iso-"));

  try {
    fs.writeFileSync(
      path.join(tmpDir, ".env"),
      "GEMINI_API_KEY=fake_key_from_dotenv_file\nGOOGLE_API_KEY=fake_google_key_from_dotenv\n",
      "utf8",
    );
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    process.chdir(tmpDir);

    assert.equal(getServerGeminiApiKey(), null);
    assert.equal(isServerGeminiConfigured(), false);
  } finally {
    process.chdir(origCwd);
    if (origGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGemini;
    if (origGoogle === undefined) delete process.env.GOOGLE_API_KEY;
    else process.env.GOOGLE_API_KEY = origGoogle;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("isolamento de testes: runCrpDocumentAiPreCheck nunca dispara chamada de rede ao Gemini mesmo com chave em memoria", async () => {
  const origGemini = process.env.GEMINI_API_KEY;
  const origFetch = globalThis.fetch;
  let fetchCalled = false;

  process.env.GEMINI_API_KEY = "fake_in_memory_key_must_not_call_network";
  globalThis.fetch = (async () => {
    fetchCalled = true;
    throw new Error("Rede nao pode ser chamada durante testes");
  }) as typeof fetch;

  try {
    const result = await runCrpDocumentAiPreCheck({
      userId: "user-test-isolation",
      documentDataUrl: TINY_PNG_DATA_URL,
      mimeType: "image/png",
      submittedCrpCode: "06/123456",
      accountName: "Dra. Teste",
    });

    assert.equal(fetchCalled, false, "runCrpDocumentAiPreCheck nao pode chamar fetch/Gemini em testes");
    assert.equal(result.status, "SKIPPED");
  } finally {
    globalThis.fetch = origFetch;
    if (origGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGemini;
  }
});

test("isolamento de testes: test-setup.cjs e assistant.ts garantem bloqueio central do Gemini em testes", () => {
  const root = path.resolve(__dirname, "..");
  const setupSrc = fs.readFileSync(path.join(root, "test-setup.cjs"), "utf8");
  assert.ok(setupSrc.includes("PSIQUIA_TEST_ENV"), "test-setup.cjs deve sinalizar ambiente de teste");
  assert.ok(setupSrc.includes("delete process.env.GEMINI_API_KEY"), "test-setup.cjs deve limpar GEMINI_API_KEY");
  assert.ok(setupSrc.includes("delete process.env.GOOGLE_API_KEY"), "test-setup.cjs deve limpar GOOGLE_API_KEY");

  const assistantSrc = fs.readFileSync(
    path.join(root, "src/modules/assistant/application/copilot.application.ts"),
    "utf8"
  );
  const guardIdx = assistantSrc.indexOf("isTestRuntime()");
  const sdkIdx = assistantSrc.indexOf("new GoogleGenAI(");
  assert.ok(guardIdx !== -1 && sdkIdx !== -1 && guardIdx < sdkIdx, "assistant.ts deve bloquear chamadas ao Gemini em ambiente de teste antes de instanciar GoogleGenAI");
});
