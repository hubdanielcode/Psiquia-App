import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { renderStoredClinicalDocumentPdf } from "@/lib/clinical-documents-pdf.server";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
import { checkRateLimit, formatRateLimitMessage } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/log-safe-error";
import {
  CLINICAL_DOCUMENT_TYPE_META,
  type ClinicalDocumentType,
} from "@/lib/clinical-documents";
import { hashDocumentShareToken, verifyPatientCpfLast4 } from "@/lib/clinical-documents-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const ip = getClientIp(request);
  const rate = checkRateLimit(`public-document:${ip}`, {
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: formatRateLimitMessage(rate.retryAfterSeconds) },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  const { token } = await context.params;
  if (!token || token.trim().length < 20 || token.trim().length > 128) {
    return NextResponse.json({ error: "Link de documento inválido." }, { status: 400 });
  }

  let body: { cpfLast4?: string; mode?: "meta" | "pdf" } = {};
  try {
    body = (await request.json()) as { cpfLast4?: string; mode?: "meta" | "pdf" };
  } catch {
    body = {};
  }

  try {
    const tokenHash = hashDocumentShareToken(token);
    const doc = await prisma.clinicalDocument.findUnique({
      where: { shareTokenHash: tokenHash },
      include: {
        user: { select: { name: true, email: true } },
        patient: { select: { name: true, cpf: true } },
      },
    });

    if (!doc || doc.status === "REVOKED") {
      return NextResponse.json(
        { error: "Este documento não está mais disponível ou foi revogado pelo profissional." },
        { status: 404 },
      );
    }

    if (doc.shareExpiresAt && doc.shareExpiresAt.getTime() < Date.now()) {
      return NextResponse.json(
        { error: "Este link expirou. Solicite um novo envio ao seu psicólogo." },
        { status: 410 },
      );
    }

    const cpfOk = verifyPatientCpfLast4(doc.patient.cpf, body.cpfLast4);
    if (!cpfOk) {
      return NextResponse.json(
        { error: "Os 4 últimos dígitos do CPF não conferem. Verifique e tente novamente." },
        { status: 403 },
      );
    }

    const configRow = await prisma.clinicScheduleConfig.findUnique({
      where: { userId: doc.userId },
    });

    const registry = configRow?.crpCode
      ? formatCrpRegistryLabel(configRow.crpCode)
      : configRow?.professionalRegistry ?? null;
    const professionalName = configRow?.clinicName || doc.user.name || doc.user.email || "Psicólogo(a)";
    const docType = doc.documentType as ClinicalDocumentType;

    if (body.mode === "pdf") {
      const pdfBuffer = renderStoredClinicalDocumentPdf(doc, configRow, professionalName);

      await prisma.clinicalDocumentDeliveryLog
        .create({
          data: {
            userId: doc.userId,
            documentId: doc.id,
            channel: "PORTAL_VIEW",
            recipient: "portal-publico",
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
    }

    return NextResponse.json(
      {
        documentCode: doc.documentCode,
        documentType: docType,
        documentTypeLabel: CLINICAL_DOCUMENT_TYPE_META[docType].label,
        cfpReference: CLINICAL_DOCUMENT_TYPE_META[docType].cfpReference,
        title: doc.title,
        patientName: doc.patient.name,
        professionalName,
        professionalTitle: configRow?.professionalTitle ?? "Psicólogo(a)",
        professionalRegistry: registry,
        sessionDate: doc.sessionDate.toISOString(),
        issuedAt: doc.issuedAt.toISOString(),
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    logSafeError("publicClinicalDocuments.post", error);
    return NextResponse.json({ error: "Não foi possível carregar o documento agora." }, { status: 500 });
  }
}
