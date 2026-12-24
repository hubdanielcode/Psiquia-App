import test from "node:test";
import assert from "node:assert/strict";
import {
  filterDirectoryProfessionals,
  type DirectoryProfessionalCardDTO,
} from "@/modules/directory/domain/directory-utils";

const SAMPLE_PROS: DirectoryProfessionalCardDTO[] = [
  {
    slug: "daniel-lorenzo",
    displayName: "Daniel Lorenzo",
    avatarUrl: null,
    professionalTitle: "Psicólogo Clínico",
    professionalRegistry: "CRP 03/12345",
    bookingDescription: "Atendimento focado em ansiedade e estresse.",
    specialties: ["Ansiedade", "Estresse e Burnout"],
    approach: "Terapia Cognitivo-Comportamental (TCC)",
    modality: "ONLINE",
    city: "Salvador",
    state: "BA",
    slotDurationMinutes: 50,
    defaultBookingPriceCents: 20000,
    acceptingNewPatients: true,
  },
  {
    slug: "ana-silva",
    displayName: "Ana Carolina Silva",
    avatarUrl: null,
    professionalTitle: "Psicanalista",
    professionalRegistry: "CRP 06/54321",
    bookingDescription: "Escuta psicanalítica presencial em São Paulo.",
    specialties: ["Depressão", "Luto"],
    approach: "Psicanálise",
    modality: "PRESENCIAL",
    city: "São Paulo",
    state: "SP",
    slotDurationMinutes: 60,
    defaultBookingPriceCents: 25000,
    acceptingNewPatients: true,
  },
  {
    slug: "lucas-costa",
    displayName: "Lucas Costa",
    avatarUrl: null,
    professionalTitle: "Psicólogo",
    professionalRegistry: "CRP 04/99887",
    bookingDescription: "Sessões online e presenciais para casais.",
    specialties: ["Terapia de Casal", "Ansiedade"],
    approach: "Terapia Sistêmica",
    modality: "AMBOS",
    city: "Belo Horizonte",
    state: "MG",
    slotDurationMinutes: 50,
    defaultBookingPriceCents: 18000,
    acceptingNewPatients: true,
  },
];

test("filterDirectoryProfessionals matches instantly on single-letter, accent-insensitive, and multi-term queries across all fields", () => {
  assert.equal(filterDirectoryProfessionals(SAMPLE_PROS, { q: "" }).length, 3);
  assert.equal(filterDirectoryProfessionals(SAMPLE_PROS, { q: "   " }).length, 3);
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "d" }).map((p) => p.slug),
    ["daniel-lorenzo", "ana-silva", "lucas-costa"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "dan" }).map((p) => p.slug),
    ["daniel-lorenzo"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "sao   paulo" }).map((p) => p.slug),
    ["ana-silva"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "depressao" }).map((p) => p.slug),
    ["ana-silva"]
  );
  // Matches across CRP, approach, title, bio, and multi-term combinations
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "03/12345" }).map((p) => p.slug),
    ["daniel-lorenzo"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "sistemica" }).map((p) => p.slug),
    ["lucas-costa"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "ansiedade salvador" }).map((p) => p.slug),
    ["daniel-lorenzo"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { q: "casais mg" }).map((p) => p.slug),
    ["lucas-costa"]
  );
  assert.equal(filterDirectoryProfessionals(SAMPLE_PROS, { q: "zzzz" }).length, 0);
});

test("filterDirectoryProfessionals filters accurately by specialty, modality, state, and combined criteria", () => {
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { specialty: "Ansiedade" }).map((p) => p.slug),
    ["daniel-lorenzo", "lucas-costa"]
  );
  // Accent/case-tolerant specialty filter from shared URLs
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { specialty: "depressao" }).map((p) => p.slug),
    ["ana-silva"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { modality: " online " }).map((p) => p.slug),
    ["daniel-lorenzo", "lucas-costa"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { modality: "PRESENCIAL" }).map((p) => p.slug),
    ["ana-silva", "lucas-costa"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { modality: "ALL" }).map((p) => p.slug),
    ["daniel-lorenzo", "ana-silva", "lucas-costa"]
  );
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, { state: " ba " }).map((p) => p.slug),
    ["daniel-lorenzo"]
  );

  // Combined multi-filter intersection
  assert.deepEqual(
    filterDirectoryProfessionals(SAMPLE_PROS, {
      q: "ansiedade",
      specialty: "Ansiedade",
      modality: "PRESENCIAL",
      state: "MG",
    }).map((p) => p.slug),
    ["lucas-costa"]
  );
  assert.equal(
    filterDirectoryProfessionals(SAMPLE_PROS, {
      specialty: "Ansiedade",
      modality: "PRESENCIAL",
      state: "BA",
    }).length,
    0
  );
});

test("filterDirectoryProfessionals handles empty lists and profiles with all nullable fields set to null", () => {
  assert.deepEqual(filterDirectoryProfessionals([], { q: "ana", state: "SP" }), []);

  const sparsePro: DirectoryProfessionalCardDTO = {
    slug: "minimal-pro",
    displayName: "Psicóloga Minimal",
    avatarUrl: null,
    professionalTitle: null,
    professionalRegistry: null,
    bookingDescription: null,
    specialties: [],
    approach: null,
    modality: "ONLINE",
    city: null,
    state: null,
    slotDurationMinutes: 50,
    defaultBookingPriceCents: null,
    acceptingNewPatients: true,
  };

  assert.equal(filterDirectoryProfessionals([sparsePro], {}).length, 1);
  assert.equal(filterDirectoryProfessionals([sparsePro], { q: "minimal" }).length, 1);
  assert.equal(filterDirectoryProfessionals([sparsePro], { state: "SP" }).length, 0);
  assert.equal(filterDirectoryProfessionals([sparsePro], { specialty: "Ansiedade" }).length, 0);
});
