import "server-only";
import { prisma } from "@/shared/database";
import { logSafeError } from "@/shared/errors";
import {
  canReviewAppointment,
  formatReviewerPublicName,
  type AppointmentReviewDTO,
  type ProfessionalReviewsSummaryDTO,
  type ReviewInput,
} from "@/modules/reviews/domain/reviews";
import type { ActionResult } from "@/shared/contracts/action-result";

export interface UpsertReviewOutcome {
  result: ActionResult<AppointmentReviewDTO>;
  bookingSlug: string | null;
}

export async function upsertAppointmentReviewForUser(
  userId: string,
  data: ReviewInput,
): Promise<UpsertReviewOutcome> {
  const [currentUser, appointment] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    }),
    prisma.appointment.findUnique({
      where: { id: data.appointmentId },
      select: {
        id: true,
        userId: true,
        bookedByUserId: true,
        date: true,
        durationMinutes: true,
        patient: { select: { email: true } },
        user: {
          select: {
            scheduleConfig: { select: { bookingSlug: true } },
          },
        },
      },
    }),
  ]);

  if (!currentUser || !appointment) {
    return {
      result: { success: false, message: "Consulta não encontrada." },
      bookingSlug: null,
    };
  }

  const emailMatches =
    Boolean(appointment.patient?.email) &&
    appointment.patient!.email!.trim().toLowerCase() ===
      currentUser.email.trim().toLowerCase();
  const isPatientOfAppointment =
    appointment.bookedByUserId === userId || emailMatches;

  if (!isPatientOfAppointment) {
    return {
      result: {
        success: false,
        message: "Você só pode avaliar psicólogos com os quais realizou agendamento.",
      },
      bookingSlug: null,
    };
  }

  if (appointment.userId === userId) {
    return {
      result: {
        success: false,
        message: "Não é possível avaliar a própria conta profissional.",
      },
      bookingSlug: null,
    };
  }

  const eligibility = canReviewAppointment(
    appointment.date,
    appointment.durationMinutes,
  );
  if (!eligibility.allowed) {
    return {
      result: {
        success: false,
        message:
          eligibility.reason ??
          "A avaliação só fica disponível após o horário da consulta.",
      },
      bookingSlug: null,
    };
  }

  const saved = await prisma.professionalReview.upsert({
    where: { appointmentId: appointment.id },
    create: {
      appointmentId: appointment.id,
      professionalUserId: appointment.userId,
      reviewerUserId: userId,
      rating: data.rating,
      comment: data.comment,
      sessionOccurred: data.sessionOccurred,
    },
    update: {
      rating: data.rating,
      comment: data.comment,
      sessionOccurred: data.sessionOccurred,
    },
    select: {
      id: true,
      rating: true,
      comment: true,
      sessionOccurred: true,
      updated_at: true,
    },
  });

  return {
    result: {
      success: true,
      message:
        "Avaliação salva com sucesso! Obrigado por compartilhar sua experiência.",
      data: {
        id: saved.id,
        rating: saved.rating,
        comment: saved.comment,
        sessionOccurred: saved.sessionOccurred,
        updatedAt: saved.updated_at.toISOString(),
      },
    },
    bookingSlug: appointment.user.scheduleConfig?.bookingSlug ?? null,
  };
}

export async function getPublicReviewsBySlug(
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
    logSafeError("getPublicReviewsBySlug", error);
    return { averageRating: null, reviewCount: 0, reviews: [] };
  }
}
