import test from "node:test";
import assert from "node:assert/strict";
import { buildAccountExportCsv, type FullAccountExportPayload } from "@/modules/patients/application/account-export";
import { buildReceitaSaudeCsv } from "@/modules/tax/application/tax-utils";
import { decryptClinicalText, encryptClinicalText } from "@/modules/clinical/infrastructure/clinical-crypto";
import {
  checkDistributedRateLimit,
  getClientIpFromHeaders,
  resetRateLimitStore,
} from "@/shared/security/rate-limit";
import {
  getCitiesForUf,
  isValidBrazilCity,
  matchValidBrazilCity,
} from "@/shared/locale/brazil/cities";
import { filterDirectoryProfessionals } from "@/modules/directory/domain/directory-utils";
import { validateServerEnv } from "@/shared/config/env";
import {
  sanitizeCopilotProposedActionWithReason,
} from "@/modules/assistant/application/copilot-engine";
import { buildUTC3Date } from "@/shared/datetime/date-utils";

test("CSV exports neutralize spreadsheet formula injection prefixes (=, +, -, @)", () => {
  const payload: FullAccountExportPayload = {
    schemaVersion: "1.0",
    exportedAt: "2026-12-13T12:00:00.000Z",
    timezone: "America/Sao_Paulo (UTC-3)",
    account: {
      name: "Dra. Ana",
      email: "ana@example.test",
      clinicName: "Clínica Ana",
      professionalTitle: "Psicóloga",
      professionalRegistry: "CRP 06/123456",
      professionalCpf: "52998224725",
      bookingSlug: "dra-ana",
      pixKey: null,
      whatsappNeutralCopy: false,
    },
    totals: { patients: 1, appointments: 0, clinicalNotes: 0, blockedSlots: 0 },
    patients: [
      {
        id: "p1",
        name: "=CMD|' /C calc'!A0",
        phone: "+5511999998888",
        email: "@evil.test",
        cpf: null,
        defaultPriceCents: 20000,
        packageCredits: 0,
        packageTotal: 0,
        notes: "-1+1",
        createdAt: "2026-12-13T15:00:00.000Z",
      },
    ],
    appointments: [],
    clinicalNotes: [],
    blockedSlots: [],
  };

  const accountCsv = buildAccountExportCsv(payload);
  assert.ok(accountCsv.includes("'=CMD|' /C calc'!A0"));
  assert.ok(accountCsv.includes("'-1+1"));

  const receitaCsv = buildReceitaSaudeCsv(
    [
      {
        appointmentId: "appt-1",
        receiptNumber: "REC-01",
        paymentDate: buildUTC3Date(2026, 11, 13, 10, 0),
        sessionDate: buildUTC3Date(2026, 11, 13, 10, 0),
        patientName: "+HYPERLINK(\"http://evil\")",
        patientCpf: null,
        priceCents: 20000,
      },
    ],
    { name: "Dra. Ana", cpf: null, registry: "CRP 06/123456" },
  );
  assert.ok(receitaCsv.includes("'+HYPERLINK"));
});

test("decryptClinicalText rejects truncated IV or authTag buffers", () => {
  const key = "b".repeat(64);
  const enc = encryptClinicalText("Evolução confidencial", "u1:p1", key);

  assert.throws(
    () =>
      decryptClinicalText(
        { ...enc, iv: Buffer.from("short").toString("base64") },
        "u1:p1",
        key,
      ),
    /IV length/,
  );

  assert.throws(
    () =>
      decryptClinicalText(
        { ...enc, authTag: Buffer.from("shorttag").toString("base64") },
        "u1:p1",
        key,
      ),
    /authentication tag length/,
  );
});

test("checkDistributedRateLimit falls back to in-memory store when Upstash is unset and getClientIpFromHeaders prefers x-vercel-forwarded-for", async () => {
  resetRateLimitStore();
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;

    const r1 = await checkDistributedRateLimit("dist:test", { limit: 1, windowMs: 10_000 }, 1000);
    const r2 = await checkDistributedRateLimit("dist:test", { limit: 1, windowMs: 10_000 }, 1500);
    assert.equal(r1.allowed, true);
    assert.equal(r2.allowed, false);
  } finally {
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
  }

  const vercelHeaders = new Headers({
    "x-vercel-forwarded-for": "198.51.100.42",
    "x-forwarded-for": "203.0.113.99, 198.51.100.42",
  });
  assert.equal(getClientIpFromHeaders(vercelHeaders), "198.51.100.42");
});

test("brazil-cities validates and normalizes cities with UF scoping and accent-insensitivity", () => {
  assert.ok(getCitiesForUf("SP").includes("São Paulo"));
  assert.equal(matchValidBrazilCity("sao paulo", "SP"), "São Paulo");
  assert.equal(matchValidBrazilCity("  BELO   HORIZONTE ", "MG"), "Belo Horizonte");
  assert.equal(matchValidBrazilCity("São Paulo", "RJ"), null);
  assert.equal(isValidBrazilCity("Cidade Inventada XYZ", "SP"), false);
  assert.equal(matchValidBrazilCity("florianopolis", null), "Florianópolis");
});

