import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_COMMISSION_PERCENT,
  buildProfessionalJsonLd,
  calculateLeadCommissionCents,
  directoryProfileSchema,
  formatLeadStatusLabel,
  formatLocationLabel,
  formatModalityLabel,
  isPublicDirectoryEntryEligible,
  normalizeAcquisitionSource,
  resolveLeadStatusOnAppointmentDelete,
  serializeJsonLd,
} from "@/modules/directory/domain/directory-utils";

test("calculateLeadCommissionCents defaults to 20%, rounds cents, and guards invalid inputs", () => {
  assert.equal(DEFAULT_COMMISSION_PERCENT, 20);
  assert.equal(calculateLeadCommissionCents(15000), 3000); // R$ 150 -> R$ 30
  assert.equal(calculateLeadCommissionCents(18550, 20), 3710);
  assert.equal(calculateLeadCommissionCents(10003, 20), 2001); // 2000.6 rounds to 2001
  assert.equal(calculateLeadCommissionCents(0), 0);
  assert.equal(calculateLeadCommissionCents(-500), 0);
  assert.equal(calculateLeadCommissionCents(null), 0);
  assert.equal(calculateLeadCommissionCents(undefined), 0);
  assert.equal(calculateLeadCommissionCents(Number.NaN), 0);
  assert.equal(calculateLeadCommissionCents(Number.POSITIVE_INFINITY), 0);
  assert.equal(calculateLeadCommissionCents(10000, 150), 10000); // clamped at 100%
  assert.equal(calculateLeadCommissionCents(10000, 0), 0);
  assert.equal(calculateLeadCommissionCents(10000, -10), 0);
  assert.equal(calculateLeadCommissionCents(10000, Number.NaN), 0);
});

test("normalizeAcquisitionSource maps all query aliases, trims whitespace, and falls back safely", () => {
  assert.equal(normalizeAcquisitionSource("marketplace"), "MARKETPLACE");
  assert.equal(normalizeAcquisitionSource("  DIRETORIO  "), "MARKETPLACE");
  assert.equal(normalizeAcquisitionSource("directory"), "MARKETPLACE");
  assert.equal(normalizeAcquisitionSource("referral"), "REFERRAL");
  assert.equal(normalizeAcquisitionSource("indicacao"), "REFERRAL");
  assert.equal(normalizeAcquisitionSource("ref"), "REFERRAL");
  assert.equal(normalizeAcquisitionSource("direct"), "DIRECT_LINK");
  assert.equal(normalizeAcquisitionSource("direct_link"), "DIRECT_LINK");
  assert.equal(normalizeAcquisitionSource("bio"), "DIRECT_LINK");
  assert.equal(normalizeAcquisitionSource("manual"), "MANUAL");
  assert.equal(normalizeAcquisitionSource("unknown"), "DIRECT_LINK");
  assert.equal(normalizeAcquisitionSource(""), "DIRECT_LINK");
  assert.equal(normalizeAcquisitionSource(null, "MANUAL"), "MANUAL");
  assert.equal(normalizeAcquisitionSource(undefined, "MANUAL"), "MANUAL");
});

test("formatModalityLabel, formatLocationLabel, and formatLeadStatusLabel return PT-BR labels for all variants", () => {
  assert.equal(formatModalityLabel("ONLINE"), "Online");
  assert.equal(formatModalityLabel("PRESENCIAL"), "Presencial");
  assert.equal(formatModalityLabel("AMBOS"), "Online e Presencial");
  assert.equal(formatModalityLabel(null), "Online");
  assert.equal(formatModalityLabel("INVALID"), "Online");

  assert.equal(formatLocationLabel("Ipirá", "ba", "ONLINE"), "Online • Ipirá - BA");
  assert.equal(formatLocationLabel(null, null, "ONLINE"), "Atendimento Online (Todo o Brasil)");
  assert.equal(formatLocationLabel("   ", "  ", "ONLINE"), "Atendimento Online (Todo o Brasil)");
  assert.equal(formatLocationLabel("Salvador", null, "ONLINE"), "Online • Salvador");
  assert.equal(formatLocationLabel(null, "sp", "ONLINE"), "Online • SP");
  assert.equal(formatLocationLabel("Salvador", "BA", "PRESENCIAL"), "Presencial • Salvador - BA");
  assert.equal(formatLocationLabel(null, null, "PRESENCIAL"), "Atendimento Presencial");
  assert.equal(formatLocationLabel("São Paulo", "SP", "AMBOS"), "Online e Presencial • São Paulo - SP");
  assert.equal(formatLocationLabel(null, null, "AMBOS"), "Online e Presencial");

  assert.equal(formatLeadStatusLabel("BOOKED"), "Agendado");
  assert.equal(formatLeadStatusLabel("COMPLETED"), "Sessão realizada");
  assert.equal(formatLeadStatusLabel("INVOICED"), "Faturado");
  assert.equal(formatLeadStatusLabel("PAID"), "Comissão paga");
  assert.equal(formatLeadStatusLabel("NO_SHOW_WAIVED"), "Isento (cancelado/falta)");
  assert.equal(formatLeadStatusLabel("UNKNOWN"), "Agendado");
});

