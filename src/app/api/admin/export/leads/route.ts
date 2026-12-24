import { NextResponse } from "next/server";
import { prisma } from "@/shared/database/prisma";
import { getCurrentUserAccessContext } from "@/modules/authentication/application/professional-access.application";
import { buildAdminLeadsCsv } from "@/modules/admin/presentation/schemas/admin.schema";
import { formatDateISOKeyUTC3 } from "@/shared/datetime/date-utils";
import type { LeadStatus } from "@/modules/directory/domain/directory-utils";
import { logSafeError } from "@/shared/observability/log-safe-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Exports all Marketplace commission leads as a Brazilian Excel-compatible UTF-8 CSV.
 * Strictly fail-closed (`401` unauthenticated, `403` non-admin).
 */
export async function GET() {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!ctx.isAdmin) {
    return NextResponse.json({ error: "Acesso restrito a administradores." }, { status: 403 });
  }

  try {
    const leads = await prisma.acquisitionLead.findMany({
      orderBy: { created_at: "desc" },
      take: 2000,
      select: {
        id: true,
        created_at: true,
        source: true,
        sessionPriceCents: true,
        commissionPercent: true,
        commissionCents: true,
        status: true,
        user: {
          select: {
            name: true,
            email: true,
            scheduleConfig: {
              select: { crpCode: true },
            },
          },
        },
      },
    });

    const csv = buildAdminLeadsCsv(
      leads.map((lead) => ({
        id: lead.id,
        createdAt: lead.created_at,
        clinicianName: lead.user.name?.trim() || "Sem nome",
        clinicianEmail: lead.user.email,
        crpCode: lead.user.scheduleConfig?.crpCode ?? null,
        source: lead.source,
        sessionPriceCents: lead.sessionPriceCents,
        commissionPercent: lead.commissionPercent,
        commissionCents: lead.commissionCents,
        status: lead.status as LeadStatus,
      }))
    );

    const todayKey = formatDateISOKeyUTC3(new Date());

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="comissoes-psiquia-${todayKey}.csv"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logSafeError("admin/export/leads", error);
    return NextResponse.json(
      { error: "Não foi possível exportar as comissões agora." },
      { status: 500 }
    );
  }
}
