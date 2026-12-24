import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import {
  renderStoredClinicalDocumentPdf,
  resolvePatientCpfWithUserFallback,
  withProfessionalCpfFallback,
} from "@/modules/clinical/infrastructure/clinical-documents-pdf.server";
import { checkDistributedRateLimit, formatRateLimitMessage } from "@/shared/security/rate-limit";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Streams a psychological document PDF directly to the authenticated patient it belongs to.
 * Ownership is enforced via verified patient email match or bookedByUserId, and revoked documents are blocked.
 */
export async function GET(_request: Request, context: { params: Promise<{ documentId: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const rate = await checkDistributedRateLimit(`patient-doc-pdf:${userId}`, {
    limit: 30,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: formatRateLimitMessage(rate.retryAfterSeconds) },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const { documentId } = await context.params;
  if (!documentId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)) {
    return NextResponse.json({ error: "Documento inválido." }, { status: 400 });
  }

  try {
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerified: true },
    });
    if (!currentUser) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const ownershipFilters: Array<Record<string, unknown>> = [
      { appointment: { bookedByUserId: userId } },
    ];
    if (currentUser.emailVerified) {
      ownershipFilters.push({
        patient: { email: { equals: currentUser.email, mode: "insensitive" } },
      });
    }

    const doc = await prisma.clinicalDocument.findFirst({
      where: {
        id: documentId,
        status: "SENT",
        revokedAt: null,
        OR: ownershipFilters,
      },
      include: {
        user: { select: { name: true, email: true, cpf: true } },
        patient: { select: { name: true, cpf: true, email: true } },
      },
    });

    if (!doc) {
      return NextResponse.json({ error: "Documento não encontrado ou indisponível." }, { status: 404 });
    }

    const configRow = await prisma.clinicScheduleConfig.findUnique({
      where: { userId: doc.userId },
      select: {
        clinicName: true,
        professionalTitle: true,
        professionalRegistry: true,
        professionalCpf: true,
        crpCode: true,
        city: true,
        state: true,
      },
    });

    const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(doc.patient);
    const pdfBuffer = renderStoredClinicalDocumentPdf(
      {
        ...doc,
        patient: {
          name: doc.patient.name,
          cpf: resolvedPatientCpf,
        },
      },
      withProfessionalCpfFallback(configRow, doc.user.cpf),
      doc.user.name || doc.user.email || "Psicólogo(a)",
    );

    await prisma.clinicalDocumentDeliveryLog
      .create({
        data: {
          userId: doc.userId,
          documentId: doc.id,
          channel: "PORTAL_VIEW",
          recipient: currentUser.email,
          status: "OPENED",
        },
      })
      .catch(() => null);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="documento-${doc.documentCode.toLowerCase()}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logSafeError("patientDocuments.generatePdf", error);
    return NextResponse.json({ error: "Não foi possível gerar o PDF agora." }, { status: 500 });
  }
}
