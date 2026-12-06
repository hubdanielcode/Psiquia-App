import test from "node:test";
import assert from "node:assert/strict";
import {
  appointmentInputSchema,
  blockedSlotSchema,
  confirmPasswordResetSchema,
  flexibleAppointmentInputSchema,
  patientInputSchema,
  requestPasswordResetSchema,
  scheduleConfigSchema,
  signInSchema,
  signUpSchema,
} from "../validations";
import { MAX_APPOINTMENT_PRICE_CENTS } from "../assistant-utils";
import { MAX_RECURRENCE_OCCURRENCES } from "../clinic-utils";

test("appointmentInputSchema validates, trims, coerces hour, and normalizes output", () => {
  const result = appointmentInputSchema.safeParse({
    name: "  Maria Clara Oliveira  ",
    dateFormatted: "07/marco/2026",
    hour: "14",
    phone: "   ",
    notes: "   ",
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.name, "Maria Clara Oliveira");
    assert.equal(result.data.dateFormatted, "07/Março/2026");
    assert.equal(result.data.hour, 14);
    assert.equal(result.data.isPaid, false);
    assert.equal(result.data.priceCents, null);
    assert.equal(result.data.phone, null);
    assert.equal(result.data.notes, null);
    assert.ok(result.data.date instanceof Date);
    assert.equal(result.data.date.toISOString(), "2026-03-07T17:00:00.000Z");
  }
});

test("appointmentInputSchema enforces name, notes, date, and hour bounds", () => {
  // Exact min and max boundaries succeed
  const minValid = appointmentInputSchema.safeParse({
    name: "A",
    dateFormatted: "05/Dezembro/2026",
    hour: 8,
    notes: null,
  });
  assert.equal(minValid.success, true);

  const maxValidName = "Maria Clara Oliveira ".repeat(6).trim().slice(0, 120);
  const maxValid = appointmentInputSchema.safeParse({
    name: maxValidName,
    dateFormatted: "05/Dezembro/2026",
    hour: 20,
    isPaid: true,
    notes: "N".repeat(300),
  });
  assert.equal(maxValid.success, true);

  // Missing required fields fail cleanly
  const missing = appointmentInputSchema.safeParse({});
  assert.equal(missing.success, false);
  if (!missing.success) {
    const errors = missing.error.flatten().fieldErrors;
    assert.ok(errors.name?.length);
    assert.ok(errors.dateFormatted?.length);
    assert.ok(errors.hour?.length);
  }

  // Over max boundaries fail
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "A".repeat(121),
      dateFormatted: "05/Dezembro/2026",
      hour: 10,
    }).success,
    false
  );
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/Dezembro/2026",
      hour: 10,
      notes: "N".repeat(301),
    }).success,
    false
  );

  // Non-integer / empty / invalid hours fail
  for (const badHour of [7, 21, 10.5, -1, "", "abc", null, undefined]) {
    const res = appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/Dezembro/2026",
      hour: badHour,
    });
    assert.equal(res.success, false, `Expected hour=${String(badHour)} to fail`);
  }

  // Wrong date formats and impossible dates fail (error attached to dateFormatted)
  for (const badDate of [
    "2026-12-05",
    "05/12/2026",
    "5/Dezembro/2026",
    "05/December/2026",
    "29/Fevereiro/2026",
    "31/Fevereiro/2026",
    "31/Abril/2026",
    "",
  ]) {
    const res = appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: badDate,
      hour: 10,
    });
    assert.equal(res.success, false, `Expected dateFormatted="${badDate}" to fail`);
    if (!res.success) {
      assert.ok(res.error.flatten().fieldErrors.dateFormatted?.length);
    }
  }
});

test("signInSchema normalizes email and enforces minimum password length", () => {
  const valid = signInSchema.safeParse({
    email: "  Dra.Camila@Clinica.COM.BR  ",
    password: "secret",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.email, "dra.camila@clinica.com.br");
  }

  assert.equal(
    signInSchema.safeParse({ email: "invalid-email", password: "secret" }).success,
    false
  );
  assert.equal(
    signInSchema.safeParse({ email: "a@b.com", password: "12345" }).success,
    false
  );
  assert.equal(signInSchema.safeParse({}).success, false);
});

