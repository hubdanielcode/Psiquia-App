"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import {
  canReviewAppointment,
  computeReviewStats,
  formatReviewerPublicName,
  reviewInputSchema,
  type AppointmentReviewDTO,
  type ProfessionalReviewsSummaryDTO,
  type ReviewInput,
} from "@/lib/reviews";
import type { ActionResult } from "@/actions/auth";

/**
 * Creates or updates a verified patient review (0-5 stars + optional comment) for a past appointment.
 * Enforces strict server-side checks:
 * 1. Authenticated user must be the patient linked to that appointment.
 * 2. Cannot review oneself.
 * 3. Only allowed after the scheduled appointment window has passed (whether it occurred or not).
 */
export async function upsertAppointmentReviewAction(
  input: ReviewInput,
): Promise<ActionResult<AppointmentReviewDTO>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente para avaliar." };
  }

  const rate = checkRateLimit(`review-submit:${userId}`, {
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: "Muitas avaliações enviadas em sequência. Aguarde alguns minutos e tente novamente.",
    };
  }

  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados da sua avaliação.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const [currentUser, appointment] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      }),
      prisma.appointment.findUnique({
        where: { id: parsed.data.appointmentId },
        select: {
          id: true,
          userId: true,
          bookedByUserId: true,
          date: true,
          durationMinutes: true,
          patient: {
            select: { email: true },
          },
          user: {
            select: {
              scheduleConfig: {
                select: { bookingSlug: true },
              },
            },
          },
        },
      }),
    ]);

    if (!currentUser || !appointment) {
      return {
        success: false,
        message: "Consulta não encontrada.",
      };
    }

    const emailMatches =
      Boolean(appointment.patient?.email) &&
      appointment.patient!.email!.trim().toLowerCase() === currentUser.email.trim().toLowerCase();
    const isPatientOfAppointment = appointment.bookedByUserId === userId || emailMatches;

    if (!isPatientOfAppointment) {
      return {
        success: false,
        message: "Você só pode avaliar psicólogos com os quais realizou agendamento.",
      };
    }

    if (appointment.userId === userId) {
      return {
        success: false,
        message: "Não é possível avaliar a própria conta profissional.",
      };
    }

    const eligibility = canReviewAppointment(appointment.date, appointment.durationMinutes);
    if (!eligibility.allowed) {
      return {
        success: false,
        message: eligibility.reason ?? "A avaliação só fica disponível após o horário da consulta.",
      };
    }

    const saved = await prisma.professionalReview.upsert({
      where: { appointmentId: appointment.id },
      create: {
        appointmentId: appointment.id,
        professionalUserId: appointment.userId,
        reviewerUserId: userId,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        sessionOccurred: parsed.data.sessionOccurred,
      },
      update: {
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        sessionOccurred: parsed.data.sessionOccurred,
      },
      select: {
        id: true,
        rating: true,
        comment: true,
        sessionOccurred: true,
        updated_at: true,
      },
    });

    revalidatePath("/consultas");
    revalidatePath("/psicologos");
    if (appointment.user.scheduleConfig?.bookingSlug) {
      revalidatePath(`/agendar/${appointment.user.scheduleConfig.bookingSlug}`);
    }

    return {
      success: true,
      message: "Avaliação salva com sucesso! Obrigado por compartilhar sua experiência.",
      data: {
        id: saved.id,
        rating: saved.rating,
        comment: saved.comment,
        sessionOccurred: saved.sessionOccurred,
        updatedAt: saved.updated_at.toISOString(),
      },
    };
  } catch (error) {
    logSafeError("upsertAppointmentReviewAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar sua avaliação agora."),
    };
  }
}

/**
 * Fetches verified public reviews and aggregated stats for a psychologist by their booking slug.
 */
export async function getPublicReviewsByBookingSlug(
  slug: string,
): Promise<ProfessionalReviewsSummaryDTO> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) {
    return { averageRating: null, reviewCount: 0, reviews: [] };
  }

  try {
    const config = await prisma.clinicScheduleConfig.findUnique({
      where: { bookingSlug: cleanSlug },
      select: { userId: true },
    });

    if (!config) {
      return { averageRating: null, reviewCount: 0, reviews: [] };
    }

    const [rows, aggregate] = await Promise.all([
      prisma.professionalReview.findMany({
        where: { professionalUserId: config.userId },
        select: {
          id: true,
          rating: true,
          comment: true,
          sessionOccurred: true,
          created_at: true,
          reviewer: {
            select: { name: true, image: true },
          },
        },
        orderBy: { created_at: "desc" },
        take: 30,
      }),
      prisma.professionalReview.aggregate({
        where: { professionalUserId: config.userId },
        _avg: { rating: true },
        _count: { rating: true },
      }),
    ]);

    const reviewCount = aggregate._count.rating;
    const averageRating =
      reviewCount > 0 && typeof aggregate._avg.rating === "number"
        ? Math.round(aggregate._avg.rating * 10) / 10
        : null;

    return {
      averageRating,
      reviewCount,
      reviews: rows.map((row) => ({
        id: row.id,
        reviewerLabel: formatReviewerPublicName(row.reviewer.name),
        reviewerAvatarUrl: row.reviewer.image ?? null,
        rating: row.rating,
        comment: row.comment,
        sessionOccurred: row.sessionOccurred,
        createdAtIso: row.created_at.toISOString(),
      })),
    };
  } catch (error) {
    logSafeError("getPublicReviewsByBookingSlug", error);
    return { averageRating: null, reviewCount: 0, reviews: [] };
  }
}
