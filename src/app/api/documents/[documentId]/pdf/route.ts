import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { isProSubscription } from "@/modules/billing/domain/billing";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/modules/authentication/domain/professional-access";
import {
  renderStoredClinicalDocumentPdf,
  resolvePatientCpfWithUserFallback,
  withProfessionalCpfFallback,
} from "@/modules/clinical/infrastructure/clinical-documents-pdf.server";
import { checkRateLimit, formatRateLimitMessage } from "@/shared/security/rate-limit";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ documentId: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const rate = checkRateLimit(`clinical-documents-pdf:${userId}`, {
    limit: 40,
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
    const [userRow, subscription, doc, configRow] = await Promise.all([
      prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true, cpf: true } }),
      prisma.subscription.findUnique({ where: { userId } }),
      prisma.clinicalDocument.findFirst({
        where: { id: documentId, userId },
        include: { patient: { select: { name: true, cpf: true, email: true } } },
      }),
      prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
    ]);

    const isAdmin = isAdminAccount({
      role: userRow?.role,
      isAdmin: isAdminEmail(userRow?.email ?? session?.user?.email),
    });

    if (
      !canAccessProfessionalWorkspace({
        role: userRow?.role,
        isAdmin,
        crpCode: configRow?.crpCode,
        professionalRegistry: configRow?.professionalRegistry,
        crpVerificationStatus: configRow?.crpVerificationStatus,
      })
    ) {
      return NextResponse.json(
        { error: "Recurso exclusivo para psicólogos com CRP cadastrado." },
        { status: 403 },
      );
    }

    if (!isAdmin && !isProSubscription(subscription)) {
      return NextResponse.json({ error: "Documentos Psicológicos são exclusivos do Psiquia Pro." }, { status: 403 });
    }

    if (!doc) {
      return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
    }

    const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(doc.patient);
    const pdfBuffer = renderStoredClinicalDocumentPdf(
      {
        ...doc,
        patient: {
          name: doc.patient.name,
          cpf: resolvedPatientCpf,
        },
      },
      withProfessionalCpfFallback(configRow, userRow?.cpf),
      session?.user?.name || session?.user?.email || "Psicólogo(a)",
    );

    const safeSlug = doc.patient.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);

    const fileName = `documento-${safeSlug || "paciente"}-${doc.documentCode.toLowerCase()}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logSafeError("clinicalDocuments.generatePdf", error);
    return NextResponse.json({ error: "Não foi possível gerar o PDF agora." }, { status: 500 });
  }
}
