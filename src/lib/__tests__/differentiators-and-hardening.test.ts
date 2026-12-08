import test from "node:test";
import assert from "node:assert/strict";
import {
  computeCrc16Ccitt,
  generatePixBrCode,
  isValidPixKey,
  normalizePixKey,
  pixSettingsSchema,
  sanitizePixAscii,
} from "../pix-brcode";
import { buildWhatsAppMessage } from "../assistant-utils";
import { buildAutomatedReminderText } from "../whatsapp-cloud";
import {
  checkRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
  resetRateLimitStore,
} from "../rate-limit";
import { resolveClinicalEncryptionKey } from "../clinical-crypto";
import { computeProactiveCopilotInsights } from "../copilot-insights";
import {
  buildAccountExportCsv,
  buildAccountExportJson,
  type FullAccountExportPayload,
} from "../account-export";
import {
  OFFLINE_TODAY_CACHE_KEY,
  buildTodayOfflineSnapshot,
  loadTodayOfflineSnapshot,
  saveTodayOfflineSnapshot,
} from "../pwa-offline";
import {
  buildPasswordResetEmailContent,
  isTransactionalEmailConfigured,
  sendPasswordResetEmail,
} from "../email";
import { buildUTC3Date } from "../date-utils";

test("Pix BR Code generator builds valid EMVCo Copia e Cola payloads with exact CRC16-CCITT and amount", () => {
  assert.equal(isValidPixKey("dra.camila@clinica.com"), true);
  assert.equal(isValidPixKey("52998224725"), true);
  assert.equal(isValidPixKey("+5511999998888"), true);
  assert.equal(isValidPixKey("123e4567-e89b-12d3-a456-426614174000"), true);
  assert.equal(isValidPixKey("chave-invalida"), false);
  assert.equal(isValidPixKey("11111111111"), false);

  const parsedPix = pixSettingsSchema.safeParse({
    pixKey: "DRA.CAMILA@Clinica.com",
    pixReceiverName: "Dra. Camila Silva",
    pixCity: "São Paulo",
  });
  assert.equal(parsedPix.success, true);
  if (parsedPix.success) {
    assert.equal(parsedPix.data.pixKey, "dra.camila@clinica.com");
  }

  const brCode = generatePixBrCode({
    pixKey: "dra.camila@clinica.com",
    receiverName: "Dra. Camila Silva",
    city: "São Paulo",
    amountCents: 25050,
    txid: "MARCAI0001",
  });
  assert.ok(brCode);
  assert.ok(brCode.startsWith("000201"));
  assert.ok(brCode.includes("br.gov.bcb.pix"));
  assert.ok(brCode.includes("5303986"));
  assert.ok(brCode.includes("5406250.50"));
  assert.ok(brCode.includes("5802BR"));
  assert.ok(brCode.includes("SAO PAULO"));
  assert.ok(brCode.includes("MARCAI0001"));

  // Verify embedded trailing CRC16 matches recomputed CRC16
  const bodyBeforeCrc = brCode.slice(0, -4);
  const embeddedCrc = brCode.slice(-4);
  assert.equal(embeddedCrc, computeCrc16Ccitt(bodyBeforeCrc));

  // Pix edge cases: empty key -> null, amountCents<=0 omits tag 54, default txid "***", CNPJ/description/sanitize
  assert.equal(generatePixBrCode({ pixKey: "   " }), null);
  assert.equal(isValidPixKey("11.222.333/0001-81"), true);
  assert.equal(isValidPixKey("00000000000000"), false);
  assert.equal(normalizePixKey("529.982.247-25"), "52998224725");
  assert.equal(normalizePixKey("+55 (21) 98888-7777"), "+5521988887777");
  assert.equal(sanitizePixAscii("São José!!!", 25, "FALLBACK"), "SAO JOSE");
  assert.equal(sanitizePixAscii("   ", 25, "FALLBACK"), "FALLBACK");

  const noAmountCode = generatePixBrCode({
    pixKey: "dra.camila@clinica.com",
    amountCents: 0,
    description: "Sessão Clínica",
  });
  assert.ok(noAmountCode);
  assert.equal(noAmountCode.includes("5404"), false);
  assert.ok(noAmountCode.includes("0503***"));
  assert.ok(noAmountCode.includes("SESSAO CLINICA"));
  assert.equal(noAmountCode.slice(-4), computeCrc16Ccitt(noAmountCode.slice(0, -4)));
});

