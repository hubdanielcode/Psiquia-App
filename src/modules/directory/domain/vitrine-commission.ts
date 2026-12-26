import { isActiveAppointmentSlotOccupant, isStripeConnectReady } from "@/modules/billing/domain/stripe-connect-utils";

export const VITRINE_COMMISSION_TERMS_VERSION = "2026-12-25-v2";

export function hasAcceptedLatestVitrineTerms(version: string | null | undefined): boolean {
  return version === VITRINE_COMMISSION_TERMS_VERSION;
}

export interface VitrineListingConfigLike {
  directoryListed?: boolean | null;
  directoryListedAt?: Date | null;
  commissionOptIn?: boolean | null;
  stripeConnectAccountId?: string | null;
  stripeConnectChargesEnabled?: boolean | null;
  stripeConnectPayoutsEnabled?: boolean | null;
}

/**
 * Returns `true` only when a psychologist is actively listed on the Vitrine
 * with commission opt-in, a recorded first-listing timestamp, and an active
 * Stripe Connect account (charges + payouts enabled).
 */
export function isPsychologistListedForCommission(
  config: VitrineListingConfigLike | null | undefined,
): boolean {
  if (!config) return false;
  if (!config.directoryListed) return false;
  if (!config.commissionOptIn) return false;
  if (!(config.directoryListedAt instanceof Date) || Number.isNaN(config.directoryListedAt.getTime())) {
    return false;
  }
  return isStripeConnectReady(config);
}

/**
 * Computes the immutable `directoryListedAt` value when toggling directory listing.
 * Once set on first listing, it is NEVER overwritten by delisting and relisting.
 */
export function resolveNextDirectoryListedAt(
  existingListedAt: Date | null | undefined,
  nextDirectoryListed: boolean,
  now: Date = new Date(),
): Date | null {
  if (existingListedAt instanceof Date && !Number.isNaN(existingListedAt.getTime())) {
    return existingListedAt;
  }
  return nextDirectoryListed ? now : null;
}

/**
 * Normalizes a CPF string to digits only (11 digits when valid).
 */
export function normalizeCpfDigits(cpf: string | null | undefined): string | null {
  if (!cpf) return null;
  const digits = cpf.replace(/\D/g, "");
  return digits.length > 0 ? digits : null;
}

/**
 * Normalizes a patient name for accent-insensitive, case-insensitive, whitespace-collapsed matching.
 */
