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
  // Exact max boundaries succeed
  const maxValid = appointmentInputSchema.safeParse({
    name: "A".repeat(120),
    dateFormatted: "05/Dezembro/2026",
    hour: 20,
    isPaid: true,
    notes: "N".repeat(300),
  });
  assert.equal(maxValid.success, true);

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

  // Wrong date formats fail
  for (const badDate of [
    "2026-12-05",
    "05/12/2026",
    "5/Dezembro/2026",
    "05/December/2026",
    "29/Fevereiro/2026",
    "31/Abril/2026",
    "",
  ]) {
    const res = appointmentInputSchema.safeParse({
      name: "Paciente",
      dateFormatted: badDate,
      hour: 10,
    });
    assert.equal(res.success, false, `Expected dateFormatted="${badDate}" to fail`);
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

test("password reset schemas validate email, token length, and matching passwords", () => {
  const reqOk = requestPasswordResetSchema.safeParse({ email: "  USER@Mail.com " });
  assert.equal(reqOk.success, true);
  if (reqOk.success) {
    assert.equal(reqOk.data.email, "user@mail.com");
  }
  assert.equal(requestPasswordResetSchema.safeParse({ email: "bad@" }).success, false);

  const confirmOk = confirmPasswordResetSchema.safeParse({
    token: "a".repeat(64),
    password: "NewPassword123!",
    confirmPassword: "NewPassword123!",
  });
  assert.equal(confirmOk.success, true);

  const shortToken = confirmPasswordResetSchema.safeParse({
    token: "short",
    password: "NewPassword123!",
    confirmPassword: "NewPassword123!",
  });
  assert.equal(shortToken.success, false);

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
