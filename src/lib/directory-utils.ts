import { z } from "zod";

/**
 * Pure, browser-safe helpers for the Public Psychologists Directory (/psicologos),
 * lead attribution, and 20% performance commission calculations.
 */

export const DEFAULT_COMMISSION_PERCENT = 20;

export const DIRECTORY_SPECIALTIES = [
  "Ansiedade",
  "Depressão",
  "Estresse e Burnout",
  "Terapia de Casal",
  "TDAH",
  "Autoestima",
  "Luto",
  "Relacionamentos",
  "Carreira e Propósito",
  "Infância e Adolescência",
  "Transtornos Alimentares",
  "Fobias e Pânico",
  "Dependência Emocional",
  "Sexualidade",
  "Avaliação Psicológica",
] as const;

export const DIRECTORY_APPROACHES = [
  "Terapia Cognitivo-Comportamental (TCC)",
  "Psicanálise",
  "Gestalt-Terapia",
  "Terapia Sistêmica",
  "Humanista / Centrada na Pessoa",
  "Análise do Comportamento (ABA / FAP / ACT)",
  "Psicologia Analítica (Junguiana)",
  "Fenomenológica-Existencial",
  "EMDR / Trauma",
] as const;

export const DIRECTORY_MODALITIES = ["ONLINE", "PRESENCIAL", "AMBOS"] as const;
export type DirectoryModality = (typeof DIRECTORY_MODALITIES)[number];

export const ACQUISITION_SOURCES = [
  "MANUAL",
  "DIRECT_LINK",
  "MARKETPLACE",
  "REFERRAL",
] as const;
export type AcquisitionSource = (typeof ACQUISITION_SOURCES)[number];

export const LEAD_STATUSES = [
  "BOOKED",
  "COMPLETED",
  "INVOICED",
  "PAID",
  "NO_SHOW_WAIVED",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const BRAZIL_UF_LIST = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO",
  "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
  "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

/**
 * Normalizes a lead's acquisition source from a query alias to the closed enum.
 *
 * @param raw - The raw source string, possibly empty or in Portuguese.
 * @param fallback - The source to use when the value is unknown.
 * @returns The normalized acquisition source.
 */
export function normalizeAcquisitionSource(
  raw: string | null | undefined,
  fallback: AcquisitionSource = "DIRECT_LINK"
): AcquisitionSource {
  if (!raw) return fallback;
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === "marketplace" || cleaned === "diretorio" || cleaned === "directory" || cleaned === "vitrine") {
    return "MARKETPLACE";
  }
  if (cleaned === "referral" || cleaned === "indicacao" || cleaned === "ref") {
    return "REFERRAL";
  }
  if (cleaned === "direct" || cleaned === "direct_link" || cleaned === "bio") {
    return "DIRECT_LINK";
  }
  if (cleaned === "manual") {
    return "MANUAL";
  }
  return fallback;
}

/**
 * Calculates the referral commission for a booked session, in centavos.
 * Invalid or non-positive inputs yield zero so a bad record never creates a charge.
 *
 * @param sessionPriceCents - The session price in BRL centavos.
 * @param commissionPercent - The commission percentage, clamped to 0–100.
 * @returns The commission in BRL centavos, never negative.
 */
export function calculateLeadCommissionCents(
  sessionPriceCents: number | null | undefined,
  commissionPercent: number = DEFAULT_COMMISSION_PERCENT
): number {
  if (
    typeof sessionPriceCents !== "number" ||
    !Number.isFinite(sessionPriceCents) ||
    sessionPriceCents <= 0
  ) {
    return 0;
  }
  if (
    typeof commissionPercent !== "number" ||
    !Number.isFinite(commissionPercent) ||
    commissionPercent <= 0
  ) {
    return 0;
  }
  const clampedPercent = Math.min(100, Math.max(0, commissionPercent));
  return Math.round((sessionPriceCents * clampedPercent) / 100);
}

/**
 * Translates a directory modality to a PT-BR label.
 *
 * @param modality - The stored modality value.
 * @returns The PT-BR label, defaulting to online.
 */
export function formatModalityLabel(modality: string | null | undefined): string {
  switch (modality) {
    case "PRESENCIAL":
      return "Presencial";
    case "AMBOS":
      return "Online e Presencial";
    case "ONLINE":
    default:
      return "Online";
  }
}

/**
 * Builds the PT-BR location label shown in the public directory.
 *
 * @param city - The professional's city, if any.
 * @param state - The professional's state, if any.
 * @param modality - The appointment modality.
 * @returns A label that combines the modality and the known location.
 */
export function formatLocationLabel(
  city: string | null | undefined,
  state: string | null | undefined,
  modality: string | null | undefined
): string {
  const cleanCity = city?.trim();
  const cleanState = state?.trim().toUpperCase();
  const cityState =
    cleanCity && cleanState
      ? `${cleanCity} - ${cleanState}`
      : cleanCity || cleanState || null;

  if (modality === "ONLINE") {
    return cityState ? `Online • ${cityState}` : "Atendimento Online (Todo o Brasil)";
  }
  if (modality === "PRESENCIAL") {
    return cityState ? `Presencial • ${cityState}` : "Atendimento Presencial";
  }
  return cityState ? `Online e Presencial • ${cityState}` : "Online e Presencial";
}

