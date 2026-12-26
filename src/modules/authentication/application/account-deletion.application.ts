import bcrypt from "bcryptjs";
import type Stripe from "stripe";
import { parseAdminEmails } from "@/modules/admin/domain/admin-auth";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import {
  canAccessProfessionalWorkspace,
  isAdminAccount,
  normalizeAccountRole,
} from "@/modules/authentication/domain/professional-access";
import { isRealStripeCustomerId } from "@/modules/billing/application/billing-summary.application";
import { getStripe, isStripeConfigured } from "@/modules/billing/infrastructure/stripe";
import { prisma } from "@/shared/database/prisma";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { sendAdminAlertEmail } from "@/shared/notifications/email";
import { logSafeError } from "@/shared/observability/log-safe-error";

import {
  ACCOUNT_DELETION_PHRASE,
  MARKETPLACE_PIX_MED_WAIT_DAYS,
  type AccountDeletionBlocker,
  type AccountDeletionBlockerCode,
  type AccountDeletionEligibility,
  type ExecuteAccountDeletionInput,
  type ExecuteAccountDeletionResult,
} from "@/modules/authentication/domain/account-deletion";

export {
  ACCOUNT_DELETION_PHRASE,
  MARKETPLACE_PIX_MED_WAIT_DAYS,
  type AccountDeletionBlocker,
  type AccountDeletionBlockerCode,
  type AccountDeletionEligibility,
  type ExecuteAccountDeletionInput,
  type ExecuteAccountDeletionResult,
};
const DAY_MS = 24 * 60 * 60 * 1000;
const REFUND_WINDOW_MS = 7 * DAY_MS;

function resolveStripeClient(override?: Stripe): Stripe | null {
  if (override) return override;
  if (!isStripeConfigured() && !process.env.STRIPE_SECRET_KEY?.trim()) {
    return null;
  }
  return getStripe();
}