test("directoryProfileSchema validates specialties, field bounds, optional empties, and Brazilian UFs", () => {
  const valid = directoryProfileSchema.safeParse({
    directoryListed: true,
    commissionOptIn: true,
    acceptingNewPatients: true,
    specialties: ["Ansiedade", "TDAH", "Terapia de Casal"],
    approach: "Terapia Cognitivo-Comportamental (TCC)",
    modality: "AMBOS",
    city: "Ipirá",
    state: "ba",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.state, "BA");
  }

  // Empty optional fields and defaults pass cleanly
  const minimal = directoryProfileSchema.safeParse({
    directoryListed: false,
    commissionOptIn: false,
    acceptingNewPatients: false,
    approach: "",
    city: "  ",
    state: "",
  });
  assert.equal(minimal.success, true);
  if (minimal.success) {
    assert.deepEqual(minimal.data.specialties, []);
    assert.equal(minimal.data.modality, "ONLINE");
    assert.equal(minimal.data.city, "");
  }

  const invalidUf = directoryProfileSchema.safeParse({
    directoryListed: true,
    commissionOptIn: false,
    acceptingNewPatients: true,
    specialties: ["Ansiedade"],
    modality: "ONLINE",
    state: "XX",
  });
  assert.equal(invalidUf.success, false);

  const tooManySpecialties = directoryProfileSchema.safeParse({
    directoryListed: true,
    commissionOptIn: false,
    acceptingNewPatients: true,
    specialties: ["A1", "A2", "A3", "A4", "A5", "A6", "A7"],
    modality: "ONLINE",
  });
  assert.equal(tooManySpecialties.success, false);

  const shortSpecialty = directoryProfileSchema.safeParse({
    directoryListed: true,
    commissionOptIn: false,
    acceptingNewPatients: true,
    specialties: ["A"],
    modality: "ONLINE",
  });
  assert.equal(shortSpecialty.success, false);

  const invalidModality = directoryProfileSchema.safeParse({
    directoryListed: true,
    commissionOptIn: false,
    acceptingNewPatients: true,
    modality: "HIBRIDO",
  });
  assert.equal(invalidModality.success, false);
});

test("buildProfessionalJsonLd emits valid Schema.org MedicalBusiness payload and sanitizes edge cases", () => {
  const jsonLd = buildProfessionalJsonLd({
    displayName: "  Dr. Cassiano Sacramento  ",
    professionalRegistry: "CRP 03/12345",
    description: "Psicologia clínica online e presencial.",
    url: "https://psiquia-app-nvt7.vercel.app/agendar/cassiano-sacramento",
    city: "Ipirá",
    state: "ba",
    modality: "AMBOS",
    priceCents: 15000,
    specialties: ["Ansiedade", "  ", "Autoestima"],
  });

  assert.equal(jsonLd["@context"], "https://schema.org");
  assert.equal(jsonLd["@type"], "MedicalBusiness");
  assert.equal(jsonLd.name, "Dr. Cassiano Sacramento");
  assert.equal(jsonLd.priceRange, "R$ 150.00");
  assert.equal(jsonLd.areaServed, "BR");
  assert.deepEqual(jsonLd.knowsAbout, ["Ansiedade", "Autoestima"]);
  assert.deepEqual(jsonLd.address, {
    "@type": "PostalAddress",
    addressLocality: "Ipirá",
    addressRegion: "BA",
    addressCountry: "BR",
  });

  // Presencial without location, non-finite price, and fallback description
  const minimal = buildProfessionalJsonLd({
    displayName: "Dra. Ana",
    professionalRegistry: "CRP 06/99999",
    description: "   ",
    url: "https://psiquia.app/agendar/dra-ana",
    city: "   ",
    state: "  ",
    modality: "PRESENCIAL",
    priceCents: Number.POSITIVE_INFINITY,
    specialties: [],
  });
  assert.equal(minimal.description, "Agende sua sessão de psicologia com Dra. Ana (CRP 06/99999).");
  assert.equal("address" in minimal, false);
  assert.equal("priceRange" in minimal, false);
  assert.equal("areaServed" in minimal, false);
  assert.equal("knowsAbout" in minimal, false);
});