test("Neutral CFP reminder copy omits clinical terms and Pix payment messages embed Copia e Cola", () => {
  const apptDate = buildUTC3Date(2026, 11, 7, 14, 0);

  const neutralConfirm = buildWhatsAppMessage(
    "confirm",
    { name: "Marina", date: apptDate },
    { neutralCopy: true }
  );
  assert.ok(neutralConfirm.includes("compromisso"));
  assert.equal(neutralConfirm.toLowerCase().includes("sessão"), false);

  const neutralAuto = buildAutomatedReminderText({
    patientName: "Marina Albuquerque",
    date: apptDate,
    clinicName: "Clínica de Psicologia",
    neutralCopy: true,
  });
  assert.ok(neutralAuto.includes("compromisso agendado"));
  assert.equal(neutralAuto.toLowerCase().includes("psicologia"), false);
  assert.equal(neutralAuto.toLowerCase().includes("atendimento"), false);

  const pixPaymentMsg = buildWhatsAppMessage(
    "payment",
    { name: "Marina", date: apptDate, priceCents: 20000 },
    {
      neutralCopy: true,
      pixKey: "dra.camila@clinica.com",
      pixReceiverName: "Dra. Camila",
      pixCity: "São Paulo",
      appointmentId: "appt-abc-123",
    }
  );
  assert.ok(pixPaymentMsg.includes("Chave Pix: dra.camila@clinica.com"));
  assert.ok(pixPaymentMsg.includes("Pix Copia e Cola:"));
  assert.ok(pixPaymentMsg.includes("000201"));
  assert.ok(pixPaymentMsg.includes("5406200.00"));
  assert.equal(pixPaymentMsg.includes("posso enviar a chave Pix"), false);
});

test("Sliding-window rate limiter enforces limits, window expiration, and IP extraction", () => {
  resetRateLimitStore();
  const t0 = 1_700_000_000_000;

  assert.equal(checkRateLimit("test:bucket", { limit: 2, windowMs: 10_000 }, t0).allowed, true);
  assert.equal(checkRateLimit("test:bucket", { limit: 2, windowMs: 10_000 }, t0 + 1000).allowed, true);

  const blocked = checkRateLimit("test:bucket", { limit: 2, windowMs: 10_000 }, t0 + 2000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 8);
  assert.ok(formatRateLimitMessage(blocked.retryAfterSeconds).includes("segundo"));
  assert.ok(formatRateLimitMessage(120).includes("2 minuto"));

  // After window slides past t0, allowed again
  assert.equal(checkRateLimit("test:bucket", { limit: 2, windowMs: 10_000 }, t0 + 10_500).allowed, true);

  const fakeHeaders = new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" });
  assert.equal(getClientIpFromHeaders(fakeHeaders), "203.0.113.10");
  assert.equal(getClientIpFromHeaders(new Headers({ "x-real-ip": "198.51.100.7" })), "198.51.100.7");
  assert.equal(getClientIpFromHeaders(new Headers()), "unknown");
});

