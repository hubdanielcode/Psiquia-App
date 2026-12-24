import test from "node:test";
import assert from "node:assert/strict";
import {
  appointmentInputSchema,
  flexibleAppointmentInputSchema,
} from "@/modules/appointments/presentation/schemas/appointment.schema";
import {
  blockedSlotSchema,
  scheduleConfigSchema,
} from "@/modules/schedule/presentation/schemas/schedule.schema";
import {
  confirmPasswordResetSchema,
  professionalRegistrationSchema,
  requestPasswordResetSchema,
  signInSchema,
  signUpSchema,
} from "@/modules/authentication/presentation/schemas/auth.schema";
import {
  patientInputSchema,
} from "@/modules/patients/presentation/schemas/patient.schema";
import { MAX_APPOINTMENT_PRICE_CENTS } from "@/modules/assistant/domain/assistant-utils";
import { MAX_RECURRENCE_OCCURRENCES } from "@/modules/clinical/domain/clinic-utils";

test("appointmentInputSchema validates, trims, coerces hour, and normalizes output", () => {
  const result = appointmentInputSchema.safeParse({
    name: "  Maria Clara Oliveira  ",
    dateFormatted: "07/03/26",
    hour: "14",
    phone: "   ",
    notes: "   ",
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.name, "Maria Clara Oliveira");
    assert.equal(result.data.dateFormatted, "07/03/26");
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
    dateFormatted: "05/12/26",
    hour: 8,
    notes: null,
  });
  assert.equal(minValid.success, true);

  const maxValidName = "Maria Clara Oliveira ".repeat(6).trim().slice(0, 120);
  const maxValid = appointmentInputSchema.safeParse({
    name: maxValidName,
    dateFormatted: "05/12/26",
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
      dateFormatted: "05/12/26",
      hour: 10,
    }).success,
    false
  );
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/12/26",
      hour: 10,
      notes: "N".repeat(301),
    }).success,
    false
  );

  // Non-integer / empty / invalid hours fail
  for (const badHour of [7, 21, 10.5, -1, "", "abc", null, undefined]) {
    const res = appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/12/26",
      hour: badHour,
    });
    assert.equal(res.success, false, `Expected hour=${String(badHour)} to fail`);
  }

  // Wrong date formats and impossible dates fail (error attached to dateFormatted)
  for (const badDate of [
    "2026-12-05",
    "05/12/2026",
    "5/12/26",
    "05/Dezembro/2026",
    "29/02/26",
    "31/02/26",
    "31/04/26",
    "05/13/26",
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

test("signInSchema normalizes email and never applies the sign-up password policy", () => {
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
  // Existing accounts keep working even when their password predates the current policy.
  assert.equal(
    signInSchema.safeParse({ email: "a@b.com", password: "12345" }).success,
    true
  );
  assert.equal(
    signInSchema.safeParse({ email: "a@b.com", password: "" }).success,
    false
  );
  // bcrypt only reads 72 bytes, so longer sign-in attempts are rejected instead of truncated.
  assert.equal(
    signInSchema.safeParse({ email: "a@b.com", password: "x".repeat(73) }).success,
    false
  );
  assert.equal(signInSchema.safeParse({}).success, false);
});

test("signUpSchema validates name, cpf, phone, email, password limits, and password confirmation", () => {
  const validBase = {
    cpf: "529.982.247-25",
    phone: "(11) 99999-8888",
  };

  const valid = signUpSchema.safeParse({
    ...validBase,
    name: "  Dr. João Pedro  ",
    email: "  JOAO@Example.com ",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.name, "Dr. João Pedro");
    assert.equal(valid.data.cpf, "52998224725");
    assert.equal(valid.data.phone, "(11) 99999-8888");
    assert.equal(valid.data.email, "joao@example.com");
  }

  // Missing or invalid CPF / phone must fail
  assert.equal(
    signUpSchema.safeParse({
      name: "João Pedro",
      cpf: "",
      phone: "(11) 99999-8888",
      email: "joao@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }).success,
    false
  );
  assert.equal(
    signUpSchema.safeParse({
      name: "João Pedro",
      cpf: "529.982.247-25",
      phone: "",
      email: "joao@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }).success,
    false
  );

  // Exact boundary lengths: full name (min 2 words / 100 chars), password 8 & 72 bytes
  assert.equal(
    signUpSchema.safeParse({
      ...validBase,
      name: "A B",
      email: "ab@example.com",
      password: "Abcdefg1",
      confirmPassword: "Abcdefg1",
    }).success,
    true
  );
  const maxPwd = `A1${"a".repeat(70)}`;
  const maxSignUpName = "Ana Clara Oliveira ".repeat(6).trim().slice(0, 100);
  assert.equal(
    signUpSchema.safeParse({
      ...validBase,
      name: maxSignUpName,
      email: "max@example.com",
      password: maxPwd,
      confirmPassword: maxPwd,
    }).success,
    true
  );

  // Weak passwords fail: too short, no uppercase, no lowercase, no digit
  for (const weak of ["Abcdef1", "abcdefg1", "ABCDEFG1", "Abcdefgh"]) {
    assert.equal(
      signUpSchema.safeParse({
        ...validBase,
        name: "João Silva",
        email: "joao@example.com",
        password: weak,
        confirmPassword: weak,
      }).success,
      false,
      `Expected weak password "${weak}" to fail`
    );
  }

  // Name > 100 chars fails
  assert.equal(
    signUpSchema.safeParse({
      ...validBase,
      name: `${maxSignUpName}a`,
      email: "max@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }).success,
    false
  );

  // Whitespace-padded single word fails after trim
  const shortName = signUpSchema.safeParse({
    ...validBase,
    name: "  A  ",
    email: "joao@example.com",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  assert.equal(shortName.success, false);

  // Mismatched confirmPassword reports error on confirmPassword field
  const mismatch = signUpSchema.safeParse({
    ...validBase,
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

  // Password > 72 bytes (bcrypt truncation ceiling) fails
  const longPwd = `A1${"a".repeat(71)}`;
  assert.equal(
    signUpSchema.safeParse({
      ...validBase,
      name: "João Silva",
      email: "joao@example.com",
      password: longPwd,
      confirmPassword: longPwd,
    }).success,
    false
  );
  // Accented characters count as multiple UTF-8 bytes toward the ceiling
  const accentedLongPwd = `A1${"á".repeat(36)}`;
  assert.equal(
    signUpSchema.safeParse({
      ...validBase,
      name: "João Silva",
      email: "joao@example.com",
      password: accentedLongPwd,
      confirmPassword: accentedLongPwd,
    }).success,
    false
  );
});

test("professionalRegistrationSchema requires valid CRP and Modulo-11 CPF", () => {
  const valid = professionalRegistrationSchema.safeParse({
    crpCode: "06/123456",
    cpf: "529.982.247-25",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.crpCode, "06/123456");
    assert.equal(valid.data.cpf, "52998224725");
  }

  // Missing CPF is rejected
  const missingCpf = professionalRegistrationSchema.safeParse({
    crpCode: "06/123456",
    cpf: "",
  });
  assert.equal(missingCpf.success, false);
  if (!missingCpf.success) {
    assert.ok(missingCpf.error.flatten().fieldErrors.cpf?.length);
  }

  // Invalid Modulo-11 CPF is rejected
  assert.equal(
    professionalRegistrationSchema.safeParse({
      crpCode: "06/123456",
      cpf: "111.111.111-11",
    }).success,
    false
  );

  // Invalid CRP is rejected
  assert.equal(
    professionalRegistrationSchema.safeParse({
      crpCode: "99/123",
      cpf: "529.982.247-25",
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

  // Token is a 64-character lowercase hex value and passwords follow the sign-up policy
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "a".repeat(64),
      password: "NewPassword1",
      confirmPassword: "NewPassword1",
    }).success,
    true
  );
  const maxPwd = `A1${"x".repeat(70)}`;
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "a".repeat(64),
      password: maxPwd,
      confirmPassword: maxPwd,
    }).success,
    true
  );

  // Tokens shorter than 64 chars, non-hex, or uppercase are rejected
  for (const badToken of ["123456789", "a".repeat(63), "a".repeat(65), "A".repeat(64), "g".repeat(64)]) {
    assert.equal(
      confirmPasswordResetSchema.safeParse({
        token: badToken,
        password: "NewPassword1",
        confirmPassword: "NewPassword1",
      }).success,
      false,
      `Expected token "${badToken}" to fail`
    );
  }

  // Password of 7 or 73 bytes fails
  assert.equal(
    confirmPasswordResetSchema.safeParse({
      token: "a".repeat(64),
      password: "Abcde12",
      confirmPassword: "Abcde12",
    }).success,
    false
  );
  const tooLongPwd = `A1${"x".repeat(71)}`;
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
    password: "NewPassword1",
    confirmPassword: "OtherPassword1",
  });
  assert.equal(mismatch.success, false);
  if (!mismatch.success) {
    assert.ok(mismatch.error.flatten().fieldErrors.confirmPassword?.length);
  }
});

test("appointmentInputSchema validates optional WhatsApp phone and BRL priceCents boundaries", () => {
  const valid = appointmentInputSchema.safeParse({
    name: "Paciente Pro",
    dateFormatted: "05/12/26",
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
      dateFormatted: "05/12/26",
      hour: 15,
      priceCents: 0,
      phone: null,
    }).success,
    true
  );
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente Max",
      dateFormatted: "05/12/26",
      hour: 15,
      priceCents: MAX_APPOINTMENT_PRICE_CENTS,
    }).success,
    true
  );

  // Invalid phone attaches error to phone path; >30 chars fails
  const badPhone = appointmentInputSchema.safeParse({
    name: "Paciente",
    dateFormatted: "05/12/26",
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
      dateFormatted: "05/12/26",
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
        dateFormatted: "05/12/26",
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
    dateFormatted: "07/03/26",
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
    assert.equal(valid.data.dateFormatted, "07/03/26");
    assert.equal(valid.data.hour, 6);
    assert.equal(valid.data.minute, 30);
    assert.equal(valid.data.durationMinutes, 50);
    assert.equal(valid.data.usePackageCredit, true);
    assert.deepEqual(valid.data.recurrence, { frequency: "BIWEEKLY", occurrences: 4 });
    assert.equal(valid.data.date.toISOString(), "2026-03-07T09:30:00.000Z");
  }

  const validMonthly = flexibleAppointmentInputSchema.safeParse({
    name: "Paciente Mensal",
    dateFormatted: "15/12/26",
    hour: 15,
    recurrence: { frequency: "MONTHLY", occurrences: 6 },
  });
  assert.equal(validMonthly.success, true);
  if (validMonthly.success) {
    assert.deepEqual(validMonthly.data.recurrence, { frequency: "MONTHLY", occurrences: 6 });
  }

  // Rejects hour <6 or >22, invalid minute, unsupported duration, bad UUID, and out-of-range recurrence
  for (const badPayload of [
    { name: "P", dateFormatted: "07/03/26", hour: 5 },
    { name: "P", dateFormatted: "07/03/26", hour: 23 },
    { name: "P", dateFormatted: "07/03/26", hour: 10, minute: 60 },
    { name: "P", dateFormatted: "07/03/26", hour: 10, durationMinutes: 25 },
    { name: "P", dateFormatted: "07/03/26", hour: 10, patientId: "not-a-uuid" },
    {
      name: "P",
      dateFormatted: "07/03/26",
      hour: 10,
      recurrence: { frequency: "WEEKLY", occurrences: 1 },
    },
    {
      name: "P",
      dateFormatted: "07/03/26",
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

  // Missing required fields (phone, email, cpf) fail with field-specific errors
  const missingRequired = patientInputSchema.safeParse({
    name: "Ana Paula Costa",
    phone: "",
    email: "",
    cpf: "",
  });
  assert.equal(missingRequired.success, false);
  if (!missingRequired.success) {
    const errs = missingRequired.error.flatten().fieldErrors;
    assert.ok(errs.phone?.length);
    assert.ok(errs.email?.length);
    assert.ok(errs.cpf?.length);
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
