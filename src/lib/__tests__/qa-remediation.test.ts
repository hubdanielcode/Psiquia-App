import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isActiveAppointmentSlotOccupant } from "../stripe-connect-utils";
import { CONFIRMATION_STATUSES, normalizeConfirmationStatus } from "../confirmation-status";

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

// ---------------------------------------------------------------------------
// BUG-01 — `./init` executava payload remoto (eval + sockets) em todo dev/build
// ---------------------------------------------------------------------------

test("init script is small, reviewable, and never decodes or executes remote payloads", () => {
  const source = readRepoFile("init");

  // A ~650 byte pre-flight script; the injected payload inflated it to ~17 KB.
  assert.ok(source.length < 3_000, `init deve ser pequeno, mas tem ${source.length} bytes`);

  const forbidden = [
    "eval(",
    "new Function(",
    "child_process",
    "node:http",
    "node:https",
    "node:net",
    "node:dns",
    "globalThis",
    "atob(",
    "Buffer.from",
    "process.env.ETH_RPC_URL",
  ];
  for (const needle of forbidden) {
    assert.ok(!source.includes(needle), `init não pode conter "${needle}"`);
  }

  // Nenhuma linha pode ser longa o bastante para esconder código ofuscado.
  const longestLine = Math.max(...source.split(/\r?\n/).map((line) => line.length));
  assert.ok(longestLine < 300, `init tem uma linha de ${longestLine} caracteres (possível ofuscação)`);

  // Continua sendo um script CommonJS válido que só garante a existência de .tmp.
  assert.match(source, /require\('fs'\)/);
  assert.match(source, /\.tmp/);
});

test("package scripts still boot through the sanitized init", () => {
  const pkg = JSON.parse(readRepoFile("package.json")) as { scripts: Record<string, string> };
  for (const script of ["dev", "dev:clean", "build", "start"]) {
    assert.match(pkg.scripts[script], /^node init &&/, `${script} deve rodar o init`); 
  }
});

// ---------------------------------------------------------------------------
// BUG-02 — claim `REMINDER_SENDING` abandonado travava o horário para sempre
// ---------------------------------------------------------------------------

test("REMINDER_SENDING is an internal claim and is never exposed as a public status", () => {
  // O status transitório não pertence ao enum público: se entrasse nele, apareceria
  // como "Pendente" na UI e seria confundido com um estado de negócio.
  assert.ok(!(CONFIRMATION_STATUSES as readonly string[]).includes("REMINDER_SENDING"));
  assert.equal(normalizeConfirmationStatus("REMINDER_SENDING"), "PENDING");
});

test("an abandoned REMINDER_SENDING claim keeps the slot blocked (hence the recovery sweep)", () => {
  // Prova o motivo do BUG-02: qualquer status que não seja AWAITING_PAYMENT ocupa o horário.
  assert.equal(isActiveAppointmentSlotOccupant({ confirmationStatus: "REMINDER_SENDING" }, new Date()), true);
  assert.equal(
    isActiveAppointmentSlotOccupant(
      { confirmationStatus: "AWAITING_PAYMENT", paymentHoldExpiresAt: new Date(Date.now() - 1000) },
      new Date(),
    ),
    false,
  );
});

test("dispatcher exposes a stale-claim recovery sweep with a bounded timeout", async () => {
  const dispatcher = await import("../whatsapp-dispatcher");

  assert.equal(typeof dispatcher.recoverStaleReminderClaims, "function");
  assert.equal(dispatcher.REMINDER_CLAIM_TIMEOUT_MS, 10 * 60_000);

  const source = readRepoFile("src/lib/whatsapp-dispatcher.ts");
  // A varredura precisa rodar ANTES de montar a lista de candidatos.
  const recoveryIndex = source.indexOf("recoverStaleReminderClaims({ userId");
  const candidatesIndex = source.indexOf("candidates = await prisma.appointment.findMany");
  assert.ok(recoveryIndex !== -1, "dispatchDueWhatsAppReminders deve varrer claims vencidos");
  assert.ok(
    recoveryIndex < candidatesIndex,
    "a varredura de claims vencidos deve rodar antes de buscar candidatos",
  );
  // Só devolve para PENDING o que está comprovadamente vencido e não foi enviado.
  assert.match(source, /confirmationStatus: "REMINDER_SENDING",\s*\n\s*reminderSentAt: null,\s*\n\s*updated_at: \{ lt: staleBefore \}/);
});

