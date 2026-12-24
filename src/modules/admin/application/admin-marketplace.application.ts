import "server-only";
import { prisma } from "@/shared/database";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import type { ActionResult } from "@/shared/contracts/action-result";
import type {
  AdminToggleDirectoryInput,
  AdminUpdateLeadStatusInput,
} from "@/modules/admin/presentation/schemas/admin.schema";
import { isProSubscription } from "@/modules/billing/domain/billing";
import {
  hasValidProfessionalCrp,
  isAdminAccount,
} from "@/modules/authentication/domain/professional-access";
import { isStripeConnectReady } from "@/modules/billing/domain/stripe-connect-utils";
import { resolveNextDirectoryListedAt } from "@/modules/directory/domain/vitrine-commission";
import { approvePlanRefundRequest } from "@/modules/billing/application/plan-refunds.application";

export async function toggleDirectoryListing(
  data: AdminToggleDirectoryInput,
): Promise<{
  result: ActionResult;
  bookingSlug: string | null;
}> {
  const config = await prisma.clinicScheduleConfig.findUnique({
    where: { userId: data.userId },
    select: {
      id: true,
      bookingEnabled: true,
      bookingSlug: true,
      directoryListedAt: true,
      commissionOptIn: true,
      stripeConnectAccountId: true,
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      crpCode: true,
      professionalRegistry: true,
      crpVerificationStatus: true,
      user: {
        select: {
          role: true,
          email: true,
          subscription: {
            select: {
              plan: true,
              status: true,
              currentPeriodEnd: true,
            },
          },
        },
      },
    },
  });

  if (!config) {
    return {
      result: {
        success: false,
        message: "Este usuário ainda não possui configuração de consultório.",
      },
      bookingSlug: null,
    };
  }

  if (data.directoryListed) {
    const ownerIsAdmin = isAdminAccount({
      role: config.user.role,
      isAdmin: isAdminEmail(config.user.email),
    });

    if (!ownerIsAdmin && config.crpVerificationStatus !== "VERIFIED") {
      return {
        result: {
          success: false,
          message:
            "Aprove o CRP antes de publicar este profissional na Vitrine.",
        },
        bookingSlug: null,
      };
    }

    if (!ownerIsAdmin && !hasValidProfessionalCrp(config)) {
      return {
        result: {
          success: false,
          message:
            "Cadastre um código de CRP válido antes de publicar este profissional na Vitrine.",
        },
        bookingSlug: null,
      };
    }

    if (!ownerIsAdmin && !isProSubscription(config.user.subscription)) {
      return {
        result: {
          success: false,
          message:
            "Este profissional está no Plano Gratuito. Conceda um plano Psiquia Pro ou Ultra antes de publicar na Vitrine.",
        },
        bookingSlug: null,
      };
    }

    if (!config.commissionOptIn) {
      return {
        result: {
          success: false,
          message:
            "Este profissional precisa aceitar os termos de comissão da Vitrine antes de ser publicado.",
        },
        bookingSlug: null,
      };
    }

    if (!isStripeConnectReady(config)) {
      return {
        result: {
          success: false,
          message:
            "Este profissional precisa concluir o Stripe Connect (cobranças e repasses ativos) antes de aparecer na Vitrine.",
        },
        bookingSlug: null,
      };
    }

    if (!config.bookingEnabled || !config.bookingSlug) {
      return {
        result: {
          success: false,
          message:
            "Este profissional precisa ativar a agenda online (/agendar/...) antes de aparecer na Vitrine.",
        },
        bookingSlug: null,
      };
    }
  }

  const nextDirectoryListedAt = resolveNextDirectoryListedAt(
    config.directoryListedAt,
    data.directoryListed,
  );

  await prisma.clinicScheduleConfig.update({
    where: { id: config.id },
    data: {
      directoryListed: data.directoryListed,
      ...(data.directoryListed && !config.directoryListedAt
        ? { directoryListedAt: nextDirectoryListedAt }
        : {}),
    },
  });

  return {
    result: {
      success: true,
      message: data.directoryListed
        ? "Perfil reativado na Vitrine pública."
        : "Perfil pausado e removido da Vitrine pública.",
    },
    bookingSlug: config.bookingSlug ?? null,
  };
}

export async function updateLeadStatus(
  data: AdminUpdateLeadStatusInput,
): Promise<ActionResult> {
  await prisma.acquisitionLead.update({
    where: { id: data.leadId },
    data: { status: data.status },
  });

  return {
    success: true,
    message: "Status da comissão atualizado.",
  };
}

export async function approvePlanRefund(
  refundRecordId: string,
  adminUserId: string,
): Promise<ActionResult> {
  const res = await approvePlanRefundRequest(refundRecordId, adminUserId);
  if (!res.ok) {
    return { success: false, message: res.message };
  }
  return { success: true, message: res.message };
}

export async function rejectPlanRefund(
  refundRecordId: string,
  adminUserId: string,
  notes?: string,
): Promise<ActionResult> {
  const updated = await prisma.planRefundRecord.updateMany({
    where: { id: refundRecordId, status: "PENDING" },
    data: {
      status: "REJECTED",
      resolvedAt: new Date(),
      resolvedByUserId: adminUserId,
      ...(notes?.trim() ? { notes: notes.trim() } : {}),
    },
  });
  if (updated.count === 0) {
    return {
      success: false,
      message: "Pedido de reembolso não encontrado ou já resolvido.",
    };
  }
  return {
    success: true,
    message: "Pedido de reembolso marcado como recusado.",
  };
}