test("signUpSchema validates name, email, password limits, and password confirmation", () => {
  const valid = signUpSchema.safeParse({
    name: "  Dr. João Pedro  ",
    email: "  JOAO@Example.com ",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, "Dr. João Pedro");
    assert.equal(valid.data.email, "joao@example.com");
  }

  // Exact boundary lengths: full name (min 2 words / 100 chars), password 6 & 72
  assert.equal(
    signUpSchema.safeParse({
      name: "A B",
      email: "ab@example.com",
      password: "123456",
      confirmPassword: "123456",
    }).success,
    true
  );
  const maxPwd = "p".repeat(72);
  const maxSignUpName = "Ana Clara Oliveira ".repeat(6).trim().slice(0, 100);
  assert.equal(
    signUpSchema.safeParse({
      name: maxSignUpName,
      email: "max@example.com",
      password: maxPwd,
      confirmPassword: maxPwd,
    }).success,
    true
  );

  // Name > 100 chars fails
  assert.equal(
    signUpSchema.safeParse({
      name: `${maxSignUpName}a`,
      email: "max@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }).success,
    false
  );

  // Whitespace-padded single word fails after trim
  const shortName = signUpSchema.safeParse({
    name: "  A  ",
    email: "joao@example.com",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  assert.equal(shortName.success, false);

  // Mismatched confirmPassword reports error on confirmPassword field
  const mismatch = signUpSchema.safeParse({
    name: "João Silva",
    email: "joao@example.com",
    password: "Password123!",
    confirmPassword: "Different123!",
  });
  assert.equal(mismatch.success, false);
  if (!mismatch.success) {
    const errors = mismatch.error.flatten().fieldErrors;
    assert.ok(errors.confirmPassword && errors.confirmPassword.length > 0);
  }

  // Password > 72 chars (bcrypt truncation ceiling) fails
  const longPwd = "a".repeat(73);
  assert.equal(
    signUpSchema.safeParse({
      name: "João Silva",
      email: "joao@example.com",
      password: longPwd,
      confirmPassword: longPwd,
    }).success,
    false
  );
});

test("password reset schemas validate email, token length boundaries, and matching passwords", () => {
  const reqOk = requestPasswordResetSchema.safeParse({ email: "  USER@Mail.com " });
  assert.equal(reqOk.success, true);
  if (reqOk.success) {
    assert.equal(reqOk.data.email, "user@mail.com");
  }
  assert.equal(requestPasswordResetSchema.safeParse({ email: "bad@" }).success, false);
  assert.equal(requestPasswordResetSchema.safeParse({ email: "" }).success, false);

  // Exact token min boundary (10 chars) and password bounds (6 & 72 chars)
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "1234567890",
      password: "123456",
      confirmPassword: "123456",
    }).success,
    true
  );
  const maxPwd = "x".repeat(72);
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "a".repeat(64),
      password: maxPwd,
      confirmPassword: maxPwd,
    }).success,
    true
  );

  // Token of 9 chars fails
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "123456789",
      password: "NewPassword123!",
      confirmPassword: "NewPassword123!",
    }).success,
    false
  );

  // Password of 5 or 73 chars fails
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "a".repeat(64),
      password: "12345",
      confirmPassword: "12345",
    }).success,
    false
  );
  const tooLongPwd = "x".repeat(73);
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "a".repeat(64),
      password: tooLongPwd,
      confirmPassword: tooLongPwd,
    }).success,
    false
  );

  const mismatch = confirmPasswordResetSchema.safeParse({
    token: "a".repeat(64),
    password: "NewPassword123!",
    confirmPassword: "OtherPassword123!",
  });
  assert.equal(mismatch.success, false);
  if (!mismatch.success) {
    assert.ok(mismatch.error.flatten().fieldErrors.confirmPassword?.length);
  }
});

