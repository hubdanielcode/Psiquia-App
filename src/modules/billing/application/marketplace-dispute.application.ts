import type Stripe from "stripe";
import { parseAdminEmails } from "@/modules/admin/domain/admin-auth";
import { prisma } from "@/shared/database/prisma";
import { sendAdminAlertEmail } from "@/shared/notifications/email";
import { logSafeError } from "@/shared/observability/log-safe-error";

function extractPaymentIntentId(
  pi: string | Stripe.PaymentIntent | null | undefined,
): string | null {
  if (!pi) return null;
  return typeof pi === "string" ? pi : pi.id;
}

async function resolveTransferIdFromDispute(
  stripe: Stripe,
  dispute: Stripe.Dispute,
): Promise<string | null> {
  if (typeof dispute.charge === "object" && dispute.charge !== null) {
    const t = dispute.charge.transfer;
    if (typeof t === "string") return t;
    if (t && typeof t === "object" && "id" in t) return t.id;
  }

  const chargeId =
    typeof dispute.charge === "string" ? dispute.charge : dispute.charge?.id;
  if (!chargeId) return null;

  const charge = await stripe.charges.retrieve(chargeId);
  if (typeof charge.transfer === "string") return charge.transfer;
  if (charge.transfer && typeof charge.transfer === "object") return charge.transfer.id;
  return null;
}

function computePsychologistReversalCents(
  sessionPriceCents: number,
  commissionCents: number,
  disputeAmountCents: number,
): number {
  const psychologistShare = Math.max(0, sessionPriceCents - commissionCents);
  if (psychologistShare <= 0) return 0;
  if (disputeAmountCents > 0 && disputeAmountCents < sessionPriceCents) {
    return Math.min(
      psychologistShare,
      Math.round(psychologistShare * (disputeAmountCents / sessionPriceCents)),
    );
  }
  return psychologistShare;
}

/**
 * Handles Pix MED disputes (`charge.dispute.created` / `charge.dispute.closed`)
 * for marketplace bookings (`AcquisitionLead`).
 * - Open or won: never reverses funds from the psychologist.
 * - Lost: reverses only the psychologist's share (proportional if partial), idempotently.
 * - Failed reversal: records failure on `AcquisitionLead` and alerts platform admins.
 */
export async function handleMarketplaceBookingDisputeEvent(
  stripe: Stripe,
  dispute: Stripe.Dispute,
  eventType: "charge.dispute.created" | "charge.dispute.closed",
): Promise<{ handled: boolean }> {
  const paymentIntentId = extractPaymentIntentId(dispute.payment_intent);
  if (!paymentIntentId) {
    return { handled: false };
  }

  const lead = await prisma.acquisitionLead.findFirst({
    where: { stripePaymentIntentId: paymentIntentId },
  });
  if (!lead) {
    return { handled: false };
  }

  const disputeAmountCents =
    typeof dispute.amount === "number" && dispute.amount > 0 ? dispute.amount : lead.sessionPriceCents;

  if (eventType === "charge.dispute.created") {
    await prisma.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        disputeId: dispute.id,
        disputeStatus: "OPEN",
        disputeAmountCents,
        status: "DISPUTED",
      },
    });
    return { handled: true };
  }

  if (dispute.status === "won") {
    await prisma.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        disputeId: dispute.id,
        disputeStatus: "WON",
        status: "PAID",
      },
    });
    return { handled: true };
  }

  if (dispute.status !== "lost") {
    return { handled: true };
  }

  // Idempotency guard: never reverse twice for the same lead/dispute
  if (lead.stripeTransferReversalId || (lead.reversedAmountCents > 0 && lead.disputeStatus === "LOST")) {
    return { handled: true };
  }

  const targetReversalCents = computePsychologistReversalCents(
    lead.sessionPriceCents,
    lead.commissionCents,
    disputeAmountCents,
  );

  if (targetReversalCents <= 0) {
    await prisma.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        disputeId: dispute.id,
        disputeStatus: "LOST",
        disputeAmountCents,
        status: "MED_LOST",
      },
    });
    return { handled: true };
  }

  try {
    const transferId = await resolveTransferIdFromDispute(stripe, dispute);
    if (!transferId) {
      throw new Error("Transferência Connect não encontrada para esta cobrança.");
    }

    const reversal = await stripe.transfers.createReversal(
      transferId,
      {
        amount: targetReversalCents,
        metadata: {
          kind: "marketplace_med_lost",
          disputeId: dispute.id,
          leadId: lead.id,
          professionalUserId: lead.userId,
        },
      },
      { idempotencyKey: `psiquia-med-reversal-${dispute.id}` },
    );

    await prisma.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        disputeId: dispute.id,
        disputeStatus: "LOST",
        disputeAmountCents,
        reversedAmountCents: targetReversalCents,
        stripeTransferReversalId: reversal.id,
        reversalFailed: false,
        reversalError: null,
        reversalFailedAt: null,
        status: "MED_LOST",
      },
    });
  } catch (error) {
    const errorSummary = error instanceof Error ? error.message.slice(0, 300) : "Erro desconhecido na reversão.";
    logSafeError("marketplaceMedReversal", error);

    await prisma.acquisitionLead.update({
      where: { id: lead.id },
      data: {
        disputeId: dispute.id,
        disputeStatus: "LOST",
        disputeAmountCents,
        reversalFailed: true,
        reversalError: errorSummary,
        reversalFailedAt: new Date(),
        status: "MED_REVERSAL_FAILED",
      },
    });

    const admins = [...parseAdminEmails(process.env.ADMIN_EMAILS)];
    if (admins.length > 0) {
      await sendAdminAlertEmail({
        to: admins,
        subject: "[Psiquia Admin] Falha na reversão de MED perdido (Vitrine)",
        text: [
          "Uma contestação Pix (MED) de consulta da Vitrine foi perdida, mas a reversão da transferência na Stripe Connect falhou.",
          `Lead ID: ${lead.id}`,
          `Disputa Stripe: ${dispute.id}`,
          `Valor a reverter (parte do psicólogo): R$ ${(targetReversalCents / 100).toFixed(2)}`,
          `Erro: ${errorSummary}`,
        ].join("\n"),
      }).catch((mailErr) => {
        logSafeError("marketplaceMedReversal.adminEmail", mailErr);
      });
    }
  }

  return { handled: true };
}