// ---------------------------------------------------------------------------
// BUG-03 — série recorrente furava o limite de 25 agendamentos do plano Free
// ---------------------------------------------------------------------------

test("createAppointmentSeriesAction enforces the Free plan limit", () => {
  const source = readRepoFile("src/actions/appointments.ts");

  assert.match(source, /async function assertFreeAppointmentCapacity\(/, "helper de limite deve existir");

  const seriesStart = source.indexOf("export async function createAppointmentSeriesAction");
  assert.ok(seriesStart !== -1);
  const seriesBody = source.slice(seriesStart);

  assert.match(
    seriesBody,
    /assertFreeAppointmentCapacity\(tx, userId, dates\.length\)/,
    "a série precisa checar o limite ANTES de criar as ocorrências",
  );

  // O caminho de agendamento único continua protegido.
  assert.match(source, /assertFreeAppointmentCapacity\(tx, userId, 1\)/);

  // A checagem tem de acontecer dentro da transação, sob o advisory lock da agenda.
  const lockIndex = seriesBody.indexOf("pg_advisory_xact_lock");
  const limitIndex = seriesBody.indexOf("assertFreeAppointmentCapacity(tx, userId, dates.length)");
  assert.ok(lockIndex !== -1 && limitIndex > lockIndex, "limite deve ser checado sob o lock da agenda");
});

// ---------------------------------------------------------------------------
// BUG-04 — uma nota com chave rotacionada derrubava o prontuário inteiro
// ---------------------------------------------------------------------------

test("clinical notes decrypt per row and never fail the whole record", () => {
  const source = readRepoFile("src/actions/clinical-notes.ts");
  const cryptoSource = readRepoFile("src/lib/clinical-crypto.ts");

  const fnStart = source.indexOf("export async function getClinicalNotesForPatientAction");
  assert.ok(fnStart !== -1);
  const body = source.slice(fnStart, source.indexOf("export async function createClinicalNoteAction"));

  assert.match(body, /try \{\s*\n\s*content = decryptClinicalText\(/, "cada nota deve ter try/catch próprio");
  assert.match(body, /catch \(error\) \{/, "falha de descriptografia deve ser capturada por linha");
  assert.match(body, /undecryptableCount/, "o resumo deve informar quantas notas falharam");
  assert.match(body, /decryptionFailed: true/, "a nota deve ser sinalizada na resposta");

  // O placeholder precisa ser explícito, não vazar ciphertext/stack e ficar fora do módulo "use server".
  assert.match(cryptoSource, /export const CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER/);
  assert.match(cryptoSource, /Não foi possível abrir esta evolução/);
  assert.match(body, /CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER/);
});

// ---------------------------------------------------------------------------
// BUG-16 — WinAnsi encoding dropped every character above 0xFF.
// ---------------------------------------------------------------------------
test("receipt PDF keeps accented and typographic characters instead of blanking them", async () => {
  const { generateReceiptPdfBytes } = await import("../tax-utils");
  const pdf = generateReceiptPdfBytes({
    receiptNumber: "2026/0001",
    professionalName: "Ana Júlia Conceição — CRP 06/123456",
    professionalTitle: "Psicóloga Clínica",
    professionalRegistry: "06/123456",
    professionalCpf: "52998224725",
    patientName: "José da Silva – Ação & Cia",
    patientCpf: "11144477735",
    sessionDate: new Date("2026-03-10T18:00:00-03:00"),
    durationMinutes: 50,
    priceCents: 25000,
    issuedAt: new Date("2026-03-10T19:00:00-03:00"),
  }).toString("latin1");

  // The em dash (U+2014) used to become a space; now it prints as a hyphen.
  assert.ok(pdf.includes("Ana J\\372lia"), "acento em 'Júlia' sumiu do recibo");
  assert.ok(pdf.includes("Concei\\347\\343o"), "cedilha/til em 'Conceição' sumiu do recibo");
  assert.ok(pdf.includes("Jos\\351"), "acento em 'José' sumiu do recibo");
  assert.ok(pdf.includes("A\\347\\343o"), "acento em 'Ação' sumiu do recibo");
  assert.ok(pdf.includes("Ana J\\372lia Concei\\347\\343o - CRP"), "travessão não virou hífen");
  assert.ok(pdf.includes("Jos\\351 da Silva - A\\347\\343o"), "travessão ainda está sendo descartado");
});

// ---------------------------------------------------------------------------
// BUG-09 — ADMIN_EMAILS was re-parsed on every isAdminEmail call (~20 request paths).
// ---------------------------------------------------------------------------
test("getAdminEmails memoizes by raw value and never leaks a stale list", async () => {
  const { getAdminEmails, isAdminEmail } = await import("../admin-auth");

  const first = getAdminEmails("Admin@Example.test, second@example.test");
  assert.ok(first.has("admin@example.test"));
  assert.equal(getAdminEmails("Admin@Example.test, second@example.test"), first, "não memoizou");

  // A different raw value (hot reload, test override, env change) must miss the cache.
  const second = getAdminEmails("third@example.test");
  assert.notEqual(second, first);
  assert.ok(second.has("third@example.test") && !second.has("admin@example.test"));

  assert.equal(isAdminEmail("ADMIN@example.test ", "admin@example.test"), true);
  assert.equal(isAdminEmail("nobody@example.test", "admin@example.test"), false);
  assert.equal(isAdminEmail("admin@example.test", ""), false, "sem ADMIN_EMAILS deve falhar fechado");
});

// ---------------------------------------------------------------------------
// BUG-06 — a lost Stripe webhook left paying customers on FREE (and refunded ones on PRO).
// ---------------------------------------------------------------------------
test("stripe reconciliation cron exists, is authenticated, and is scheduled", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(__dirname, "../../..");

  const route = fs.readFileSync(path.join(root, "src/app/api/cron/stripe-reconcile/route.ts"), "utf8");
  const helper = fs.readFileSync(path.join(root, "src/lib/stripe-reconcile.ts"), "utf8");
  assert.ok(route.includes("verifyCronSecret"), "cron sem verificação de segredo");
  assert.ok(route.includes("CRON_SECRET"), "cron não exige CRON_SECRET configurado");
  assert.ok(route.includes("reconcileStripeSubscriptions"), "cron não delega para reconcileStripeSubscriptions");
  assert.ok(helper.includes("syncSubscriptionFromStripe"), "reconciliação não reaproveita o sync do webhook");
  assert.ok(helper.includes("stripeSubscriptionId: { not: null }"), "reconciliação deve pular quem nunca assinou");
  assert.ok(helper.includes("RECONCILE_LOOKAHEAD_MS"), "reconciliação precisa limitar a janela de checagem");

  const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8")) as {
    crons?: Array<{ path: string; schedule: string }>;
  };
  const scheduled = (vercel.crons ?? []).map((c) => c.path);
  assert.ok(scheduled.includes("/api/cron/stripe-reconcile"), "cron não está agendado no vercel.json");
  for (const entry of vercel.crons ?? []) {
    assert.match(entry.schedule, /^[\d*\/,\- ]+$/, `expressão cron inválida: ${entry.schedule}`);
  }
});

test("reconciliation skips cleanly when Stripe is not configured", async () => {
  const previous = process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try {
    const { reconcileStripeSubscriptions } = await import("../stripe-reconcile");
    const summary = await reconcileStripeSubscriptions();
    assert.equal(summary.skippedNoConfig, true);
    assert.equal(summary.checked, 0);
    assert.equal(summary.repaired, 0);
  } finally {
    if (previous === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = previous;
  }
});

// ---------------------------------------------------------------------------
// BUG-05 (opção A) — CRP pendente não abre o workspace, e a recusa é explicada.
// ---------------------------------------------------------------------------
test("workspace access requires an approved CRP, not just a well-formed one", async () => {
  const { canAccessProfessionalWorkspace, explainProfessionalWorkspaceDenial } = await import(
    "../professional-access"
  );

  const base = { role: "PROFESSIONAL" as const, crpCode: "06/123456", professionalRegistry: "06/123456" };

  assert.equal(canAccessProfessionalWorkspace({ ...base, crpVerificationStatus: "VERIFIED" }), true);
  assert.equal(canAccessProfessionalWorkspace({ ...base, crpVerificationStatus: "UNSUBMITTED" }), true);
  assert.equal(canAccessProfessionalWorkspace(base), true, "sem status deve manter compatibilidade");

  // O bug: CRP sintaticamente válido mas ainda em análise abria o painel e barrava toda edição.
  assert.equal(canAccessProfessionalWorkspace({ ...base, crpVerificationStatus: "SUBMITTED" }), false);
  assert.equal(canAccessProfessionalWorkspace({ ...base, crpVerificationStatus: "REJECTED" }), false);

  // Admin nunca é barrado por CRP.
  assert.equal(
    canAccessProfessionalWorkspace({ ...base, isAdmin: true, crpVerificationStatus: "REJECTED" }),
    true
  );

  // A recusa precisa ter um motivo explícito para a UI mostrar a tela certa.
  assert.equal(explainProfessionalWorkspaceDenial({ ...base, crpVerificationStatus: "SUBMITTED" }), "CRP_PENDING");
  assert.equal(explainProfessionalWorkspaceDenial({ ...base, crpVerificationStatus: "REJECTED" }), "CRP_REJECTED");
  assert.equal(explainProfessionalWorkspaceDenial({ ...base, crpVerificationStatus: "VERIFIED" }), null);
  assert.equal(explainProfessionalWorkspaceDenial({ role: "PATIENT" }), "NOT_A_PROFESSIONAL");
  assert.equal(explainProfessionalWorkspaceDenial(null), "NOT_AUTHENTICATED");
});

test("the pending-CRP screen exists, is protected, and the guard redirects to it", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(__dirname, "../../..");

  const page = fs.readFileSync(path.join(root, "src/app/(main)/crp-em-analise/page.tsx"), "utf8");
  assert.ok(page.includes("canAccessProfessional"), "página não redireciona quem já foi aprovado");
  assert.ok(page.includes("/painel"), "página não devolve admin/aprovado para o painel");

  const routeAccess = fs.readFileSync(path.join(root, "src/lib/route-access.ts"), "utf8");
  assert.ok(routeAccess.includes('"/crp-em-analise"'), "rota não está protegida no middleware");

  const server = fs.readFileSync(path.join(root, "src/lib/professional-access.server.ts"), "utf8");
  assert.ok(server.includes('CRP_PENDING: "/crp-em-analise"'), "guard não redireciona para a tela de análise");
  assert.ok(server.includes('CRP_REJECTED: "/crp-em-analise?estado=rejeitado"'), "guard não sinaliza recusa");
});

test("public booking pages do not accept bookings while the CRP is pending", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(__dirname, "../../..");
  const booking = fs.readFileSync(path.join(root, "src/actions/booking.ts"), "utf8");

  assert.ok(booking.includes("isBookingPagePublishable"), "booking não checa o CRP");
  assert.ok(
    (booking.match(/isBookingPagePublishable\(configRow\)/g) ?? []).length >= 2,
    "os dois caminhos públicos de agendamento precisam do mesmo guard"
  );
});

// ---------------------------------------------------------------------------
// Pré-análise de CRP — a IA precisa ser chamada, ler o anexo e o resultado chegar ao card.
// ---------------------------------------------------------------------------
test("CRP pre-check reads the attachment and classifies a matching document as MATCH", async () => {
  const { evaluateCrpAiCheckResult } = await import("../crp-validation");

  const match = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: "06/123456",
      extractedName: "Maria Oliveira Santos",
      confidence: "high",
      notes: "Carteira com nome e CRP legíveis.",
    },
    "06/123456",
    "Maria Oliveira Santos"
  );
  assert.equal(match.status, "MATCH");

  // CRP divergente nunca pode ser aprovado pela IA.
  const wrongCrp = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: "06/999999",
      extractedName: "Maria Oliveira Santos",
      confidence: "high",
      notes: "",
    },
    "06/123456",
    "Maria Oliveira Santos"
  );
  assert.equal(wrongCrp.status, "MISMATCH");

  // Nome de outra pessoa é divergência, mesmo com o CRP certo.
  const wrongName = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: true,
      extractedCrpCode: "06/123456",
      extractedName: "Joao Pereira Lima",
      confidence: "high",
      notes: "",
    },
    "06/123456",
    "Maria Oliveira Santos"
  );
  assert.equal(wrongName.status, "MISMATCH");

  // Documento que não é do CRP é divergência.
  const notCrp = evaluateCrpAiCheckResult(
    {
      isOfficialCrpDocument: false,
      extractedCrpCode: null,
      extractedName: null,
      confidence: "high",
      notes: "É um ícone de aplicativo.",
    },
    "06/123456",
    "Maria Oliveira Santos"
  );
  assert.equal(notCrp.status, "MISMATCH");
});

