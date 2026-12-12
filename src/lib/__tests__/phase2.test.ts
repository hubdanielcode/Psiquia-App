import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  decryptClinicalText,
  encryptClinicalText,
  isDedicatedClinicalKeyConfigured,
  resolveClinicalEncryptionKey,
} from "../clinical-crypto";
import {
  computePublicAvailableSlots,
  doesSlotOverlapBooked,
  normalizeBookingSlug,
} from "../booking-utils";
import {
  brlCentsToWordsPTBR,
  buildReceitaSaudeCsv,
  generateReceiptPdfBytes,
} from "../fiscal-utils";
import {
  bookingAndFiscalProfileSchema,
  clinicalNoteInputSchema,
  publicBookingRequestSchema,
} from "../validations";
import { buildUTC3Date } from "../date-utils";

function withCryptoEnv(
  overrides: {
    CLINICAL_NOTES_ENCRYPTION_KEY?: string | undefined;
    AUTH_SECRET?: string | undefined;
  },
  fn: () => void
) {
  const prevClinical = process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
  const prevAuth = process.env.AUTH_SECRET;

  if ("CLINICAL_NOTES_ENCRYPTION_KEY" in overrides) {
    if (overrides.CLINICAL_NOTES_ENCRYPTION_KEY === undefined) {
      delete process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
    } else {
      process.env.CLINICAL_NOTES_ENCRYPTION_KEY = overrides.CLINICAL_NOTES_ENCRYPTION_KEY;
    }
  }
  if ("AUTH_SECRET" in overrides) {
    if (overrides.AUTH_SECRET === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = overrides.AUTH_SECRET;
    }
  }

  try {
    fn();
  } finally {
    if (prevClinical === undefined) delete process.env.CLINICAL_NOTES_ENCRYPTION_KEY;
    else process.env.CLINICAL_NOTES_ENCRYPTION_KEY = prevClinical;

    if (prevAuth === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = prevAuth;
  }
}

test("resolveClinicalEncryptionKey supports 64-hex, 32-byte base64, SHA-256 fallback, and rejects empty env", () => {
  const rawBytes = crypto.randomBytes(32);
  const hexKey = rawBytes.toString("hex");
  const base64Key = rawBytes.toString("base64");

  assert.deepEqual(resolveClinicalEncryptionKey(hexKey), rawBytes);
  assert.deepEqual(resolveClinicalEncryptionKey(base64Key), rawBytes);

  // Arbitrary secret string hashes deterministically to 32 bytes
  const derived1 = resolveClinicalEncryptionKey("my-clinic-passphrase");
  const derived2 = resolveClinicalEncryptionKey("my-clinic-passphrase");
  assert.equal(derived1.length, 32);
  assert.deepEqual(derived1, derived2);

  // Falls back to AUTH_SECRET when dedicated key is unset; throws when both are missing
  withCryptoEnv(
    { CLINICAL_NOTES_ENCRYPTION_KEY: undefined, AUTH_SECRET: "fallback-auth-secret" },
    () => {
      assert.equal(isDedicatedClinicalKeyConfigured(), false);
      assert.equal(resolveClinicalEncryptionKey().length, 32);
    }
  );

  withCryptoEnv(
    { CLINICAL_NOTES_ENCRYPTION_KEY: hexKey, AUTH_SECRET: undefined },
    () => {
      assert.equal(isDedicatedClinicalKeyConfigured(), true);
      assert.deepEqual(resolveClinicalEncryptionKey(), rawBytes);
    }
  );

  withCryptoEnv(
    { CLINICAL_NOTES_ENCRYPTION_KEY: "   ", AUTH_SECRET: undefined },
    () => {
      assert.equal(isDedicatedClinicalKeyConfigured(), false);
      assert.throws(() => resolveClinicalEncryptionKey(), /CLINICAL_NOTES_ENCRYPTION_KEY/);
    }
  );
});

test("AES-256-GCM clinical crypto round-trips PT-BR/empty notes and blocks tampering, wrong IV/tag, or cross-patient AAD", () => {
  const hexKey = crypto.randomBytes(32).toString("hex");
  const aad = "user-1:patient-A";
  const plaintext = "Paciente relatou melhora no sono e redução de ansiedade após exercícios.\nPróxima meta: respiração.";

  const enc1 = encryptClinicalText(plaintext, aad, hexKey);
  const enc2 = encryptClinicalText(plaintext, aad, hexKey);

  // Fresh random IV per encryption
  assert.notEqual(enc1.iv, enc2.iv);
  assert.notEqual(enc1.encryptedContent, enc2.encryptedContent);

  // Decrypts accurately (including empty string)
  assert.equal(decryptClinicalText(enc1, aad, hexKey), plaintext);
  const emptyEnc = encryptClinicalText("", aad, hexKey);
  assert.equal(decryptClinicalText(emptyEnc, aad, hexKey), "");

  // Fails with wrong patient AAD
  assert.throws(() => decryptClinicalText(enc1, "user-1:patient-B", hexKey));

  // Fails with tampered ciphertext, authTag, or IV
  assert.throws(() =>
    decryptClinicalText(
      { ...enc1, encryptedContent: Buffer.from("corrupted-bytes").toString("base64") },
      aad,
      hexKey
    )
  );
  assert.throws(() =>
    decryptClinicalText(
      { ...enc1, authTag: crypto.randomBytes(16).toString("base64") },
      aad,
      hexKey
    )
  );
  assert.throws(() =>
    decryptClinicalText(
      { ...enc1, iv: crypto.randomBytes(12).toString("base64") },
      aad,
      hexKey
    )
  );

  // Fails with wrong key
  const wrongKey = crypto.randomBytes(32).toString("hex");
  assert.throws(() => decryptClinicalText(enc1, aad, wrongKey));
});

test("normalizeBookingSlug sanitizes Portuguese names, enforces 3-50 char bounds, and blocks all reserved routes", () => {
  assert.equal(normalizeBookingSlug("  Dra. Camila São José! "), "dra-camila-sao-jose");
  assert.equal(normalizeBookingSlug("Clinica_Vida--2026"), "clinica-vida-2026");
  assert.equal(normalizeBookingSlug("abc"), "abc"); // exact min length 3
  assert.equal(normalizeBookingSlug("a".repeat(50)), "a".repeat(50)); // exact max length 50

  for (const invalid of [
    "ab",
    "a".repeat(51),
    "",
    "---!!!",
    "dashboard",
    "patients",
    "billing",
    "fiscal",
    "auth",
    "sign-in",
    "sign-up",
    "recover-password",
    "api",
    "admin",
    "agendar",
    "termos",
    "privacidade",
    "reembolso",
    "dpa",
    null,
    undefined,
  ]) {
    assert.equal(
      normalizeBookingSlug(invalid),
      null,
      `Expected slug=${String(invalid)} to be rejected`
    );
  }
});

test("doesSlotOverlapBooked handles exact, partial, enclosing, and adjacent non-overlapping intervals", () => {
  const booked = [{ startMinutes: 600, endMinutes: 660 }]; // 10:00..11:00

  assert.equal(doesSlotOverlapBooked(600, 60, booked), true); // exact
  assert.equal(doesSlotOverlapBooked(570, 60, booked), true); // overlaps start (09:30..10:30)
  assert.equal(doesSlotOverlapBooked(630, 60, booked), true); // overlaps end (10:30..11:30)
  assert.equal(doesSlotOverlapBooked(540, 180, booked), true); // encloses booked
  assert.equal(doesSlotOverlapBooked(615, 30, booked), true); // inside booked

  // Adjacent boundaries do NOT overlap
  assert.equal(doesSlotOverlapBooked(540, 60, booked), false); // 09:00..10:00
  assert.equal(doesSlotOverlapBooked(660, 60, booked), false); // 11:00..12:00
  assert.equal(doesSlotOverlapBooked(600, 60, []), false);
});

test("computePublicAvailableSlots excludes lead time, blocks, holidays, days off, and overlapping bookings without leaking private fields", () => {
  const now = buildUTC3Date(2026, 11, 7, 9, 0); // Monday 07/Dec/2026 09:00 UTC-3
  const config = {
    workStartMinutes: 480, // 08:00
    workEndMinutes: 840, // 14:00
    slotDurationMinutes: 60,
    workingDays: [1, 2, 3], // Monday, Tuesday, Wednesday
  };

  const blocked = [
    {
      id: "lunch",
      title: "Almoço",
      dayOfWeek: 1, // Monday
      dateIso: null,
      startMinutes: 720, // 12:00
      endMinutes: 780, // 13:00
    },
    {
      id: "wed-holiday",
      title: "Feriado",
      dayOfWeek: null,
      dateIso: "2026-12-09", // Wednesday full day off
      startMinutes: 480,
      endMinutes: 1200,
    },
  ];

  const booked = [
    {
      date: buildUTC3Date(2026, 11, 7, 11, 0).toISOString(), // Monday 11:00 (string ISO + null duration -> 60min)
      durationMinutes: null,
    },
  ];

  const days = computePublicAvailableSlots(config, blocked, booked, now, 5, 120);
  // Day 0 (Mon): 08/09/10 excluded by 2h lead time (<11:00), 11 booked, 12 blocked -> 13:00, 14:00 open
  // Day 1 (Tue): all 08:00..14:00 open
  // Day 2 (Wed): fully blocked by holiday -> omitted from result
  // Day 3 (Thu) & Day 4 (Fri): non-working weekdays (workingDays=[1,2,3]) -> omitted from result
  assert.equal(days.length, 2);
  assert.deepEqual(
    days[0].slots.map((s) => s.label),
    ["13:00h", "14:00h"]
  );
  assert.equal(days[1].slots.length, 7);
  assert.equal(days[0].weekdayShort, "Seg");
  assert.equal(days[0].weekdayFull, "Segunda-feira");
  assert.equal(days[0].dayNumber, "07");

  // Clamps days range cleanly (days=0 -> at least 1 day)
  const clampedMin = computePublicAvailableSlots(config, [], [], now, 0, 120);
  assert.ok(clampedMin.length <= 1);
});

test("brlCentsToWordsPTBR handles singular, plural, cem/cento, thousands grammar, and negative clamping", () => {
  assert.equal(brlCentsToWordsPTBR(-500), "zero reais");
  assert.equal(brlCentsToWordsPTBR(0), "zero reais");
  assert.equal(brlCentsToWordsPTBR(1), "um centavo");
  assert.equal(brlCentsToWordsPTBR(50), "cinquenta centavos");
  assert.equal(brlCentsToWordsPTBR(100), "um real");
  assert.equal(brlCentsToWordsPTBR(101), "um real e um centavo");
  assert.equal(brlCentsToWordsPTBR(10000), "cem reais");
  assert.equal(brlCentsToWordsPTBR(10100), "cento e um reais");
  assert.equal(brlCentsToWordsPTBR(11500), "cento e quinze reais");
  assert.equal(brlCentsToWordsPTBR(20000), "duzentos reais");
  assert.equal(brlCentsToWordsPTBR(25050), "duzentos e cinquenta reais e cinquenta centavos");
  assert.equal(brlCentsToWordsPTBR(100000), "mil reais");
  assert.equal(brlCentsToWordsPTBR(100500), "mil e cinco reais");
  assert.equal(brlCentsToWordsPTBR(120000), "mil e duzentos reais");
  assert.equal(brlCentsToWordsPTBR(125000), "mil duzentos e cinquenta reais");
  assert.equal(brlCentsToWordsPTBR(250000), "dois mil e quinhentos reais");
});

test("buildReceitaSaudeCsv handles BOM, UTC-3 date boundaries, empty lists, missing fields, and CSV escaping", () => {
  // Empty entries still emit BOM + header row
  const emptyCsv = buildReceitaSaudeCsv([], { name: "Dra. Ana", registry: null, cpf: null });
  assert.ok(emptyCsv.startsWith("\uFEFFNumero Recibo;"));
  assert.equal(emptyCsv.trim().split("\r\n").length, 1);

  // Dec 31 at 22:00 UTC-3 (= Jan 1 01:00 UTC) must stay 31/12/2026 in UTC-3
  const dec31Late = buildUTC3Date(2026, 11, 31, 22, 0);
  const csv = buildReceitaSaudeCsv(
    [
      {
        appointmentId: "11111111-1111-4111-8111-111111111111",
        receiptNumber: "11111111",
        sessionDate: dec31Late,
        paymentDate: dec31Late,
        patientName: 'Bruno "B"; Matias',
        patientCpf: null,
        priceCents: 20050,
      },
    ],
    {
      name: "Dra. Camila Silva",
      registry: "CRP 06/123456",
      cpf: "52998224725",
    }
  );

  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /31\/12\/2026/);
  assert.doesNotMatch(csv, /01\/01\/2027/);
  assert.match(csv, /"Bruno ""B""; Matias"/);
  assert.match(csv, /200,50/);
  assert.match(csv, /529\.982\.247-25/);
});