export async function getAccountDeletionEligibility(
  userId: string,
  now: Date = new Date(),
  options?: { stripeClient?: Stripe },
): Promise<AccountDeletionEligibility> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      role: true,
      passwordHash: true,
      subscription: true,
      scheduleConfig: {
        select: {
          directoryListed: true,
          bookingEnabled: true,
          commissionOptIn: true,
          stripeConnectAccountId: true,
          crpCode: true,
          professionalRegistry: true,
          crpVerificationStatus: true,
        },
      },
    },
  });

  if (!user) {
    return {
      eligible: false,
      isProfessional: false,
      requiresPassword: false,
      refundWindowNotice: false,
      canCancelSubscriptionNow: false,
      canLeaveVitrineNow: false,
      blockers: [
        {
          code: "STRIPE_VERIFICATION_FAILED",
          title: "Conta não encontrada",
          description: "Não foi possível localizar sua conta.",
          howToResolve: "Faça login novamente e tente de novo.",
        },
      ],
    };
  }

  const isAdmin = isAdminAccount({ role: user.role, isAdmin: isAdminEmail(user.email) });
  const isProfessional =
    isAdmin ||
    normalizeAccountRole(user.role) === "PROFESSIONAL" ||
    canAccessProfessionalWorkspace({
      role: user.role,
      isAdmin,
      crpCode: user.scheduleConfig?.crpCode,
      professionalRegistry: user.scheduleConfig?.professionalRegistry,
      crpVerificationStatus: user.scheduleConfig?.crpVerificationStatus,
    });

  const [pendingRefunds, pixPayments, futurePaidAppointments, acquisitionLeads] = await Promise.all([
    prisma.planRefundRecord.findMany({
      where: { userId, status: "PENDING" },
      select: { id: true },
    }),
    prisma.pixPlanPayment.findMany({
      where: { userId },
      orderBy: { created_at: "desc" },
      take: 10,
      select: { id: true, status: true, grantedFrom: true },
    }),
    prisma.appointment.findMany({
      where: {
        OR: [{ userId }, { bookedByUserId: userId }],
        date: { gt: now },
        confirmationStatus: { not: "CANCELLED" },
        isPaid: true,
        AND: [
          {
            OR: [
              { acquisitionSource: "MARKETPLACE" },
              { stripePaymentIntentId: { not: null } },
            ],
          },
        ],
      },
      orderBy: { date: "asc" },
      take: 5,
      select: { id: true, date: true },
    }),
    prisma.acquisitionLead.findMany({
      where: { userId, status: { not: "CANCELLED" } },
      orderBy: { created_at: "desc" },
      take: 25,
      select: {
        id: true,
        status: true,
        reversalFailed: true,
        stripePaymentIntentId: true,
        created_at: true,
      },
    }),
  ]);

  const blockers: AccountDeletionBlocker[] = [];

  if (pendingRefunds.length > 0) {
    blockers.push({
      code: "PENDING_REFUND",
      title: "Pedido de reembolso em aberto",
      description: "Existe uma solicitação de reembolso pendente de análise para a sua conta.",
      howToResolve: "Aguarde a conclusão do reembolso ou fale com o suporte em /planos.",
    });
  }

  if (pixPayments.some((p) => p.status === "DISPUTED")) {
    blockers.push({
      code: "DISPUTED_PIX_PLAN",
      title: "Contestação Pix em aberto",
      description: "Há uma contestação (MED) em andamento vinculada a um pagamento Pix do seu plano.",
      howToResolve: "Aguarde a finalização da análise ou entre em contato com o suporte.",
    });
  }

  if (futurePaidAppointments.length > 0) {
    const nextDate = formatDateDDMMYY(futurePaidAppointments[0].date);
    blockers.push({
      code: "FUTURE_PAID_APPOINTMENT",
      title: "Consulta paga ainda não realizada",
      description: `Há ${futurePaidAppointments.length} consulta(s) paga(s) agendada(s) (próxima em ${nextDate}).`,
      howToResolve: "Realize a consulta ou cancele/estorne o agendamento antes de excluir a conta.",
    });
  }

  if (
    acquisitionLeads.some(
      (l) => l.reversalFailed || l.status === "DISPUTED" || l.status === "MED_REVERSAL_FAILED",
    )
  ) {
    blockers.push({
      code: "VITRINE_DISPUTE_OR_REVERSAL",
      title: "Disputa ou reversão pendente na Vitrine",
      description: "Existe uma contestação Pix (MED) aberta ou uma reversão pendente em consulta da Vitrine.",
      howToResolve: "Entre em contato com o suporte para regularizar a pendência antes da exclusão.",
    });
  }

  const sub = user.subscription;
  if (sub && ["PAST_DUE", "UNPAID", "INCOMPLETE"].includes(sub.status)) {
    blockers.push({
      code: "SUBSCRIPTION_PAST_DUE",
      title: "Cobrança ou fatura pendente",
      description: "Sua assinatura possui uma fatura em aberto ou tentativa de pagamento pendente.",
      howToResolve: "Regularize ou cancele a cobrança pendente na página /planos.",
    });
  }

  // 80-day MED lock after last Vitrine Pix payment for psychologists
  const latestVitrinePix = acquisitionLeads.find((l) => Boolean(l.stripePaymentIntentId));
  if (isProfessional && latestVitrinePix) {
    const releaseDate = new Date(
      latestVitrinePix.created_at.getTime() + MARKETPLACE_PIX_MED_WAIT_DAYS * DAY_MS,
    );
    if (releaseDate.getTime() > now.getTime()) {
      const releaseDateFormatted = formatDateDDMMYY(releaseDate);
      blockers.push({
        code: "MED_80_DAYS_HOLD",
        title: `Prazo de segurança do Pix (libera em ${releaseDateFormatted})`,
        description:
          "Você recebeu um pagamento via Pix na Vitrine recentemente. Por conta do prazo de 80 dias do Mecanismo Especial de Devolução (MED) do Banco Central, a exclusão fica bloqueada até essa data.",
        howToResolve:
          "Enquanto aguarda, você já pode cancelar sua assinatura e sair da Vitrine abaixo. A exclusão será liberada automaticamente a partir de " +
          releaseDateFormatted +
          ".",
        releaseDateIso: releaseDate.toISOString(),
        releaseDateFormatted,
      });
    }
  }

  // Live Stripe verification (fail-closed if Stripe cannot be reached when IDs exist)
  const hasRealCustomer = isRealStripeCustomerId(sub?.stripeCustomerId);
  const connectAccountId = user.scheduleConfig?.stripeConnectAccountId?.trim() || null;

  if (hasRealCustomer || connectAccountId) {
    try {
      const stripe = resolveStripeClient(options?.stripeClient);
      if (!stripe) {
        throw new Error("Stripe não configurada para validar pendências.");
      }

      if (hasRealCustomer && sub?.stripeCustomerId) {
        const [openInvoices, customerCharges] = await Promise.all([
          stripe.invoices.list({
            customer: sub.stripeCustomerId,
            status: "open",
            limit: 5,
          }),
          stripe.charges.list({
            customer: sub.stripeCustomerId,
            limit: 20,
          }),
        ]);

        if (openInvoices.data.length > 0) {
          blockers.push({
            code: "STRIPE_OPEN_INVOICE",
            title: "Fatura em aberto na Stripe",
            description: "Existe uma fatura em aberto vinculada ao seu cadastro na Stripe.",
            howToResolve: "Quite ou cancele a fatura no portal de cobrança em /planos.",
          });
        }

        const disputedCharges = customerCharges.data.filter((c) => c.disputed);
        if (disputedCharges.length > 0) {
          const disputeLists = await Promise.all(
            disputedCharges.slice(0, 5).map((c) =>
              stripe.disputes.list({ charge: c.id, limit: 5 }),
            ),
          );
          const hasOpenDispute = disputeLists.some((list) =>
            list.data.some((d) =>
              [
                "warning_needs_response",
                "warning_under_review",
                "needs_response",
                "under_review",
              ].includes(d.status),
            ),
          );
          if (hasOpenDispute) {
            blockers.push({
              code: "STRIPE_OPEN_DISPUTE",
              title: "Disputa aberta na Stripe",
              description: "Existe uma contestação (chargeback ou MED) em análise na Stripe para esta conta.",
              howToResolve: "Aguarde a conclusão da disputa ou fale com o suporte.",
            });
          }
        }
      }

      if (connectAccountId) {
        const [balance, pendingPayouts, inTransitPayouts] = await Promise.all([
          stripe.balance.retrieve({}, { stripeAccount: connectAccountId }),
          stripe.payouts.list({ status: "pending", limit: 5 }, { stripeAccount: connectAccountId }),
          stripe.payouts.list({ status: "in_transit", limit: 5 }, { stripeAccount: connectAccountId }),
        ]);

        const hasPositiveBalance =
          balance.available.some((b) => b.amount > 0) ||
          balance.pending.some((b) => b.amount > 0);
        if (hasPositiveBalance) {
          blockers.push({
            code: "STRIPE_CONNECT_BALANCE",
            title: "Saldo a receber na Stripe Connect",
            description: "Ainda existe saldo disponível ou pendente na sua conta de repasses da Vitrine.",
            howToResolve: "Aguarde a conclusão dos repasses bancários antes de excluir sua conta.",
          });
        }

        if (pendingPayouts.data.length > 0 || inTransitPayouts.data.length > 0) {
          blockers.push({
            code: "STRIPE_CONNECT_PAYOUT_PENDING",
            title: "Repasse em andamento na Stripe Connect",
            description: "Há uma transferência bancária pendente ou em trânsito para a sua conta.",
            howToResolve: "Aguarde o depósito ser concluído antes de excluir sua conta.",
          });
        }
      }
    } catch (error) {
      logSafeError("accountDeletion.stripeCheck", error);
      blockers.push({
        code: "STRIPE_VERIFICATION_FAILED",
        title: "Não foi possível verificar pendências na Stripe",
        description:
          "Por segurança, não excluímos a conta quando não conseguimos confirmar faturas, disputas ou saldos na Stripe.",
        howToResolve: "Aguarde alguns instantes e tente novamente.",
      });
    }
  }

  const cutoff7Days = now.getTime() - REFUND_WINDOW_MS;
  const recentPaidPix = pixPayments.some(
    (p) => p.status === "PAID" && p.grantedFrom.getTime() >= cutoff7Days,
  );
  const recentActiveCard = Boolean(
    sub &&
      sub.billingSource !== "PIX_PREPAID" &&
      sub.status === "ACTIVE" &&
      sub.created_at.getTime() >= cutoff7Days,
  );

  return {
    eligible: blockers.length === 0,
    isProfessional,
    requiresPassword: Boolean(user.passwordHash),
    refundWindowNotice: pendingRefunds.length === 0 && (recentPaidPix || recentActiveCard),
    canCancelSubscriptionNow: Boolean(
      sub?.stripeSubscriptionId &&
        ["ACTIVE", "TRIALING", "PAST_DUE", "UNPAID", "INCOMPLETE"].includes(sub.status) &&
        !sub.cancelAtPeriodEnd,
    ),
    canLeaveVitrineNow: Boolean(
      user.scheduleConfig?.directoryListed ||
        user.scheduleConfig?.bookingEnabled ||
        user.scheduleConfig?.commissionOptIn,
    ),
    blockers,
  };
}