/**
 * Translates a marketing lead status to a PT-BR label.
 *
 * @param status - The stored lead status.
 * @returns The PT-BR label, defaulting to the booked label for unknown values.
 */
export function formatLeadStatusLabel(status: string): string {
  switch (status) {
    case "BOOKED":
      return "Agendado";
    case "COMPLETED":
      return "Sessão realizada";
    case "INVOICED":
      return "Faturado";
    case "PAID":
      return "Comissão paga";
    case "NO_SHOW_WAIVED":
      return "Isento (cancelado/falta)";
    default:
      return "Agendado";
  }
}

/**
 * Determines the resulting `AcquisitionLead` status when its linked appointment is deleted:
 * `BOOKED` transitions to `NO_SHOW_WAIVED`; already-earned statuses are preserved unchanged.
 *
 * @param currentStatus - Current status string of the linked `AcquisitionLead`.
 * @returns Resulting {@link LeadStatus} after appointment deletion.
 */
export function resolveLeadStatusOnAppointmentDelete(
  currentStatus: string
): LeadStatus {
  if (currentStatus === "BOOKED") {
    return "NO_SHOW_WAIVED";
  }
  if (
    currentStatus === "COMPLETED" ||
    currentStatus === "INVOICED" ||
    currentStatus === "PAID" ||
    currentStatus === "NO_SHOW_WAIVED"
  ) {
    return currentStatus;
  }
  return "NO_SHOW_WAIVED";
}

export const directoryProfileSchema = z.object({
  directoryListed: z.boolean(),
  commissionOptIn: z.boolean(),
  acceptingNewPatients: z.boolean(),
  specialties: z
    .array(z.string().trim().min(2).max(60))
    .max(6, "Selecione no máximo 6 especialidades.")
    .default([]),
  approach: z
    .string()
    .trim()
    .max(80, "Abordagem muito longa.")
    .optional()
    .or(z.literal("")),
  modality: z.enum(DIRECTORY_MODALITIES).default("ONLINE"),
  city: z
    .string()
    .trim()
    .max(60, "Nome da cidade muito longo.")
    .optional()
    .or(z.literal("")),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (stateCode) => stateCode === "" || (BRAZIL_UF_LIST as readonly string[]).includes(stateCode),
      "Selecione uma UF válida."
    )
    .optional()
    .or(z.literal("")),
});

export type DirectoryProfileInput = z.infer<typeof directoryProfileSchema>;

export interface DirectoryProfessionalCardDTO {
  slug: string;
  displayName: string;
  avatarUrl?: string | null;
  professionalTitle: string | null;
  professionalRegistry: string | null;
  bookingDescription: string | null;
  specialties: string[];
  approach: string | null;
  modality: DirectoryModality;
  city: string | null;
  state: string | null;
  slotDurationMinutes: number;
  defaultBookingPriceCents: number | null;
  acceptingNewPatients: boolean;
  averageRating?: number | null;
  reviewCount?: number;
}

export interface ClientDirectoryFilterState {
  q?: string;
  specialty?: string;
  modality?: string;
  state?: string;
  city?: string;
}

function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Pure, instant client-side filter for the public `/psicologos` directory.
 * Accent-insensitive and case-insensitive across name, title, CRP, city, state,
 * approach, specialties, and bio, supporting multi-term queries.
 *
 * @param professionals - Directory professional cards to filter.
 * @param filters - Active search query, specialty, modality, and state filters.
 * @returns Filtered array of matching {@link DirectoryProfessionalCardDTO} items.
 */
export function filterDirectoryProfessionals(
  professionals: readonly DirectoryProfessionalCardDTO[],
  filters: ClientDirectoryFilterState
): DirectoryProfessionalCardDTO[] {
  const cleanQ = normalizeSearchText(filters.q);
  const queryTokens = cleanQ ? cleanQ.split(" ").filter(Boolean) : [];
  const cleanSpecialty = normalizeSearchText(filters.specialty);
  const cleanModality = filters.modality?.trim().toUpperCase() ?? "";
  const cleanState = filters.state?.trim().toUpperCase() ?? "";
  const cleanCity = normalizeSearchText(filters.city);

  return professionals.filter((pro) => {
    if (cleanSpecialty && cleanSpecialty !== "all") {
      const hasSpecialty = pro.specialties.some(
        (spec) => normalizeSearchText(spec) === cleanSpecialty
      );
      if (!hasSpecialty) {
        return false;
      }
    }

    if (cleanModality === "ONLINE") {
      if (pro.modality !== "ONLINE" && pro.modality !== "AMBOS") {
        return false;
      }
    } else if (cleanModality === "PRESENCIAL") {
      if (pro.modality !== "PRESENCIAL" && pro.modality !== "AMBOS") {
        return false;
      }
    }

    if (cleanState && cleanState !== "ALL") {
      if ((pro.state ?? "").trim().toUpperCase() !== cleanState) {
        return false;
      }
    }

    if (cleanCity && cleanCity !== "all") {
      if (normalizeSearchText(pro.city) !== cleanCity) {
        return false;
      }
    }

    if (queryTokens.length > 0) {
      const haystack = [
        pro.displayName,
        pro.professionalTitle,
        pro.professionalRegistry,
        pro.bookingDescription,
        pro.city,
        pro.state,
        pro.approach,
        ...pro.specialties,
      ]
        .map(normalizeSearchText)
        .filter(Boolean)
        .join(" ");

      if (!queryTokens.every((token) => haystack.includes(token))) {
        return false;
      }
    }

    return true;
  });
}