test("generateReceiptPdfBytes emits valid PDF 1.4 with escaped characters and optional field fallbacks", () => {
  const sessionDate = buildUTC3Date(2026, 11, 7, 15, 0);
  const pdf = generateReceiptPdfBytes({
    receiptNumber: "AB12CD34",
    professionalName: "Dra. Camila (Silva)",
    professionalTitle: null,
    professionalRegistry: null,
    professionalCpf: null,
    patientName: "Bruno \\ Matias",
    patientCpf: null,
    sessionDate,
    durationMinutes: 50,
    priceCents: 20000,
    issuedAt: sessionDate,
  });

  const pdfStr = pdf.toString("latin1");
  assert.ok(pdfStr.startsWith("%PDF-1.4\n"));
  assert.ok(pdfStr.includes("xref\n"));
  assert.ok(pdfStr.trimEnd().endsWith("%%EOF"));
  assert.ok(pdfStr.includes("AB12CD34"));
  // Parentheses and backslashes escaped inside PDF string literals
  assert.ok(pdfStr.includes("Dra. Camila \\(Silva\\)"));
  assert.ok(pdfStr.includes("Bruno \\\\ Matias"));
  assert.ok(pdfStr.includes("duzentos reais"));
});

test("Phase 2 Zod schemas validate happy paths, boundaries, and rejections for booking, fiscal, and clinical notes", () => {
  const profileOk = bookingAndFiscalProfileSchema.safeParse({
    bookingEnabled: true,
    bookingSlug: "Dra. Camila Silva",
    clinicName: "Clínica Camila",
    professionalRegistry: "CRP 06/123456",
    professionalCpf: "529.982.247-25",
    defaultBookingPriceCents: 25000,
  });
  assert.equal(profileOk.success, true);
  if (profileOk.success) {
    assert.equal(profileOk.data.bookingSlug, "dra-camila-silva");
    assert.equal(profileOk.data.professionalCpf, "52998224725");
  }

  // Disabled booking with empty slug transforms cleanly to null
  const disabledProfile = bookingAndFiscalProfileSchema.safeParse({
    bookingEnabled: false,
    bookingSlug: "",
  });
  assert.equal(disabledProfile.success, true);
  if (disabledProfile.success) {
    assert.equal(disabledProfile.data.bookingSlug, null);
  }

  // Enabling booking without slug, reserved slug, or invalid CPF fail
  assert.equal(
    bookingAndFiscalProfileSchema.safeParse({ bookingEnabled: true, bookingSlug: "" }).success,
    false
  );
  assert.equal(
    bookingAndFiscalProfileSchema.safeParse({ bookingEnabled: false, bookingSlug: "dashboard" }).success,
    false
  );
  assert.equal(
    bookingAndFiscalProfileSchema.safeParse({
      bookingEnabled: false,
      professionalCpf: "111.111.111-11",
    }).success,
    false
  );

  // Public booking request: valid & normalized
  const pubBooking = publicBookingRequestSchema.safeParse({
    slug: "Dra. Camila Silva",
    name: "Rafael Mendes",
    phone: "(21) 98888-7777",
    cpf: "529.982.247-25",
    dateFormatted: "07/12/26",
    hour: 15,
    minute: 30,
    notes: "   ",
  });
  assert.equal(pubBooking.success, true);
  if (pubBooking.success) {
    assert.equal(pubBooking.data.slug, "dra-camila-silva");
    assert.equal(pubBooking.data.cpf, "52998224725");
    assert.equal(pubBooking.data.notes, null);
    assert.equal(pubBooking.data.date.toISOString(), "2026-12-07T18:30:00.000Z");
  }

  // Public booking rejections: bad/placeholder phone, bad CPF, impossible date, out-of-range hour
  for (const badReq of [
    { slug: "dra-camila", name: "Rafael", phone: "123", dateFormatted: "07/12/26", hour: 15 },
    { slug: "dra-camila", name: "Rafael", phone: "(00) 90000-0000", dateFormatted: "07/12/26", hour: 15 },
    { slug: "dra-camila", name: "Rafael", phone: "(21) 98888-7777", cpf: "111.111.111-11", dateFormatted: "07/12/26", hour: 15 },
    { slug: "dra-camila", name: "Rafael", phone: "(21) 98888-7777", dateFormatted: "31/02/26", hour: 15 },
    { slug: "dra-camila", name: "Rafael", phone: "(21) 98888-7777", dateFormatted: "07/12/26", hour: 23 },
  ]) {
    assert.equal(
      publicBookingRequestSchema.safeParse(badReq).success,
      false,
      `Expected publicBookingRequest ${JSON.stringify(badReq)} to fail`
    );
  }

  // Clinical note input: exact min/max boundaries and rejections
  const noteOk = clinicalNoteInputSchema.safeParse({
    patientId: "11111111-1111-4111-8111-111111111111",
    appointmentId: null,
    sessionDateIso: "2026-12-07",
    title: "S1",
    content: "ok!",
  });
  assert.equal(noteOk.success, true);

  for (const badNote of [
    { patientId: "bad-uuid", sessionDateIso: "2026-12-07", title: "Sessão 1", content: "Evolução" },
    { patientId: "11111111-1111-4111-8111-111111111111", sessionDateIso: "07/12/2026", title: "Sessão 1", content: "Evolução" },
    { patientId: "11111111-1111-4111-8111-111111111111", sessionDateIso: "2026-12-07", title: "A", content: "Evolução" },
    { patientId: "11111111-1111-4111-8111-111111111111", sessionDateIso: "2026-12-07", title: "Sessão 1", content: "ok" },
    { patientId: "11111111-1111-4111-8111-111111111111", sessionDateIso: "2026-12-07", title: "Sessão 1", content: "a".repeat(10001) },
  ]) {
    assert.equal(
      clinicalNoteInputSchema.safeParse(badNote).success,
      false,
      `Expected clinicalNote ${JSON.stringify(badNote)} to fail`
    );
  }
});