test("serializeJsonLd escapes script-breaking characters while keeping valid JSON", () => {
  const payload = {
    name: "Dr. </script><script>alert(1)</script> & Co",
    note: "line\u2028sep\u2029end",
  };
  const serialized = serializeJsonLd(payload);

  assert.equal(serialized.includes("<"), false);
  assert.equal(serialized.includes(">"), false);
  assert.equal(serialized.includes("&"), false);
  assert.equal(serialized.includes("\u2028"), false);
  assert.equal(serialized.includes("\u2029"), false);
  assert.deepEqual(JSON.parse(serialized), payload);
});

test("resolveLeadStatusOnAppointmentDelete waives BOOKED/unknown leads but preserves earned commissions", () => {
  assert.equal(resolveLeadStatusOnAppointmentDelete("BOOKED"), "NO_SHOW_WAIVED");
  assert.equal(resolveLeadStatusOnAppointmentDelete("COMPLETED"), "COMPLETED");
  assert.equal(resolveLeadStatusOnAppointmentDelete("INVOICED"), "INVOICED");
  assert.equal(resolveLeadStatusOnAppointmentDelete("PAID"), "PAID");
  assert.equal(resolveLeadStatusOnAppointmentDelete("NO_SHOW_WAIVED"), "NO_SHOW_WAIVED");
  assert.equal(resolveLeadStatusOnAppointmentDelete("UNEXPECTED_STATUS"), "NO_SHOW_WAIVED");
});

test("isPublicDirectoryEntryEligible allows VERIFIED Pro/Ultra and Admins without requiring document blob", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");

  const base = {
    directoryListed: true,
    commissionOptIn: true,
    stripeConnectReady: true,
    bookingEnabled: true,
    acceptingNewPatients: true,
    bookingSlug: "dra-marina-qa",
    crpVerificationStatus: "VERIFIED",
    crpCode: "06/300003",
    professionalRegistry: "CRP 06/300003",
    isOwnerAdmin: false,
    hasActiveProSubscription: true,
  };

  assert.equal(isPublicDirectoryEntryEligible(base), true);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, directoryListed: false }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, commissionOptIn: false }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, stripeConnectReady: false }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, bookingEnabled: false }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, acceptingNewPatients: false }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, bookingSlug: "" }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, hasActiveProSubscription: false }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, crpVerificationStatus: "SUBMITTED" }), false);
  assert.equal(isPublicDirectoryEntryEligible({ ...base, crpVerificationStatus: "REJECTED" }), false);
  assert.equal(
    isPublicDirectoryEntryEligible({
      ...base,
      crpCode: null,
      professionalRegistry: null,
    }),
    false
  );

  // Admins with booking, commissionOptIn and Stripe Connect enabled can appear on Vitrine without an external subscription or CRP
  assert.equal(
    isPublicDirectoryEntryEligible({
      ...base,
      crpCode: null,
      professionalRegistry: null,
      crpVerificationStatus: "UNSUBMITTED",
      hasActiveProSubscription: false,
      isOwnerAdmin: true,
    }),
    true
  );
  assert.equal(
    isPublicDirectoryEntryEligible({
      ...base,
      commissionOptIn: false,
      isOwnerAdmin: true,
    }),
    false
  );
  assert.equal(
    isPublicDirectoryEntryEligible({
      ...base,
      stripeConnectReady: false,
      isOwnerAdmin: true,
    }),
    false
  );

  // Regression guard: the public directory search must never exclude VERIFIED profiles that lack crpDocumentData
  const directorySrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/modules/directory/application/directory-search.application.ts"),
    "utf8"
  );
  const queryStart = directorySrc.indexOf("export async function searchPublicDirectoryProfessionals");
  assert.ok(queryStart !== -1);
  const queryBody = directorySrc.slice(queryStart);
  assert.equal(queryBody.includes("crpDocumentData"), false);
});