export interface ProfessionalJsonLdInput {
  displayName: string;
  professionalTitle?: string | null;
  professionalRegistry?: string | null;
  description?: string | null;
  url: string;
  city?: string | null;
  state?: string | null;
  modality?: string | null;
  priceCents?: number | null;
  specialties?: string[];
}

/**
 * Builds Schema.org `MedicalBusiness` JSON-LD for SEO on public psychologist booking pages.
 *
 * @param input - Professional profile details used to populate structured metadata.
 * @returns Plain JSON-LD object ready for serialization via {@link serializeJsonLd}.
 */
export function buildProfessionalJsonLd(input: ProfessionalJsonLdInput) {
  const cleanName = input.displayName.trim();
  const cleanCity = input.city?.trim() || "";
  const cleanState = input.state?.trim().toUpperCase() || "";
  const cleanSpecialties = (input.specialties ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
  const priceBrl =
    typeof input.priceCents === "number" &&
    Number.isFinite(input.priceCents) &&
    input.priceCents > 0
      ? (input.priceCents / 100).toFixed(2)
      : undefined;

  return {
    "@context": "https://schema.org",
    "@type": "MedicalBusiness",
    name: cleanName,
    description:
      input.description?.trim() ||
      `Agende sua sessão de psicologia com ${cleanName}${
        input.professionalRegistry?.trim()
          ? ` (${input.professionalRegistry.trim()})`
          : ""
      }.`,
    url: input.url,
    medicalSpecialty: "Psychiatric",
    ...(cleanSpecialties.length > 0 ? { knowsAbout: cleanSpecialties } : {}),
    ...(cleanCity || cleanState
      ? {
          address: {
            "@type": "PostalAddress",
            ...(cleanCity ? { addressLocality: cleanCity } : {}),
            ...(cleanState ? { addressRegion: cleanState } : {}),
            addressCountry: "BR",
          },
        }
      : {}),
    ...(priceBrl
      ? {
          priceRange: `R$ ${priceBrl}`,
        }
      : {}),
    ...(input.modality === "ONLINE" || input.modality === "AMBOS"
      ? { areaServed: "BR" }
      : {}),
  };
}

/**
 * Safely serializes JSON-LD for embedding inside a `<script type="application/ld+json">` tag,
 * escaping characters that could prematurely terminate the script tag or break JS parsers.
 *
 * @param payload - JSON-LD data object to serialize.
 * @returns Escaped JSON string safe for inline script injection.
 */
export function serializeJsonLd(payload: unknown): string {
  return JSON.stringify(payload)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export interface DirectoryEntryEligibilityInput {
  directoryListed: boolean;
  bookingEnabled: boolean;
  acceptingNewPatients: boolean;
  bookingSlug: string | null | undefined;
  crpVerificationStatus: string | null | undefined;
  crpCode: string | null | undefined;
  professionalRegistry?: string | null | undefined;
  isOwnerAdmin: boolean;
  hasActiveProSubscription: boolean;
}

/**
 * Pure gate that decides whether a professional profile is eligible to appear on the public
 * `/psicologos` directory (Vitrine).
 *
 * Verified CRPs (`crpVerificationStatus === "VERIFIED"`) do NOT require a stored binary
 * document attachment (`crpDocumentData`) once approved/seeded, preventing approved profiles
 * from silently vanishing from `/psicologos`. Platform admins can also publish without an
 * external Stripe subscription when booking is enabled.
 *
 * @param input - Directory, booking, CRP, and subscription/admin flags for the profile.
 * @returns `true` when the card should be displayed in `/psicologos`.
 */
export function isPublicDirectoryEntryEligible(
  input: DirectoryEntryEligibilityInput
): boolean {
  if (!input.directoryListed || !input.bookingEnabled || !input.acceptingNewPatients) {
    return false;
  }
  if (!input.bookingSlug?.trim()) {
    return false;
  }
  if (input.isOwnerAdmin) {
    return true;
  }
  if (!input.hasActiveProSubscription) {
    return false;
  }
  if (input.crpVerificationStatus !== "VERIFIED") {
    return false;
  }
  const hasRegistry = Boolean(input.crpCode?.trim() || input.professionalRegistry?.trim());
  return hasRegistry;
}
