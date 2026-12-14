import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import {
  ALLOWED_CRP_DOCUMENT_MIME_TYPES,
  sanitizeCrpDocumentFileName,
} from "@/lib/crp-validation";
import { logSafeError } from "@/lib/log-safe-error";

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
  _request: Request,
  context: { params: Promise<{ configId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!isAdminEmail(session.user.email)) {
    return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
  }

  const { configId } = await context.params;
  if (!uuidSchema.safeParse(configId).success) {
    return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
  }

  try {
    const config = await prisma.clinicScheduleConfig.findUnique({
      where: { id: configId },
      select: {
        crpDocumentData: true,
        crpDocumentMimeType: true,
        crpDocumentName: true,
      },
    });

    if (
      !config?.crpDocumentData ||
      !config.crpDocumentMimeType ||
      !(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(config.crpDocumentMimeType)
    ) {
      return NextResponse.json({ error: "Documento de CRP não encontrado." }, { status: 404 });
    }

    const commaIndex = config.crpDocumentData.indexOf(",");
    if (commaIndex < 0) {
      return NextResponse.json({ error: "Documento armazenado em formato inválido." }, { status: 500 });
    }

    const bytes = Buffer.from(config.crpDocumentData.slice(commaIndex + 1), "base64");
    const safeFileName = (sanitizeCrpDocumentFileName(config.crpDocumentName) ?? "documento-crp").replace(/"/g, "");

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": config.crpDocumentMimeType,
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
