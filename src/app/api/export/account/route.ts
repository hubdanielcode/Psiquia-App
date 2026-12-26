import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { decryptClinicalText } from "@/modules/clinical/infrastructure/clinical-crypto";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatDateDDMMYY, formatDateISOKeyUTC3, formatHourUTC3 } from "@/shared/datetime/date-utils";
import { buildAccountExportCsv, buildAccountExportJson, type FullAccountExportPayload } from "@/modules/patients/application/account-export";
import { checkDistributedRateLimit, formatRateLimitMessage } from "@/shared/security/rate-limit";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Exports a full LGPD anti-lock-in backup of the authenticated user's patients,
 * appointments, decrypted clinical notes, and schedule settings as JSON or CSV.
 *
 * @param request - Incoming HTTP request with optional `?format=json|csv` query param.
 * @returns Downloadable backup file response, or a JSON `{ error }` response (`401`/`404`/`429`/`500`).
 */
export async function GET(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Sessão expirada. Faça login novamente." }, { status: 401 });
  }

  const rate = await checkDistributedRateLimit(`export:${userId}`, {
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: formatRateLimitMessage(rate.retryAfterSeconds) },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") === "csv" ? "csv" : "json";

  try {
    const [user, config, patients, appointments, clinicalNotes, clinicalDocuments, blockedSlots] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    }),
    prisma.clinicScheduleConfig.findUnique({
      where: { userId },
    }),
    prisma.patient.findMany({
      where: { userId },
      orderBy: { name: "asc" },
    }),
    prisma.appointment.findMany({
      where: { userId },
      orderBy: { date: "desc" },
    }),
    prisma.clinicalNote.findMany({
      where: { userId },
      include: {
        patient: { select: { name: true } },
      },
      orderBy: { sessionDate: "desc" },
    }),
    prisma.clinicalDocument.findMany({
      where: { userId },
      include: {
        patient: { select: { name: true } },
      },
      orderBy: { issuedAt: "desc" },
    }),
    prisma.blockedSlot.findMany({
      where: { userId },
      orderBy: { created_at: "asc" },
    }),
  ]);

  if (!user) {
    return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
  }

  const decryptedNotes = clinicalNotes.map((note) => {
    let content = "";
    try {
      content = decryptClinicalText(
        {
          encryptedContent: note.encryptedContent,
          iv: note.iv,
          authTag: note.authTag,
        },
        `${userId}:${note.patientId}`,
      );
    } catch {
      content = "[Não foi possível descriptografar esta evolução com a chave atual]";
    }

    return {
      id: note.id,
      patientId: note.patientId,
      patientName: note.patient.name,
      appointmentId: note.appointmentId,
      sessionDate: note.sessionDate.toISOString(),
      sessionDateUTC3: formatDateDDMMYY(note.sessionDate),
      title: note.title,
      content,
      createdAt: note.created_at.toISOString(),
    };
  });

  const decryptedDocuments = clinicalDocuments.map((doc) => {
    let decryptedPayload = "";
    try {
      decryptedPayload = decryptClinicalText(
        {
          encryptedContent: doc.encryptedPayload,
          iv: doc.iv,
          authTag: doc.authTag,
        },
        `${userId}:${doc.patientId}`,
      );
    } catch {
      decryptedPayload = "[Não foi possível descriptografar este documento com a chave atual]";
    }

    return {
      id: doc.id,
      patientId: doc.patientId,
      patientName: doc.patient.name,
      appointmentId: doc.appointmentId,
      documentType: doc.documentType,
      documentCode: doc.documentCode,
      status: doc.status,
      title: doc.title,
      sessionDate: doc.sessionDate.toISOString(),
      sessionDateUTC3: formatDateDDMMYY(doc.sessionDate),
      issuedAt: doc.issuedAt.toISOString(),
      revokedAt: doc.revokedAt ? doc.revokedAt.toISOString() : null,
      payload: decryptedPayload,
    };
  });

  const now = new Date();
  const payload: FullAccountExportPayload = {
    schemaVersion: "1.0",
    exportedAt: now.toISOString(),
    timezone: "America/Sao_Paulo (UTC-3)",
    account: {
      name: user.name,
      email: user.email,
      clinicName: config?.clinicName ?? null,
      professionalTitle: config?.professionalTitle ?? null,
      professionalRegistry: config?.professionalRegistry ?? null,
      professionalCpf: config?.professionalCpf ?? null,
      bookingSlug: config?.bookingSlug ?? null,
      pixKey: config?.pixKey ?? null,
      whatsappNeutralCopy: Boolean(config?.whatsappNeutralCopy),
    },
    totals: {
      patients: patients.length,
      appointments: appointments.length,
      clinicalNotes: decryptedNotes.length,
      clinicalDocuments: decryptedDocuments.length,
      blockedSlots: blockedSlots.length,
    },
    patients: patients.map((p) => ({
      id: p.id,
      name: p.name,
      phone: p.phone,
      email: p.email,
      cpf: p.cpf,
      defaultPriceCents: p.defaultPriceCents,
      packageCredits: p.packageCredits,
      packageTotal: p.packageTotal,
      notes: p.notes,
      createdAt: p.created_at.toISOString(),
    })),
    appointments: appointments.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      name: a.name,
      date: a.date.toISOString(),
      dateUTC3: formatDateDDMMYY(a.date),
      hourUTC3: formatHourUTC3(a.date),
      durationMinutes: a.durationMinutes,
      isPaid: a.isPaid,
      priceCents: a.priceCents,
      priceBRL: typeof a.priceCents === "number" ? formatBRL(a.priceCents) : null,
      confirmationStatus: a.confirmationStatus,
      phone: a.phone,
      meetLink: a.meetLink,
      notes: a.notes,
    })),
    clinicalNotes: decryptedNotes,
    clinicalDocuments: decryptedDocuments,
    blockedSlots: blockedSlots.map((b) => ({
      id: b.id,
      title: b.title,
      dayOfWeek: b.dayOfWeek,
      dateIso: b.dateIso,
      startMinutes: b.startMinutes,
      endMinutes: b.endMinutes,
    })),
  };

  const dateTag = formatDateISOKeyUTC3(now);

  if (format === "csv") {
    const csv = buildAccountExportCsv(payload);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="psiquia-backup-${dateTag}.csv"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const json = buildAccountExportJson(payload);
  return new NextResponse(json, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="psiquia-backup-${dateTag}.json"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
  } catch (error) {
    logSafeError("export/account", error);
    return NextResponse.json(
      { error: "Não foi possível exportar os dados da sua conta agora. Tente novamente em instantes." },
      { status: 500 },
    );
  }
}