export async function leaveVitrineForAccountDeletion(userId: string): Promise<{ ok: boolean; message: string }> {
  await prisma.clinicScheduleConfig.updateMany({
    where: { userId },
    data: {
      directoryListed: false,
      bookingEnabled: false,
      commissionOptIn: false,
    },
  });
  return {
    ok: true,
    message: "Seu perfil foi retirado da Vitrine e sua agenda online foi desativada.",
  };
}

export async function cancelSubscriptionBeforeDeletion(
  userId: string,
  options?: { stripeClient?: Stripe },
): Promise<{ ok: boolean; message: string }> {
  const sub = await prisma.subscription.findUnique({
    where: { userId },
    select: { stripeSubscriptionId: true, status: true },
  });

  if (!sub?.stripeSubscriptionId || sub.status === "CANCELED") {
    return { ok: true, message: "Nenhuma assinatura ativa no cartão para cancelar." };
  }

  const stripe = resolveStripeClient(options?.stripeClient);
  if (!stripe) {
    return { ok: false, message: "Stripe não configurada para cancelar a assinatura agora." };
  }

  try {
    await stripe.subscriptions.cancel(sub.stripeSubscriptionId);
    await prisma.subscription.update({
      where: { userId },
      data: {
        status: "CANCELED",
        plan: "FREE",
        cancelAtPeriodEnd: false,
      },
    });
    return { ok: true, message: "Assinatura cancelada na Stripe. Não haverá novas cobranças." };
  } catch (error) {
    logSafeError("accountDeletion.cancelSubscription", error);
    return {
      ok: false,
      message: "Não foi possível cancelar sua assinatura na Stripe agora. Tente novamente em instantes.",
    };
  }
}

