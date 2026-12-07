import test from "node:test";
import assert from "node:assert/strict";
import {
  computeCrc16Ccitt,
  generatePixBrCode,
  isValidPixKey,
  pixSettingsSchema,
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
import { buildTodayOfflineSnapshot } from "../pwa-offline";
import {
  buildPasswordResetEmailContent,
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
      { id: "today-1", name: "Marina", date: buildUTC3Date(2026, 11, 7, 15, 0), durationMinutes: 50, isPaid: true },
      { id: "tomorrow-1", name: "Bruno", date: buildUTC3Date(2026, 11, 8, 10, 0), durationMinutes: 60, isPaid: false },
    ],
    now
  );
  assert.equal(snapshot.dateIsoKey, "2026-12-07");
  assert.equal(snapshot.appointments.length, 1);
  assert.equal(snapshot.appointments[0].hourLabel, "15:00h");
});

test("Password reset transactional email builds PT-BR templates and dispatches via Resend or dev fallback", async () => {
  const built = buildPasswordResetEmailContent({
    to: "doc@clinica.com",
    recipientName: "Dra. Camila",
    resetUrl: "https://marcai.app/recover-password?token=abc",
  });
  assert.ok(built.subject.includes("Marcaí"));
  assert.ok(built.html.includes("https://marcai.app/recover-password?token=abc"));
  assert.ok(built.text.includes("Dra."));

  // Dev fallback without API key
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

  // Mocked Resend API dispatch
  const sentRes = await sendPasswordResetEmail(
    { to: "doc@clinica.com", resetUrl: "https://marcai.app/recover-password?token=123" },
    {
      apiKey: "re_test_123",
      from: "Marcaí <noreply@marcai.app>",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ id: "email_123" }), { status: 200 })) as typeof fetch,
    }
  );
  assert.equal(sentRes.sent, true);
  assert.equal(sentRes.provider, "resend");
  assert.equal(sentRes.messageId, "email_123");
});
