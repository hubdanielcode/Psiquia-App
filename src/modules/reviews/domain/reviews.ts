import { z } from "zod";

export const REVIEW_MIN_RATING = 0;
export const REVIEW_MAX_RATING = 5;
export const REVIEW_MAX_COMMENT_LENGTH = 600;

export const reviewInputSchema = z.object({
  appointmentId: z.string().uuid("Identificador da consulta inválido."),
  rating: z
    .number({ message: "Informe uma nota de 0 a 5 estrelas." })
    .int("A nota deve ser um número inteiro de 0 a 5.")
    .min(REVIEW_MIN_RATING, "A nota mínima é 0 estrelas.")
    .max(REVIEW_MAX_RATING, "A nota máxima é 5 estrelas."),
  comment: z
    .string()
    .trim()
    .max(
      REVIEW_MAX_COMMENT_LENGTH,
      `O comentário deve ter no máximo ${REVIEW_MAX_COMMENT_LENGTH} caracteres.`,
    )
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  sessionOccurred: z.boolean().default(true),
});

export type ReviewInput = z.infer<typeof reviewInputSchema>;

export interface AppointmentReviewDTO {
  id: string;
  rating: number;
  comment: string | null;
  sessionOccurred: boolean;
  updatedAt: string;
}

export interface PublicReviewDTO {
  id: string;
  reviewerLabel: string;
  reviewerAvatarUrl?: string | null;
  rating: number;
  comment: string | null;
  sessionOccurred: boolean;
  createdAtIso: string;
}

export interface ProfessionalReviewsSummaryDTO {
  averageRating: number | null;
  reviewCount: number;
  reviews: PublicReviewDTO[];
}

/**
 * Checks whether an appointment is eligible to be reviewed by the patient.
 * A review is only permitted once the scheduled session window has ended
 * (`appointmentDate + durationMinutes <= now`), whether the session occurred or not.
 */
export function canReviewAppointment(
  appointmentDate: Date,
  durationMinutes: number,
  now: Date = new Date(),
): { allowed: boolean; availableAt: Date; reason?: string } {
  const safeDuration = Number.isFinite(durationMinutes) && durationMinutes > 0 ? durationMinutes : 60;
  const availableAt = new Date(appointmentDate.getTime() + safeDuration * 60_000);

  if (now.getTime() < availableAt.getTime()) {
    return {
      allowed: false,
      availableAt,
      reason: "Você poderá avaliar este psicólogo somente após o horário previsto da consulta.",
    };
  }

  return { allowed: true, availableAt };
}

/**
 * Computes average rating (rounded to 1 decimal place) and total count from a list of 0-5 ratings.
 */
export function computeReviewStats(ratings: readonly number[]): {
  averageRating: number | null;
  reviewCount: number;
} {
  const valid = ratings.filter(
    (r) => typeof r === "number" && Number.isFinite(r) && r >= REVIEW_MIN_RATING && r <= REVIEW_MAX_RATING,
  );
  if (valid.length === 0) {
    return { averageRating: null, reviewCount: 0 };
  }
  const sum = valid.reduce((acc, val) => acc + val, 0);
  const avg = Math.round((sum / valid.length) * 10) / 10;
  return { averageRating: avg, reviewCount: valid.length };
}

/**
 * Formats a patient's name for public review display while protecting privacy
 * (e.g. "Beatriz Nogueira" -> "Beatriz N.").
 */
export function formatReviewerPublicName(fullName: string | null | undefined): string {
  const clean = (fullName ?? "").trim().replace(/\s+/g, " ");
  if (!clean) return "Paciente verificado";
  const parts = clean.split(" ");
  if (parts.length === 1) return parts[0];
  const first = parts[0];
  const lastInitial = parts[parts.length - 1]?.[0]?.toUpperCase();
  return lastInitial ? `${first} ${lastInitial}.` : first;
}

/**
 * Formats a 0-5 rating number in Brazilian Portuguese locale (e.g. 4.8 -> "4,8").
 */
export function formatRatingPTBR(rating: number): string {
  return rating.toFixed(1).replace(".", ",");
}
