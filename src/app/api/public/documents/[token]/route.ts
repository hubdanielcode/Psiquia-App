import { NextResponse } from "next/server";
import { prisma } from "@/shared/database/prisma";
import {
  renderStoredClinicalDocumentPdf,
  resolvePatientCpfWithUserFallback,
  withProfessionalCpfFallback,
} from "@/modules/clinical/infrastructure/clinical-documents-pdf.server";
import { formatCrpRegistryLabel } from "@/modules/directory/domain/crp-validation";
import {
  checkDistributedRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
} from "@/shared/security/rate-limit";
import { logSafeError } from "@/shared/observability/log-safe-error";
import {
  CLINICAL_DOCUMENT_TYPE_META,
  type ClinicalDocumentType,
} from "@/modules/clinical/domain/clinical-documents";
import { hashDocumentShareToken, verifyPatientCpfLast4 } from "@/modules/clinical/infrastructure/document-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const ip = getClientIpFromHeaders(request.headers);
  const ipRate = await checkDistributedRateLimit(`public-document:ip:${ip}`, {
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!ipRate.allowed) {
    return NextResponse.json(
      { error: formatRateLimitMessage(ipRate.retryAfterSeconds) },
      { status: 429, headers: { "Retry-After": String(ipRate.retryAfterSeconds) } },
    );
  }

  const { token } = await context.params;
  if (!token || token.trim().length < 20 || token.trim().length > 128) {
    return NextResponse.json({ error: "Link de documento inválido." }, { status: 400 });
  }

  const tokenHash = hashDocumentShareToken(token);
  const tokenRate = await checkDistributedRateLimit(`public-document:token:${tokenHash}`, {
    limit: 15,
    windowMs: 15 * 60_000,
  });
  if (!tokenRate.allowed) {
    return NextResponse.json(
      { error: formatRateLimitMessage(tokenRate.retryAfterSeconds) },
      { status: 429, headers: { "Retry-After": String(tokenRate.retryAfterSeconds) } },
    );
  }

  let body: { cpfLast4?: string; mode?: "meta" | "pdf" } = {};
  try {
    body = (await request.json()) as { cpfLast4?: string; mode?: "meta" | "pdf" };
  } catch {
    body = {};
  }

  try {
    const doc = await prisma.clinicalDocument.findUnique({
      where: { shareTokenHash: tokenHash },
      include: {
        user: { select: { name: true, email: true, cpf: true } },
        patient: { select: { name: true, cpf: true, email: true } },
      },
    });

    if (!doc || doc.status === "REVOKED" || doc.revokedAt) {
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

    const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(doc.patient);
    if (!resolvedPatientCpf || resolvedPatientCpf.replace(/\D/g, "").length !== 11) {
      return NextResponse.json(
        {
          error:
            "Este documento exige CPF cadastrado no perfil do paciente para acesso via link público. Solicite ao psicólogo ou acesse pelo Portal do Paciente.",
        },
        { status: 403 },
      );
    }

    const cpfOk = verifyPatientCpfLast4(resolvedPatientCpf, body.cpfLast4);
    if (!cpfOk) {
      const failRate = await checkDistributedRateLimit(`public-document:cpf-fail:${tokenHash}`, {
        limit: 5,
        windowMs: 15 * 60_000,
      });
      if (!failRate.allowed) {
        return NextResponse.json(
          { error: formatRateLimitMessage(failRate.retryAfterSeconds) },
          { status: 429, headers: { "Retry-After": String(failRate.retryAfterSeconds) } },
        );
      }
      return NextResponse.json(
        { error: "Os 4 últimos dígitos do CPF não conferem. Verifique e tente novamente." },
        { status: 403 },
      );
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

    const registry = configRow?.crpCode
      ? formatCrpRegistryLabel(configRow.crpCode)
      : configRow?.professionalRegistry ?? null;
    const professionalName = configRow?.clinicName || doc.user.name || doc.user.email || "Psicólogo(a)";
    const docType = doc.documentType as ClinicalDocumentType;

    if (body.mode === "pdf") {
      const pdfBuffer = renderStoredClinicalDocumentPdf(
      {
        ...doc,
        patient: {
          name: doc.patient.name,
          cpf: resolvedPatientCpf,
        },
      },
      withProfessionalCpfFallback(configRow, doc.user.cpf),
      professionalName,
    );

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
