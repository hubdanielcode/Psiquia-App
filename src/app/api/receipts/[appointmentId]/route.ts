import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isProSubscription } from "@/lib/billing";
import { generateReceiptPdfBytes } from "@/lib/fiscal-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ appointmentId: string }> }
) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { appointmentId } = await context.params;
  if (
    !appointmentId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      appointmentId
    )
  ) {
    return NextResponse.json({ error: "Agendamento inválido." }, { status: 400 });
  }

  const [subscription, appointment, configRow] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.appointment.findFirst({
      where: { id: appointmentId, userId },
      include: { patient: { select: { cpf: true } } },
    }),
    prisma.clinicScheduleConfig.findUnique({ where: { userId } }),
  ]);

  if (!isProSubscription(subscription)) {
    return NextResponse.json(
      { error: "Emissão de Recibos PDF é exclusiva do Marcaí Pro." },
      { status: 403 }
    );
  }

  if (!appointment) {
    return NextResponse.json(
      { error: "Agendamento não encontrado." },
      { status: 404 }
    );
  }

  if (!appointment.isPaid) {
    return NextResponse.json(
      { error: "Marque a sessão como paga antes de emitir o recibo." },
      { status: 400 }
    );
  }

  if (!appointment.priceCents || appointment.priceCents <= 0) {
    return NextResponse.json(
      { error: "Informe o valor da sessão (R$) antes de emitir o recibo PDF." },
      { status: 400 }
    );
  }

  const receiptNumber = appointment.id.slice(0, 8).toUpperCase();
  const pdfBuffer = generateReceiptPdfBytes({
    receiptNumber,
    professionalName:
      configRow?.clinicName || session?.user?.name || session?.user?.email || "Profissional",
    professionalTitle: configRow?.professionalTitle ?? null,
    professionalRegistry: configRow?.professionalRegistry ?? null,
    professionalCpf: configRow?.professionalCpf ?? null,
    patientName: appointment.name,
    patientCpf: appointment.patient?.cpf ?? null,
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

  const fileName = `recibo-marcai-${safePatientSlug || "sessao"}-${receiptNumber}.pdf`;

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