test("resolveClinicalEncryptionKey fails closed in production when dedicated key is missing", () => {
  const prevDedicated = process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
  const prevAuth = process.env.AUTH_SECRET;
  try {
    delete process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
    process.env.AUTH_SECRET = "dev-auth-secret-should-not-be-used-in-prod";

    // Development allows fallback to AUTH_SECRET
    assert.equal(resolveClinicalEncryptionKey(undefined, "development").length, 32);

    // Production MUST fail closed even when AUTH_SECRET is set
    assert.throws(
      () => resolveClinicalEncryptionKey(undefined, "production"),
      /required in production/i
    );

    // Production succeeds when dedicated key is provided
    assert.equal(
      resolveClinicalEncryptionKey("a".repeat(64), "production").length,
      32
    );
  } finally {
    if (prevDedicated === undefined) delete process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
    else process.env.CLINICAL_NOTES_ENCRYPTION_KEY = prevDedicated;
    if (prevAuth === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuth;
  }
});

test("computeProactiveCopilotInsights detects churn risk (>=21d absent) and prioritizes adjacent gap slots", () => {
  const now = buildUTC3Date(2026, 11, 7, 9, 0); // Monday Dec 7, 2026 09:00 UTC-3
  const insights = computeProactiveCopilotInsights({
    now,
    scheduleConfig: {
      workStartMinutes: 600, // 10:00
      workEndMinutes: 780, // 13:00
      slotDurationMinutes: 60,
      workingDays: [1, 2, 3, 4, 5],
    },
    appointments: [
      {
        id: "old-churn",
        name: "Marina Silva",
        patientId: "p-marina",
        phone: "(00) 90000-0001",
        date: buildUTC3Date(2026, 10, 10, 10, 0), // 27 days ago, no upcoming
        durationMinutes: 60,
      },
      {
        id: "active-patient-past",
        name: "Bruno Matias",
        patientId: "p-bruno",
        date: buildUTC3Date(2026, 10, 1, 10, 0),
        durationMinutes: 60,
      },
      {
        id: "active-patient-future",
        name: "Bruno Matias",
        patientId: "p-bruno",
        date: buildUTC3Date(2026, 11, 7, 11, 0), // Today at 11:00 -> NOT churn risk, creates adjacent gap at 10:00 & 12:00
        durationMinutes: 60,
      },
    ],
  });

  assert.equal(insights.churnRisks.length, 1);
  assert.equal(insights.churnRisks[0].patientName, "Marina Silva");
  assert.ok(insights.churnRisks[0].daysSinceLastSession >= 26);
  assert.ok(insights.gapSuggestions.length > 0);
  assert.equal(insights.gapSuggestions[0].isAdjacentGap, true);
  assert.equal(insights.gapSuggestions[0].suggestedPatientName, "Marina Silva");
  assert.ok(insights.promptSummary.includes("Marina Silva"));

  // Cancelled appointments ignored; neutral CFP copy omits "sessão"; empty agenda summarizes cleanly
  const neutralInsights = computeProactiveCopilotInsights({
    now,
    neutralCopy: true,
    appointments: [
      {
        id: "cancelled-only",
        name: "Paciente Cancelado",
        date: buildUTC3Date(2026, 9, 1, 10, 0),
        confirmationStatus: "CANCELLED",
      },
      {
        id: "churn-by-name",
        name: "  Clara   Mendes ",
        date: buildUTC3Date(2026, 10, 1, 10, 0),
      },
    ],
  });
  assert.equal(neutralInsights.churnRisks.length, 1);
  assert.equal(neutralInsights.churnRisks[0].patientName, "Clara   Mendes");
  assert.equal(
    neutralInsights.churnRisks[0].suggestedReengagementMessage.toLowerCase().includes("sessão"),
    false
  );

  const emptyInsights = computeProactiveCopilotInsights({ now, appointments: [] });
  assert.equal(emptyInsights.churnRisks.length, 0);
  assert.ok(emptyInsights.promptSummary.includes("Nenhum paciente em risco"));
});

test("Full account export formats JSON and UTF-8 BOM CSV, and offline snapshot filters today in UTC-3", () => {
  const payload: FullAccountExportPayload = {
    schemaVersion: "1.0",
    exportedAt: "2026-12-07T12:00:00.000Z",
    timezone: "America/Sao_Paulo (UTC-3)",
    account: {
      name: "Dra. Camila",
      email: "camila@clinica.com",
      clinicName: "Clínica Equilíbrio",
      professionalTitle: "Psicóloga",
      professionalRegistry: "CRP 06/123456",
      professionalCpf: "52998224725",
      bookingSlug: "dra-camila",
      pixKey: "camila@clinica.com",
      whatsappNeutralCopy: true,
    },
    totals: { patients: 1, appointments: 1, clinicalNotes: 1, blockedSlots: 0 },
    patients: [
      {
        id: "p1",
        name: "Marina Silva",
        phone: "(00) 90000-0000",
        email: "marina@example.com",
        cpf: "52998224725",
        defaultPriceCents: 20000,
        packageCredits: 3,
        packageTotal: 4,
        notes: null,
        createdAt: "2026-12-01T15:00:00.000Z",
      },
    ],
    appointments: [
      {
        id: "a1",
        patientId: "p1",
        name: "Marina Silva",
        date: buildUTC3Date(2026, 11, 7, 14, 0).toISOString(),
        dateUTC3: "07/12/26",
        hourUTC3: "14:00h",
        durationMinutes: 50,
        isPaid: true,
        priceCents: 20000,
        priceBRL: "R$ 200,00",
        confirmationStatus: "CONFIRMED",
        phone: "(00) 90000-0000",
        meetLink: "https://meet.google.com/abc-defg-hij",
        notes: "Sessão produtiva",
      },
    ],
    clinicalNotes: [
      {
        id: "n1",
        patientId: "p1",
        patientName: "Marina Silva",
        appointmentId: "a1",
        sessionDate: buildUTC3Date(2026, 11, 7, 14, 0).toISOString(),
        sessionDateUTC3: "07/12/26",
        title: "Evolução 01",
        content: "Paciente relatou melhora significativa; segue plano.",
        createdAt: "2026-12-07T18:00:00.000Z",
      },
    ],
    blockedSlots: [],
  };

  const json = buildAccountExportJson(payload);
  assert.equal(JSON.parse(json).totals.clinicalNotes, 1);

  const csv = buildAccountExportCsv(payload);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes("PACIENTE;p1;Marina Silva"));
  assert.ok(csv.includes("AGENDAMENTO;a1;Marina Silva"));
  assert.ok(csv.includes("PRONTUARIO;n1;Marina Silva"));
  assert.ok(csv.includes('"Evolução 01: Paciente relatou melhora significativa; segue plano."'));

  const now = buildUTC3Date(2026, 11, 7, 10, 0);
  const snapshot = buildTodayOfflineSnapshot(
    [
      { id: "today-late", name: "Marina", date: buildUTC3Date(2026, 11, 7, 22, 0), durationMinutes: 50, isPaid: true },
      { id: "today-early", name: "Ana", date: buildUTC3Date(2026, 11, 7, 9, 0), durationMinutes: 60, isPaid: false },
      { id: "tomorrow-1", name: "Bruno", date: buildUTC3Date(2026, 11, 8, 10, 0), durationMinutes: 60, isPaid: false },
    ],
    now
  );
  assert.equal(snapshot.dateIsoKey, "2026-12-07");
  assert.equal(snapshot.appointments.length, 2);
  assert.equal(snapshot.appointments[0].hourLabel, "09:00h");
  assert.equal(snapshot.appointments[0].confirmationStatus, "PENDING");
  assert.equal(snapshot.appointments[1].hourLabel, "22:00h");

  // SSR-safe no-op when window is undefined
  saveTodayOfflineSnapshot(snapshot);
  assert.equal(loadTodayOfflineSnapshot(), null);

  // Browser localStorage round-trip, corrupted JSON, malformed payload, and QuotaExceededError
  const store = new Map<string, string>();
  const mockWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = mockWindow;
  try {
    saveTodayOfflineSnapshot(snapshot);
    const loaded = loadTodayOfflineSnapshot();
    assert.deepEqual(loaded, snapshot);

    // Corrupted JSON returns null safely
    store.set(OFFLINE_TODAY_CACHE_KEY, "{bad-json");
    assert.equal(loadTodayOfflineSnapshot(), null);

    // Malformed shape (appointments not array) returns null safely
    store.set(
      OFFLINE_TODAY_CACHE_KEY,
      JSON.stringify({ savedAt: now.toISOString(), dateIsoKey: "2026-12-07", appointments: "nope" })
    );
    assert.equal(loadTodayOfflineSnapshot(), null);

    // QuotaExceededError on setItem is swallowed silently
    mockWindow.localStorage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    assert.doesNotThrow(() => saveTodayOfflineSnapshot(snapshot));
  } finally {
    if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test("Password reset transactional email escapes XSS in firstName, validates Resend request, and handles fallbacks", async () => {
  // No space before <script> so firstName actually carries the hostile characters into HTML escaping
  const built = buildPasswordResetEmailContent({
    to: "doc@clinica.com",
    recipientName: "<script>Ana&co</script> Silva",
    resetUrl: 'https://marcai.app/recover-password?token="abc"',
  });
  assert.ok(built.subject.includes("Marcaí"));
  assert.ok(built.html.includes("&lt;script&gt;Ana&amp;co&lt;/script&gt;"));
  assert.ok(built.html.includes("https://marcai.app/recover-password?token=&quot;abc&quot;"));
  assert.equal(built.html.includes("<script>"), false);

  const defaultName = buildPasswordResetEmailContent({
    to: "doc@clinica.com",
    recipientName: "   ",
    resetUrl: "https://marcai.app/recover-password?token=abc",
  });
  assert.ok(defaultName.text.includes("Olá, Profissional!"));

  const prevResend = process.env.RESEND_API_KEY;
  try {
    delete process.env.RESEND_API_KEY;
    assert.equal(isTransactionalEmailConfigured(), false);
    process.env.RESEND_API_KEY = "re_test_flag";
    assert.equal(isTransactionalEmailConfigured(), true);
  } finally {
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
  }

  // Dev fallback without API key (silence expected dev console output)
  const origInfo = console.info;
  const origWarn = console.warn;
  console.info = () => {};
  console.warn = () => {};
  try {
    const devRes = await sendPasswordResetEmail(
      { to: "doc@clinica.com", resetUrl: "http://localhost:3000/recover-password?token=123" },
      { apiKey: "", nodeEnv: "development" }
    );
    assert.equal(devRes.provider, "dev-console");
    assert.equal(devRes.sent, false);

    // Production without API key -> unconfigured
    const prodUnconf = await sendPasswordResetEmail(
      { to: "doc@clinica.com", resetUrl: "https://marcai.app/recover-password?token=123" },
      { apiKey: "", nodeEnv: "production" }
    );
    assert.equal(prodUnconf.provider, "unconfigured");
  } finally {
    console.info = origInfo;
    console.warn = origWarn;
  }

  // Mocked Resend API success — assert actual URL, Authorization header, and payload
  let capturedUrl = "";
  let capturedAuth = "";
  let capturedBody: Record<string, unknown> = {};
  const sentRes = await sendPasswordResetEmail(
    { to: "doc@clinica.com", resetUrl: "https://marcai.app/recover-password?token=123" },
    {
      apiKey: "re_test_123",
      from: "Marcaí <noreply@marcai.app>",
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(url);
        capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? "");
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
      }) as typeof fetch,
    }
  );
  assert.equal(sentRes.sent, true);
  assert.equal(sentRes.provider, "resend");
  assert.equal(sentRes.messageId, "email_123");
  assert.equal(capturedUrl, "https://api.resend.com/emails");
  assert.equal(capturedAuth, "Bearer re_test_123");
  assert.deepEqual(capturedBody.to, ["doc@clinica.com"]);
  assert.equal(capturedBody.from, "Marcaí <noreply@marcai.app>");

  // Non-JSON 502 error response falls back cleanly to status message
  const badGatewayRes = await sendPasswordResetEmail(
    { to: "doc@clinica.com", resetUrl: "https://marcai.app/recover-password?token=123" },
    {
      apiKey: "re_test_123",
      fetchImpl: (async () => new Response("<html>Bad Gateway</html>", { status: 502 })) as typeof fetch,
    }
  );
  assert.equal(badGatewayRes.sent, false);
  assert.equal(badGatewayRes.provider, "resend");
  assert.ok(badGatewayRes.errorMessage?.includes("502"));

  const errRes = await sendPasswordResetEmail(
    { to: "doc@clinica.com", resetUrl: "https://marcai.app/recover-password?token=123" },
    {
      apiKey: "re_test_123",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ message: "Domain not verified" }), { status: 422 })) as typeof fetch,
    }
  );
  assert.equal(errRes.sent, false);
  assert.equal(errRes.provider, "resend");
  assert.equal(errRes.errorMessage, "Domain not verified");

  const netErr = await sendPasswordResetEmail(
    { to: "doc@clinica.com", resetUrl: "https://marcai.app/recover-password?token=123" },
    {
      apiKey: "re_test_123",
      fetchImpl: (async () => {
        throw new Error("ECONNRESET");
      }) as typeof fetch,
    }
  );
  assert.equal(netErr.sent, false);
  assert.equal(netErr.provider, "resend");
  assert.equal(netErr.errorMessage, "ECONNRESET");
});