export async function executeAccountDeletion(
  userId: string,
  input: ExecuteAccountDeletionInput,
  options?: { stripeClient?: Stripe; now?: Date },
): Promise<ExecuteAccountDeletionResult> {
  const eligibility = await getAccountDeletionEligibility(userId, options?.now, {
    stripeClient: options?.stripeClient,
  });

  if (!eligibility.eligible) {
    return {
      ok: false,
      message: eligibility.blockers[0]?.description ?? "Existem pendências que impedem a exclusão agora.",
      eligibility,
    };
  }

  if (eligibility.isProfessional && input.acknowledgedClinicalCustody !== true) {
    return {
      ok: false,
      message: "Confirme que baixou seus dados e que a guarda legal dos prontuários é sua responsabilidade.",
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      subscription: {
        select: {
          stripeSubscriptionId: true,
          status: true,
        },
      },
    },
  });

  if (!user) {
    return { ok: false, message: "Conta não encontrada." };
  }

  if (user.passwordHash) {
    const password = input.password ?? "";
    if (!password) {
      return { ok: false, message: "Informe sua senha atual para confirmar a exclusão." };
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return { ok: false, message: "Senha atual incorreta." };
    }
  } else if (input.confirmationPhrase?.trim().toUpperCase() !== ACCOUNT_DELETION_PHRASE) {
    return {
      ok: false,
      message: `Digite "${ACCOUNT_DELETION_PHRASE}" para confirmar a exclusão.`,
    };
  }

  const activeStripeSubId =
    user.subscription?.stripeSubscriptionId &&
    ["ACTIVE", "TRIALING", "PAST_DUE", "UNPAID", "INCOMPLETE"].includes(user.subscription.status)
      ? user.subscription.stripeSubscriptionId
      : null;

  let stripeCanceled = false;
  if (activeStripeSubId) {
    const stripe = resolveStripeClient(options?.stripeClient);
    if (!stripe) {
      return {
        ok: false,
        message: "Não foi possível conectar à Stripe para cancelar sua assinatura. Conta não excluída.",
      };
    }

    try {
      await stripe.subscriptions.cancel(activeStripeSubId);
      stripeCanceled = true;
    } catch (error) {
      logSafeError("accountDeletion.stripeCancel", error);
      return {
        ok: false,
        message:
          "Não foi possível cancelar sua assinatura na Stripe, então sua conta não foi excluída. Tente novamente.",
      };
    }
  }

  const normalizedEmail = user.email.trim().toLowerCase();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.deleteMany({ where: { email: normalizedEmail } });
      await tx.emailVerificationToken.deleteMany({ where: { email: normalizedEmail } });
      await tx.user.delete({ where: { id: userId } });
    });

    return {
      ok: true,
      message: "Sua conta foi excluída permanentemente.",
    };
  } catch (error) {
    logSafeError("accountDeletion.dbDelete", error);

    if (stripeCanceled) {
      const admins = [...parseAdminEmails(process.env.ADMIN_EMAILS)];
      if (admins.length > 0) {
        await sendAdminAlertEmail({
          to: admins,
          subject: "[Psiquia Admin] Assinatura cancelada, falha ao excluir conta no banco",
          text: [
            "A assinatura Stripe foi cancelada durante a exclusão de conta, mas a transação no banco falhou.",
            `User ID: ${userId}`,
            `Stripe Subscription ID: ${activeStripeSubId}`,
          ].join("\n"),
        }).catch((mailErr) => {
          logSafeError("accountDeletion.adminEmail", mailErr);
        });
      }

      return {
        ok: false,
        stripeCanceledButDbFailed: true,
        message:
          "Sua assinatura na Stripe já foi cancelada para evitar novas cobranças, mas houve uma falha ao apagar os dados no banco. Tente excluir novamente em instantes ou contate o suporte.",
      };
    }

    return {
      ok: false,
      message: "Não foi possível concluir a exclusão agora. Tente novamente em instantes.",
    };
  }
}
