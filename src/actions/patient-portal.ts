"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
import { professionalRegistrationSchema } from "@/lib/validations";
import type { ClinicalDocumentType } from "@/lib/clinical-documents";
import type { AppointmentReviewDTO } from "@/lib/reviews";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import type { ActionResult } from "@/actions/auth";

export interface PatientPortalAppointmentDTO {
  id: string;
  date: string;
  durationMinutes: number;
  confirmationStatus: string;
  professionalName: string;
  professionalRegistry: string | null;
  bookingSlug: string | null;
  meetLink: string | null;
  whatsappCallLink: string | null;
  existingReview: AppointmentReviewDTO | null;
}

export interface PatientPortalDocumentDTO {
  id: string;
  documentCode: string;
  documentType: ClinicalDocumentType;
  title: string;
  sessionDate: string;
  issuedAt: string;
  professionalName: string;
  professionalRegistry: string | null;
}

/**
 * Fetches the authenticated user's own booked sessions as a patient.
 */
export async function getPatientPortalAppointmentsForCurrentUser(): Promise<PatientPortalAppointmentDTO[]> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return [];

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (!user) return [];

  const rows = await prisma.appointment.findMany({
    where: {
      OR: [
        { bookedByUserId: userId },
        {
          patient: {
            email: { equals: user.email, mode: "insensitive" },
          },
        },
      ],
    },
    include: {
      user: {
        select: {
          name: true,
          email: true,
          scheduleConfig: {
            select: {
              clinicName: true,
              crpCode: true,
              professionalRegistry: true,
              bookingSlug: true,
            },
          },
        },
      },
      review: {
        select: {
          id: true,
          rating: true,
          comment: true,
          sessionOccurred: true,
          updated_at: true,
        },
      },
    },
    orderBy: { date: "desc" },
    take: 50,
  });

  return rows.map((row) => {
    const cfg = row.user.scheduleConfig;
    const registry = cfg?.crpCode
      ? formatCrpRegistryLabel(cfg.crpCode)
      : cfg?.professionalRegistry ?? null;

    return {
      id: row.id,
      date: row.date.toISOString(),
      durationMinutes: row.durationMinutes,
      confirmationStatus: row.confirmationStatus,
      professionalName: cfg?.clinicName || row.user.name || row.user.email || "Psicólogo(a)",
      professionalRegistry: registry,
      bookingSlug: cfg?.bookingSlug ?? null,
      meetLink: row.meetLink ?? null,
      whatsappCallLink: row.whatsappCallLink ?? null,
      existingReview: row.review
        ? {
            id: row.review.id,
            rating: row.review.rating,
            comment: row.review.comment,
            sessionOccurred: row.review.sessionOccurred,
            updatedAt: row.review.updated_at.toISOString(),
          }
        : null,
    };
  });
}

/**
 * Fetches non-revoked psychological documents (Laudos, Atestados, Encaminhamentos, Declarações)
 * issued for the authenticated patient across Psiquia professionals.
 */
export async function getPatientPortalDocumentsForCurrentUser(): Promise<PatientPortalDocumentDTO[]> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return [];

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (!user) return [];

  const rows = await prisma.clinicalDocument.findMany({
    where: {
      status: "SENT",
      OR: [
        { patient: { email: { equals: user.email, mode: "insensitive" } } },
        { appointment: { bookedByUserId: userId } },
      ],
    },
    include: {
      user: {
        select: {
          name: true,
          email: true,
          scheduleConfig: {
            select: {
              clinicName: true,
              crpCode: true,
              professionalRegistry: true,
            },
          },
        },
      },
    },
    orderBy: [{ issuedAt: "desc" }, { created_at: "desc" }],
    take: 50,
  });

  return rows.map((row) => {
    const cfg = row.user.scheduleConfig;
    const registry = cfg?.crpCode
      ? formatCrpRegistryLabel(cfg.crpCode)
      : cfg?.professionalRegistry ?? null;

    return {
      id: row.id,
      documentCode: row.documentCode,
      documentType: row.documentType as ClinicalDocumentType,
      title: row.title,
      sessionDate: row.sessionDate.toISOString(),
      issuedAt: row.issuedAt.toISOString(),
      professionalName: cfg?.clinicName || row.user.name || row.user.email || "Psicólogo(a)",
      professionalRegistry: registry,
    };
  });
}

/**
 * Upgrades an authenticated account to `PROFESSIONAL` after validating a Brazilian CRP code and CPF.
 */
export async function activateProfessionalAccountAction(input: {
  crpCode: string;
  cpf: string;
}): Promise<ActionResult<{ crpCode: string }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = professionalRegistrationSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      message: fieldErrors.crpCode?.[0] ?? fieldErrors.cpf?.[0] ?? "Informe um CRP e CPF válidos.",
      fieldErrors,
    };
  }

  const normalizedCrp = parsed.data.crpCode;
  const cleanedCpf = parsed.data.cpf;

  try {
    const registryLabel = formatCrpRegistryLabel(normalizedCrp);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { role: "PROFESSIONAL" },
      }),
      prisma.clinicScheduleConfig.upsert({
        where: { userId },
        create: {
          userId,
          crpCode: normalizedCrp,
          professionalRegistry: registryLabel,
          professionalCpf: cleanedCpf,
        },
        update: {
          crpCode: normalizedCrp,
          professionalRegistry: registryLabel,
          professionalCpf: cleanedCpf,
        },
      }),
    ]);

    revalidatePath("/");
    revalidatePath("/painel");
    revalidatePath("/consultas");
    revalidatePath("/perfil");

    return {
      success: true,
      message: "Conta profissional ativada! Redirecionando para sua agenda...",
      data: { crpCode: normalizedCrp },
    };
  } catch (error) {
    logSafeError("activateProfessionalAccountAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível ativar sua conta profissional agora."),
    };
  }
}