export function normalizePatientNameForMatch(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export interface PatientMatchTarget {
  cpf: string | null | undefined;
  email: string | null | undefined;
  name: string | null | undefined;
}

export interface PatientMatchCandidate {
  cpf?: string | null;
  email?: string | null;
  name?: string | null;
}

/**
 * Matches an existing Patient record of the same psychologist against the booking patient.
 *
 * Priority & anti-homonym rules:
 * 1. Normalized CPF digits is the primary key (recognizes same patient across email/mask changes).
 * 2. When both records carry a CPF and they differ, never match by name or email (avoids homonym collision).
 * 3. When the stored record lacks a CPF (legacy manual record), match by normalized email or normalized name.
 */
export function doesPatientRecordMatchBooking(
  candidate: PatientMatchCandidate,
  target: PatientMatchTarget,
): boolean {
  const targetCpf = normalizeCpfDigits(target.cpf);
  const candCpf = normalizeCpfDigits(candidate.cpf);

  if (targetCpf && candCpf) {
    return targetCpf === candCpf;
  }

  const targetEmail = target.email?.trim().toLowerCase() ?? "";
  const candEmail = candidate.email?.trim().toLowerCase() ?? "";
  if (targetEmail && candEmail && targetEmail === candEmail) {
    return true;
  }

  const targetName = normalizePatientNameForMatch(target.name);
  const candName = normalizePatientNameForMatch(candidate.name);
  if (targetName && candName && targetName === candName) {
    return true;
  }

  return false;
}

export interface PriorPatientRecord {
  id: string;
  name: string;
  email: string | null;
  cpf: string | null;
  acquisitionSource: string;
  created_at: Date;
}

export interface PriorAppointmentRecord {
  id: string;
  patientId: string | null;
  bookedByUserId: string | null;
  name: string;
  confirmationStatus: string;
  isPaid: boolean;
  stripePaymentIntentId: string | null;
  paymentHoldExpiresAt?: Date | null;
  acquisitionSource: string;
  created_at: Date;
}

const PUBLIC_BOOKING_SOURCES = new Set(["MARKETPLACE", "DIRECT_LINK"]);
const NON_QUALIFYING_STATUSES = new Set(["CANCELLED", "AWAITING_PAYMENT"]);

function isAppointmentPaidViaStripe(appt: PriorAppointmentRecord): boolean {
  if (NON_QUALIFYING_STATUSES.has(appt.confirmationStatus)) return false;
  return Boolean(appt.isPaid && appt.stripePaymentIntentId?.trim());
}

/**
 * Evaluates whether a booking patient has a valid prior history with the psychologist
 * that exempts the booking from Vitrine commission.
 *
 * Anti-circumvention rules:
 * - Never uses `Appointment.date` (psychologist can create manual backdated appointments).
 * - Rule (a): Patient or Appointment created BEFORE `directoryListedAt` (excluding records
 *   generated by the public booking flow itself and excluding CANCELLED / AWAITING_PAYMENT)
 *   counts as valid prior history, even without a session.
 * - Rule (b): Anything created AT OR AFTER `directoryListedAt` ONLY counts if it is an
 *   Appointment paid through the platform via Stripe (`stripePaymentIntentId` set + `isPaid: true`
 *   + not CANCELLED/AWAITING_PAYMENT). Manual patients, manual confirmed backdated appointments,
 *   and manually toggled `isPaid: true` without Stripe NEVER exempt commission.
 * - Rule (c): `AWAITING_PAYMENT` and `CANCELLED` appointments NEVER count.
 */
export function hasValidPriorHistoryForCommission(params: {
  directoryListedAt: Date;
  matchingPatients: readonly PriorPatientRecord[];
  priorAppointments: readonly PriorAppointmentRecord[];
  bookingUserId: string;
  bookingName: string;
}): boolean {
  const listedAtMs = params.directoryListedAt.getTime();
  const matchingPatientIds = new Set(params.matchingPatients.map((p) => p.id));
  const targetNameNormalized = normalizePatientNameForMatch(params.bookingName);

  // Rule (a) on Patient records: created before directoryListedAt (excluding public booking flow records)
  for (const patient of params.matchingPatients) {
    if (
      patient.created_at.getTime() < listedAtMs &&
      !PUBLIC_BOOKING_SOURCES.has(patient.acquisitionSource)
    ) {
      return true;
    }
  }

  // Rules (a), (b), (c) on Appointment records belonging to this patient & psychologist
  for (const appt of params.priorAppointments) {
    // Rule (c): AWAITING_PAYMENT and CANCELLED never count
    if (NON_QUALIFYING_STATUSES.has(appt.confirmationStatus)) {
      continue;
    }

    const belongsToPatient =
      (appt.patientId !== null && matchingPatientIds.has(appt.patientId)) ||
      (appt.bookedByUserId !== null && appt.bookedByUserId === params.bookingUserId) ||
      (appt.patientId === null &&
        targetNameNormalized.length > 0 &&
        normalizePatientNameForMatch(appt.name) === targetNameNormalized);

    if (!belongsToPatient) {
      continue;
    }

    // Rule (a): created before directoryListedAt (excluding records from the public booking flow)
    if (
      appt.created_at.getTime() < listedAtMs &&
      !PUBLIC_BOOKING_SOURCES.has(appt.acquisitionSource)
    ) {
      return true;
    }

    // Rule (b): created at or after directoryListedAt -> ONLY Stripe-paid appointments count
    if (isAppointmentPaidViaStripe(appt)) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether the same booking patient already has an active (unexpired) AWAITING_PAYMENT hold
 * with this psychologist, preventing duplicate simultaneous commission checkouts.
 */
export function hasActivePendingMarketplaceHoldForPatient(params: {
  matchingPatientIds: ReadonlySet<string>;
  bookingUserId: string;
  priorAppointments: readonly PriorAppointmentRecord[];
  now?: Date;
}): boolean {
  const now = params.now ?? new Date();
  for (const appt of params.priorAppointments) {
    if (appt.confirmationStatus !== "AWAITING_PAYMENT") continue;
    if (!isActiveAppointmentSlotOccupant(appt, now)) continue;
    const belongsToPatient =
      (appt.patientId !== null && params.matchingPatientIds.has(appt.patientId)) ||
      (appt.bookedByUserId !== null && appt.bookedByUserId === params.bookingUserId);
    if (belongsToPatient) {
      return true;
    }
  }
  return false;
}
