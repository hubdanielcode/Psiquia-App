import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/shared/database/prisma";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import {
  ALLOWED_CRP_DOCUMENT_MIME_TYPES,
  sanitizeCrpDocumentFileName,
} from "@/modules/directory/domain/crp-validation";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

/**
 * Streams a psychologist's uploaded CRP document (image or PDF) to an authenticated admin reviewer.
 * Fails closed (`401` unauthenticated, `403` non-admin, `404` missing) and sets `nosniff` + `no-store`.
 *
 * @param _request - Incoming HTTP request (unused).
 * @param context - Route context resolving the target `ClinicScheduleConfig` UUID (`configId`).
 * @returns Binary document response for inline review, or a JSON `{ error }` response.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ configId: string }> }
) {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!ctx.isAdmin) {
    return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
  }

  const { configId } = await context.params;
  if (!uuidSchema.safeParse(configId).success) {
    return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
  }

  const url = new URL(request.url);
  const isIdentityDoc = url.searchParams.get("doc") === "identity";

  try {
    const config = await prisma.clinicScheduleConfig.findUnique({
      where: { id: configId },
      select: {
        crpDocumentData: true,
        crpDocumentMimeType: true,
        crpDocumentName: true,
        identityDocumentData: true,
        identityDocumentMimeType: true,
        identityDocumentName: true,
      },
    });

    const docData = isIdentityDoc ? config?.identityDocumentData : config?.crpDocumentData;
    const docMimeType = isIdentityDoc ? config?.identityDocumentMimeType : config?.crpDocumentMimeType;
    const docName = isIdentityDoc ? config?.identityDocumentName : config?.crpDocumentName;

    if (
      !docData ||
      !docMimeType ||
      !(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(docMimeType)
    ) {
      return NextResponse.json(
        { error: isIdentityDoc ? "Carteira de identidade não encontrada." : "Documento de CRP não encontrado." },
        { status: 404 },
      );
    }

    const commaIndex = docData.indexOf(",");
    if (commaIndex < 0) {
      return NextResponse.json({ error: "Documento armazenado em formato inválido." }, { status: 500 });
    }

    const bytes = Buffer.from(docData.slice(commaIndex + 1), "base64");
    const fallbackName = isIdentityDoc ? "carteira-identidade" : "documento-crp";
    const safeFileName = (sanitizeCrpDocumentFileName(docName) ?? fallbackName).replace(/"/g, "");

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": docMimeType,
        "Content-Disposition": `inline; filename="${safeFileName}"`,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logSafeError("admin/crp/document", error);
    return NextResponse.json(
      { error: "Não foi possível carregar o documento de CRP agora." },
      { status: 500 }
    );
  }
}