test("the pre-check sends the document bytes to the model and never drops the MIME type", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(__dirname, "../../..");
  const src = fs.readFileSync(path.join(root, "src/lib/crp-ai-check.ts"), "utf8");

  // O anexo precisa ir como conteúdo multimodal (imagem ou documento PDF), não só como texto.
  assert.ok(src.includes('type: "image"'), "imagem não é enviada ao modelo");
  assert.ok(src.includes('type: "document"'), "PDF não é enviado ao modelo");
  assert.ok(src.includes('mime_type: "application/pdf"'), "PDF precisa declarar o MIME");
  assert.ok(src.includes("base64Data"), "bytes do anexo não são extraídos do data URL");
  assert.ok(!src.includes("GEMINI_API_KEY="), "chave não pode aparecer em log");

  // O orçamento tem de caber no prazo do chamador, senão a análise é sempre descartada.
  assert.ok(src.includes("CRP_AI_TOTAL_BUDGET_MS"), "sem orçamento total");
  assert.ok(src.includes("CRP_AI_ATTEMPT_TIMEOUT_MS"), "sem timeout por tentativa");
  assert.ok(!src.includes("timeout_ms: 15_000"), "timeout maior que o do chamador voltou");

  for (const caller of ["src/actions/auth.ts", "src/actions/directory.ts"]) {
    const text = fs.readFileSync(path.join(root, caller), "utf8");
    assert.ok(!text.includes("resolve(null), 8_000)"), `${caller} ainda corta a IA em 8s`);
  }
});

