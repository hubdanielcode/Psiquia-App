import test from "node:test";
import assert from "node:assert/strict";
import {
  getUserInitials,
  isValidAvatarImage,
  MAX_AVATAR_DATA_URL_LENGTH,
  professionalProfileUpdateSchema,
  profileUpdateSchema,
} from "@/modules/directory/domain/profile-utils";

test("isValidAvatarImage accepts empty, valid image data URLs, and https URLs while rejecting unsafe or oversized values", () => {
  assert.equal(isValidAvatarImage(null), true);
  assert.equal(isValidAvatarImage(undefined), true);
  assert.equal(isValidAvatarImage(""), true);

  assert.equal(
    isValidAvatarImage("data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA="),
    true
  );
  assert.equal(
    isValidAvatarImage("data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD="),
    true
  );
  assert.equal(
    isValidAvatarImage("https://lh3.googleusercontent.com/a/example-photo"),
    true
  );

  // Reject SVG, javascript, non-HTTPS, and oversized payloads
  assert.equal(
    isValidAvatarImage("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="),
    false
  );
  assert.equal(isValidAvatarImage("javascript:alert(1)"), false);
  assert.equal(isValidAvatarImage("http://example.com/photo.jpg"), false);
  assert.equal(
    isValidAvatarImage(
      `data:image/jpeg;base64,${"A".repeat(MAX_AVATAR_DATA_URL_LENGTH)}`
    ),
    false
  );
});

test("profileUpdateSchema validates full names and optional avatar images", () => {
  const valid = profileUpdateSchema.safeParse({
    name: "Ana Carolina Silva",
    image: "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
  });
  assert.equal(valid.success, true);

  const emptyImage = profileUpdateSchema.safeParse({
    name: "Lucas Ferreira",
    image: "",
  });
  assert.equal(emptyImage.success, true);
  if (emptyImage.success) {
    assert.equal(emptyImage.data.image, null);
  }

  const singleWordName = profileUpdateSchema.safeParse({
    name: "Ana",
    image: null,
  });
  assert.equal(singleWordName.success, false);

  const badAvatar = profileUpdateSchema.safeParse({
    name: "Ana Carolina Silva",
    image: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
  });
  assert.equal(badAvatar.success, false);
});

test("getUserInitials builds Nome+Sobrenome initials ignoring honorifics with email and fallback support", () => {
  assert.equal(getUserInitials("Ana Carolina Silva", "ana@example.com"), "AS");
  assert.equal(getUserInitials("Dra. Mariana Costa", null), "MC");
  assert.equal(getUserInitials("Beatriz N.", null), "BN");
  assert.equal(getUserInitials("", "lucas@example.com"), "L");
  assert.equal(getUserInitials(null, null), "P");
});

test("professionalProfileUpdateSchema validates consultation price, specialties limit, state UF, and modality", () => {
  const valid = professionalProfileUpdateSchema.safeParse({
    professionalTitle: "Psicólogo Clínico",
    professionalRegistry: "CRP 03/12345",
    defaultBookingPriceCents: 18000,
    modality: "AMBOS",
    approach: "Terapia Cognitivo-Comportamental (TCC)",
    city: "Salvador",
    state: "ba",
    bookingDescription: "Atendimento online e presencial para adultos.",
    specialties: ["Ansiedade", "Estresse e Burnout"],
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.state, "BA");
  }

  const tooManySpecialties = professionalProfileUpdateSchema.safeParse({
    modality: "ONLINE",
    specialties: ["Ansiedade", "TDAH", "Luto", "Autoestima", "Depressão", "Casal", "Extra"],
  });
  assert.equal(tooManySpecialties.success, false);

  const negativePrice = professionalProfileUpdateSchema.safeParse({
    modality: "ONLINE",
    defaultBookingPriceCents: -100,
  });
  assert.equal(negativePrice.success, false);

  const invalidState = professionalProfileUpdateSchema.safeParse({
    modality: "ONLINE",
    state: "XX",
  });
  assert.equal(invalidState.success, false);
});
