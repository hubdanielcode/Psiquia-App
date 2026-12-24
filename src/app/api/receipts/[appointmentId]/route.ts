import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { isProSubscription } from "@/modules/billing/domain/billing";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/modules/authentication/domain/professional-access";
import { generateReceiptPdfBytes } from "@/modules/tax/application/tax-utils";
import { resolvePatientCpfWithUserFallback } from "@/modules/clinical/infrastructure/clinical-documents-pdf.server";
import { checkDistributedRateLimit, formatRateLimitMessage } from "@/shared/security/rate-limit";
import { formatReceiptNumber } from "@/shared/billing/receipt-utils";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Streams the PDF receipt for one paid appointment owned by the authenticated professional.
 * Authentication runs first, then ownership is enforced in the query (`id` and `userId`),
 * then the plan is checked. Requests are rate limited per user to prevent abuse.
 *
 * @param _request - Incoming HTTP request (unused).
 * @param context - Route context resolving the target `appointmentId`.
 * @returns Binary `application/pdf` response, or a JSON `{ error }` response with the matching HTTP status.
 */
export async function GET(_request: Request, context: { params: Promise<{ appointmentId: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const rate = await checkDistributedRateLimit(`receipts:${userId}`, {
    limit: 30,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: formatRateLimitMessage(rate.retryAfterSeconds) },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  const { appointmentId } = await context.params;
  if (!appointmentId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(appointmentId)) {
    return NextResponse.json({ error: "Agendamento inválido." }, { status: 400 });
  }

  try {
    const [subscription, appointment, userRecord] = await Promise.all([
      prisma.subscription.findUnique({ where: { userId } }),
      prisma.appointment.findFirst({
        where: { id: appointmentId, userId },
        include: { patient: { select: { cpf: true, email: true } } },
      }),
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          role: true,
          email: true,
          cpf: true,
          scheduleConfig: {
            select: {
              clinicName: true,
              professionalTitle: true,
              professionalRegistry: true,
              professionalCpf: true,
              crpCode: true,
              crpVerificationStatus: true,
            },
          },
        },
      }),
    ]);

    const configRow = userRecord?.scheduleConfig ?? null;
    const isAdmin = isAdminAccount({
      role: userRecord?.role,
      isAdmin: isAdminEmail(userRecord?.email ?? session?.user?.email),
    });

    if (
      !userRecord ||
      !canAccessProfessionalWorkspace({
        role: userRecord.role,
        isAdmin,
        crpCode: configRow?.crpCode,
        professionalRegistry: configRow?.professionalRegistry,
        crpVerificationStatus: configRow?.crpVerificationStatus,
      })
    ) {
      return NextResponse.json({ error: "Acesso restrito a profissionais com CRP ativo." }, { status: 403 });
    }

    if (!isAdmin && !isProSubscription(subscription)) {
      return NextResponse.json({ error: "Emissão de Recibos PDF é exclusiva do Psiquia Pro." }, { status: 403 });
    }

    if (!appointment) {
      return NextResponse.json({ error: "Agendamento não encontrado." }, { status: 404 });
    }

    if (!appointment.isPaid) {
      return NextResponse.json({ error: "Marque a sessão como paga antes de emitir o recibo." }, { status: 400 });
    }

    if (!appointment.priceCents || appointment.priceCents <= 0) {
      return NextResponse.json({ error: "Informe o valor da sessão (R$) antes de emitir o recibo PDF." }, { status: 400 });
    }

    const receiptNumber = formatReceiptNumber(appointment.id);
    const resolvedPatientCpf = appointment.patient
      ? await resolvePatientCpfWithUserFallback(appointment.patient)
      : null;
    const pdfBuffer = generateReceiptPdfBytes({
      receiptNumber,
      professionalName: configRow?.clinicName || session?.user?.name || session?.user?.email || "Profissional",
      professionalTitle: configRow?.professionalTitle ?? null,
      professionalRegistry: configRow?.crpCode || configRow?.professionalRegistry || null,
      professionalCpf: configRow?.professionalCpf ?? userRecord.cpf ?? null,
      patientName: appointment.name,
      patientCpf: resolvedPatientCpf,
      sessionDate: appointment.date,
      durationMinutes: appointment.durationMinutes,
      priceCents: appointment.priceCents,
      issuedAt: new Date(),
    });

    const safePatientSlug = appointment.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);

    const fileName = `recibo-psiquia-${safePatientSlug || "sessao"}-${receiptNumber}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logSafeError("receipts.generatePdf", error);
    return NextResponse.json({ error: "Não foi possível gerar o recibo agora." }, { status: 500 });
  }
}