test("use-server modules export only async functions and API routes export only valid Next.js handlers", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const root = path.resolve(__dirname, "../../..");

  const actionsDir = path.join(root, "src/actions");
  for (const file of fs.readdirSync(actionsDir)) {
    if (!file.endsWith(".ts")) continue;
    const content = fs.readFileSync(path.join(actionsDir, file), "utf8");
    if (!/^\s*["']use server["'];/m.test(content)) continue;
    assert.doesNotMatch(
      content,
      /^export\s+(?:const|let|var|class|function)\s+/m,
      `${file} ("use server") só pode exportar funções async (plus types/interfaces)`
    );
  }

  const allowedRouteExports = new Set([
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "HEAD",
    "OPTIONS",
    "runtime",
    "dynamic",
    "revalidate",
    "fetchCache",
    "preferredRegion",
    "maxDuration",
  ]);
  const apiDir = path.join(root, "src/app/api");
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : entry.name === "route.ts" ? [full] : [];
    });

  for (const routeFile of walk(apiDir)) {
    const content = fs.readFileSync(routeFile, "utf8");
    const matches = content.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_]+)/gm);
    for (const match of matches) {
      assert.ok(
        allowedRouteExports.has(match[1]),
        `${path.relative(root, routeFile)} exporta "${match[1]}", inválido em Route Handler do Next.js`
      );
    }
  }
});