test("validateServerEnv enforces Upstash pair and production GOOGLE_OAUTH_STATE_SECRET", () => {
  const baseEnv: NodeJS.ProcessEnv = {
    APP_ENV: "production",
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://postgres.proj123:pass@aws-0.pooler.supabase.com:6543/postgres",
    DIRECT_URL: "postgresql://postgres.proj123:pass@aws-0.pooler.supabase.com:5432/postgres",
    AUTH_SECRET: "a".repeat(32),
    NEXT_PUBLIC_APP_URL: "https://psiquia.example.com",
    CLINICAL_NOTES_ENCRYPTION_KEY: "c".repeat(64),
    CRON_SECRET: "cron-secret-value",
  };

  const missingUpstashToken = validateServerEnv({
    ...baseEnv,
    UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
  });
  assert.equal(missingUpstashToken.ok, false);

  const missingGoogleStateSecret = validateServerEnv({
    ...baseEnv,
    GOOGLE_CLIENT_ID: "gid",
    GOOGLE_CLIENT_SECRET: "gsecret",
  });
  assert.equal(missingGoogleStateSecret.ok, false);

  const completeEnv = validateServerEnv({
    ...baseEnv,
    GOOGLE_CLIENT_ID: "gid",
    GOOGLE_CLIENT_SECRET: "gsecret",
    GOOGLE_OAUTH_STATE_SECRET: "state-secret",
    UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "token-123",
  });
  assert.equal(completeEnv.ok, true);
});

test("sanitizeCopilotProposedActionWithReason supports non-zero minutes and target duration on reschedule", () => {
  const existingAppt = {
    id: "appt-1",
    name: "Paciente A",
    date: buildUTC3Date(2026, 11, 14, 9, 0),
    durationMinutes: 60,
    isPaid: false,
    priceCents: 20000,
    phone: null,
    notes: null,
  };
  const blockingAppt = {
    id: "appt-2",
    name: "Paciente B",
    date: buildUTC3Date(2026, 11, 14, 11, 30),
    durationMinutes: 30,
    isPaid: false,
    priceCents: 20000,
    phone: null,
    notes: null,
  };

  // Rescheduling a 60-min appointment to 11:00 overlaps 11:30 even when clinic default slot is 30 min.
  const res = sanitizeCopilotProposedActionWithReason(
    {
      type: "reschedule_appointment",
      appointmentId: "appt-1",
      dateFormatted: "14/12/26",
      hour: 11,
      minute: 0,
    },
    [existingAppt, blockingAppt],
    {
      config: {
        workStartMinutes: 480,
        workEndMinutes: 1200,
        slotDurationMinutes: 30,
        workingDays: [1, 2, 3, 4, 5],
      },
      blockedSlots: [],
    },
  );

  assert.equal(res.action, null);
  assert.ok(res.blockedReason);
});

test("filterDirectoryProfessionals filters by UF and accent-insensitive city", () => {
  const sample = [
    {
      slug: "dra-ana",
      displayName: "Dra. Ana",
      professionalTitle: "Psicóloga",
      professionalRegistry: "CRP 06/123456",
      bookingDescription: null,
      specialties: ["Ansiedade"],
      approach: "TCC",
      modality: "AMBOS" as const,
      city: "São Paulo",
      state: "SP",
      slotDurationMinutes: 50,
      defaultBookingPriceCents: 20000,
      acceptingNewPatients: true,
    },
    {
      slug: "dr-bruno",
      displayName: "Dr. Bruno",
      professionalTitle: "Psicólogo",
      professionalRegistry: "CRP 06/654321",
      bookingDescription: null,
      specialties: ["Ansiedade"],
      approach: "TCC",
      modality: "PRESENCIAL" as const,
      city: "Campinas",
      state: "SP",
      slotDurationMinutes: 50,
      defaultBookingPriceCents: 18000,
      acceptingNewPatients: true,
    },
    {
      slug: "dra-clara",
      displayName: "Dra. Clara",
      professionalTitle: "Psicóloga",
      professionalRegistry: "CRP 05/111222",
      bookingDescription: null,
      specialties: ["Ansiedade"],
      approach: "TCC",
      modality: "ONLINE" as const,
      city: "Rio de Janeiro",
      state: "RJ",
      slotDurationMinutes: 50,
      defaultBookingPriceCents: 22000,
      acceptingNewPatients: true,
    },
  ];

  assert.equal(filterDirectoryProfessionals(sample, { state: "SP" }).length, 2);
  const spCapital = filterDirectoryProfessionals(sample, { state: "SP", city: "sao paulo" });
  assert.equal(spCapital.length, 1);
  assert.equal(spCapital[0].slug, "dra-ana");
  assert.equal(filterDirectoryProfessionals(sample, { state: "RJ", city: "São Paulo" }).length, 0);
});