test("appointmentInputSchema validates optional WhatsApp phone and BRL priceCents boundaries", () => {
  const valid = appointmentInputSchema.safeParse({
    name: "Paciente Pro",
    dateFormatted: "05/Dezembro/2026",
    hour: 15,
    phone: "  (11) 98888-7777  ",
    priceCents: 25000,
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.phone, "(11) 98888-7777");
    assert.equal(valid.data.priceCents, 25000);
  }

  // Exact min (0) and max (MAX_APPOINTMENT_PRICE_CENTS) boundaries succeed
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente Zero",
      dateFormatted: "05/Dezembro/2026",
      hour: 15,
      priceCents: 0,
      phone: null,
    }).success,
    true
  );
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente Max",
      dateFormatted: "05/Dezembro/2026",
      hour: 15,
      priceCents: MAX_APPOINTMENT_PRICE_CENTS,
    }).success,
    true
  );

  // Invalid phone attaches error to phone path; >30 chars fails
  const badPhone = appointmentInputSchema.safeParse({
    name: "Paciente",
    dateFormatted: "05/Dezembro/2026",
    hour: 15,
    phone: "123",
  });
  assert.equal(badPhone.success, false);
  if (!badPhone.success) {
    assert.ok(badPhone.error.flatten().fieldErrors.phone?.length);
  }

  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/Dezembro/2026",
      hour: 15,
      phone: "1".repeat(31),
    }).success,
    false
  );

  // Negative, fractional, and over-max priceCents fail
  for (const badPrice of [-100, 150.5, MAX_APPOINTMENT_PRICE_CENTS + 1]) {
    assert.equal(
      appointmentInputSchema.safeParse({
        name: "Paciente",
        dateFormatted: "05/Dezembro/2026",
        hour: 15,
        priceCents: badPrice,
      }).success,
      false,
      `Expected priceCents=${badPrice} to fail`
    );
  }
});

test("flexibleAppointmentInputSchema validates custom hours (06h-22h), minutes, durations, patientId, and recurrence", () => {
  const valid = flexibleAppointmentInputSchema.safeParse({
    name: "  Paciente Flex  ",
    dateFormatted: "07/marco/2026",
    hour: 6,
    minute: 30,
    durationMinutes: 50,
    patientId: "550e8400-e29b-41d4-a716-446655440000",
    usePackageCredit: true,
    recurrence: { frequency: "BIWEEKLY", occurrences: 4 },
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, "Paciente Flex");
    assert.equal(valid.data.dateFormatted, "07/Março/2026");
    assert.equal(valid.data.hour, 6);
    assert.equal(valid.data.minute, 30);
    assert.equal(valid.data.durationMinutes, 50);
    assert.equal(valid.data.usePackageCredit, true);
    assert.deepEqual(valid.data.recurrence, { frequency: "BIWEEKLY", occurrences: 4 });
    assert.equal(valid.data.date.toISOString(), "2026-03-07T09:30:00.000Z");
  }

  const validMonthly = flexibleAppointmentInputSchema.safeParse({
    name: "Paciente Mensal",
    dateFormatted: "15/Dezembro/2026",
    hour: 15,
    recurrence: { frequency: "MONTHLY", occurrences: 6 },
  });
  assert.equal(validMonthly.success, true);
  if (validMonthly.success) {
    assert.deepEqual(validMonthly.data.recurrence, { frequency: "MONTHLY", occurrences: 6 });
  }

  // Rejects hour <6 or >22, invalid minute, unsupported duration, bad UUID, and out-of-range recurrence
  for (const badPayload of [
    { name: "P", dateFormatted: "07/Março/2026", hour: 5 },
    { name: "P", dateFormatted: "07/Março/2026", hour: 23 },
    { name: "P", dateFormatted: "07/Março/2026", hour: 10, minute: 60 },
    { name: "P", dateFormatted: "07/Março/2026", hour: 10, durationMinutes: 25 },
    { name: "P", dateFormatted: "07/Março/2026", hour: 10, patientId: "not-a-uuid" },
    {
      name: "P",
      dateFormatted: "07/Março/2026",
      hour: 10,
      recurrence: { frequency: "WEEKLY", occurrences: 1 },
    },
    {
      name: "P",
      dateFormatted: "07/Março/2026",
      hour: 10,
      recurrence: { frequency: "WEEKLY", occurrences: MAX_RECURRENCE_OCCURRENCES + 1 },
    },
  ]) {
    assert.equal(
      flexibleAppointmentInputSchema.safeParse(badPayload).success,
      false,
      `Expected ${JSON.stringify(badPayload)} to fail`
    );
  }
});

