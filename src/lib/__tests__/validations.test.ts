import test from "node:test";
import assert from "node:assert/strict";
import {
  appointmentInputSchema,
  confirmPasswordResetSchema,
  requestPasswordResetSchema,
  signInSchema,
  signUpSchema,
} from "../validations";

test("appointmentInputSchema validates, trims, coerces hour, and normalizes output", () => {
  const result = appointmentInputSchema.safeParse({
    name: "  Maria Clara Oliveira  ",
    dateFormatted: "07/marco/2026",
    hour: "14",
    notes: "   ",
  });

  assert.equal(result.success, true);
  if (result.success) {
    assert.equal(result.data.name, "Maria Clara Oliveira");
    assert.equal(result.data.dateFormatted, "07/Março/2026");
    assert.equal(result.data.hour, 14);
    assert.equal(result.data.isPaid, false);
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

  const maxValid = appointmentInputSchema.safeParse({
    name: "A".repeat(120),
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

  // Exact boundary lengths: name 2 & 100, password 6 & 72
  assert.equal(
    signUpSchema.safeParse({
      name: "Ab",
      email: "ab@example.com",
      password: "123456",
      confirmPassword: "123456",
    }).success,
    true
  );
  const maxPwd = "p".repeat(72);
  assert.equal(
    signUpSchema.safeParse({
      name: "N".repeat(100),
      email: "max@example.com",
      password: maxPwd,
      confirmPassword: maxPwd,
    }).success,
    true
  );

  // Name > 100 chars fails
  assert.equal(
    signUpSchema.safeParse({
      name: "N".repeat(101),
      email: "max@example.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }).success,
    false
  );

  // Whitespace-padded 1-char name fails after trim
  const shortName = signUpSchema.safeParse({
    name: "  A  ",
    email: "joao@example.com",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  assert.equal(shortName.success, false);

  // Mismatched confirmPassword reports error on confirmPassword field
  const mismatch = signUpSchema.safeParse({
    name: "João",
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
      name: "João",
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

test("appointmentInputSchema validates optional WhatsApp phone and BRL priceCents", () => {
  const valid = appointmentInputSchema.safeParse({
    name: "Paciente Pro",
    dateFormatted: "05/Dezembro/2026",
    hour: 15,
    phone: "(11) 98888-7777",
    priceCents: 25000,
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.phone, "(11) 98888-7777");
    assert.equal(valid.data.priceCents, 25000);
  }

  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/Dezembro/2026",
      hour: 15,
      phone: "123",
    }).success,
    false
  );
  assert.equal(
    appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: "05/Dezembro/2026",
      hour: 15,
      priceCents: -100,
    }).success,
    false
  );
});