test("patientInputSchema validates CPF, phone, email, and normalizes packageTotal >= packageCredits", () => {
  const valid = patientInputSchema.safeParse({
    name: "  Ana Paula Costa  ",
    phone: "(11) 98888-7777",
    email: "  ANA@Example.com ",
    cpf: "529.982.247-25",
    defaultPriceCents: 22000,
    packageCredits: 6,
    packageTotal: 4, // should be normalized up to packageCredits (6)
    notes: "   ",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, "Ana Paula Costa");
    assert.equal(valid.data.email, "ana@example.com");
    assert.equal(valid.data.cpf, "52998224725");
    assert.equal(valid.data.packageCredits, 6);
    assert.equal(valid.data.packageTotal, 6);
    assert.equal(valid.data.notes, null);
  }

  // Invalid CPF, email, phone, and short name fail with field-specific errors
  const invalid = patientInputSchema.safeParse({
    name: "A",
    phone: "123",
    email: "not-an-email",
    cpf: "111.111.111-11",
  });
  assert.equal(invalid.success, false);
  if (!invalid.success) {
    const errs = invalid.error.flatten().fieldErrors;
    assert.ok(errs.name?.length);
    assert.ok(errs.phone?.length);
    assert.ok(errs.email?.length);
    assert.ok(errs.cpf?.length);
  }
});

test("scheduleConfigSchema and blockedSlotSchema enforce valid hours, durations, workingDays, and block targets", () => {
  assert.equal(
    scheduleConfigSchema.safeParse({
      workStartMinutes: 360,
      workEndMinutes: 1320,
      slotDurationMinutes: 45,
      workingDays: [1, 2, 3, 4, 5],
    }).success,
    true
  );

  // End <= start, empty workingDays, unsupported duration fail
  assert.equal(
    scheduleConfigSchema.safeParse({
      workStartMinutes: 600,
      workEndMinutes: 600,
      slotDurationMinutes: 60,
      workingDays: [1],
    }).success,
    false
  );
  assert.equal(
    scheduleConfigSchema.safeParse({
      workStartMinutes: 480,
      workEndMinutes: 1080,
      slotDurationMinutes: 60,
      workingDays: [],
    }).success,
    false
  );
  assert.equal(
    scheduleConfigSchema.safeParse({
      workStartMinutes: 480,
      workEndMinutes: 1080,
      slotDurationMinutes: 15,
      workingDays: [1],
    }).success,
    false
  );

  // BlockedSlot: valid recurring dayOfWeek and valid specific dateIso
  assert.equal(
    blockedSlotSchema.safeParse({
      title: "Almoço",
      dayOfWeek: 1,
      dateIso: null,
      startMinutes: 720,
      endMinutes: 780,
    }).success,
    true
  );
  assert.equal(
    blockedSlotSchema.safeParse({
      title: "Feriado",
      dayOfWeek: null,
      dateIso: "2026-12-25",
      startMinutes: 480,
      endMinutes: 1200,
    }).success,
    true
  );

  // BlockedSlot: missing both dayOfWeek & dateIso, or end <= start, or empty title fail
  assert.equal(
    blockedSlotSchema.safeParse({
      title: "Bloqueio sem alvo",
      dayOfWeek: null,
      dateIso: null,
      startMinutes: 600,
      endMinutes: 660,
    }).success,
    false
  );
  assert.equal(
    blockedSlotSchema.safeParse({
      title: "Invertido",
      dayOfWeek: 1,
      startMinutes: 780,
      endMinutes: 720,
    }).success,
    false
  );
});
