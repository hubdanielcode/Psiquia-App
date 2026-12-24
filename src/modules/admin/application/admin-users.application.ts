import "server-only";
import { prisma } from "@/shared/database";
import type { ActionResult } from "@/shared/contracts/action-result";
import type {
  AdminRevokeSessionInput,
  AdminSubscriptionOverrideInput,
  AdminUpdateUserRoleInput,
} from "@/modules/admin/presentation/schemas/admin.schema";
import { formatCrpRegistryLabel, normalizeCrpCode } from "@/modules/directory/domain/crp-validation";
import { isProSubscription } from "@/modules/billing/domain/billing";
import {
  hasValidProfessionalCrp,
  type AccountRole,
} from "@/modules/authentication/domain/professional-access";
import { addDaysUTC3 } from "@/shared/datetime/date-utils";

export async function updateUserSubscriptionOverride(
  data: AdminSubscriptionOverrideInput,
): Promise<ActionResult> {
  const existing = await prisma.subscription.findUnique({
    where: { userId: data.userId },
  });

  if (
    existing?.stripeSubscriptionId &&
    isProSubscription(existing) &&
    data.action === "REVOKE_PRO"
  ) {
    return {
      success: false,
      message:
        "Este usuário possui assinatura ativa gerenciada pelo Stripe. Cancele pelo painel do Stripe para evitar divergência de cobrança.",
    };
  }

  if (data.action === "GRANT_PRO" || data.action === "GRANT_ULTRA") {
    const targetPlan = data.action === "GRANT_ULTRA" ? "ULTRA" : "PRO";
    const periodEnd = addDaysUTC3(new Date(), data.durationDays);
    await prisma.subscription.upsert({
      where: { userId: data.userId },
      create: {
        userId: data.userId,
        stripeCustomerId: `admin_override_${data.userId}`,
        plan: targetPlan,
        interval: data.durationDays >= 365 ? "yearly" : "monthly",
        status: "ACTIVE",
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
      update: {
        plan: targetPlan,
        interval: data.durationDays >= 365 ? "yearly" : "monthly",
        status: "ACTIVE",
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      },
    });
  } else if (existing) {
    await prisma.subscription.update({
      where: { userId: data.userId },
      data: {
        plan: "FREE",
        status: "CANCELED",
        currentPeriodEnd: new Date(),
        cancelAtPeriodEnd: false,
      },
    });
  }

  return {
    success: true,
    message:
      data.action === "GRANT_ULTRA"
        ? `Acesso Psiquia Ultra (cortesia) concedido por ${data.durationDays} dias.`
        : data.action === "GRANT_PRO"
          ? `Acesso Psiquia Pro (cortesia) concedido por ${data.durationDays} dias.`
          : "Acesso cortesia revogado com sucesso.",
  };
}

export async function updateUserRole(
  data: AdminUpdateUserRoleInput,
): Promise<{
  result: ActionResult<{ role: AccountRole; crpCode: string | null }>;
  revalidatePaths: string[];
}> {
  const targetUser = await prisma.user.findUnique({
    where: { id: data.userId },
    select: {
      id: true,
      scheduleConfig: {
        select: {
          crpCode: true,
          professionalRegistry: true,
          crpVerificationStatus: true,
        },
      },
    },
  });

  if (!targetUser) {
    return {
      result: { success: false, message: "Usuário não encontrado." },
      revalidatePaths: [],
    };
  }

  if (data.role === "ADMIN") {
    await prisma.user.update({
      where: { id: data.userId },
      data: { role: "ADMIN" },
    });

    return {
      result: {
        success: true,
        message:
          "Perfil atualizado para Admin (acesso total + Ultra, sem exigir CRP).",
        data: {
          role: "ADMIN",
          crpCode: targetUser.scheduleConfig?.crpCode ?? null,
        },
      },
      revalidatePaths: [
        "/admin",
        "/painel",
        "/perfil",
        "/pacientes",
        "/fiscal",
        "/integracoes",
        "/divulgacao",
      ],
    };
  }

  if (data.role === "PROFESSIONAL") {
    const providedCrp = data.crpCode ? normalizeCrpCode(data.crpCode) : null;
    if (data.crpCode && data.crpCode.trim().length > 0 && !providedCrp) {
      return {
        result: {
          success: false,
          message:
            "Informe um CRP válido no formato XX/NNNNN (ex.: 06/123456).",
        },
        revalidatePaths: [],
      };
    }

    const existingValid = hasValidProfessionalCrp(targetUser.scheduleConfig);
    const effectiveCrp =
      providedCrp ?? targetUser.scheduleConfig?.crpCode ?? null;

    if (
      providedCrp &&
      targetUser.scheduleConfig?.crpVerificationStatus === "VERIFIED" &&
      targetUser.scheduleConfig?.crpCode &&
      providedCrp !== targetUser.scheduleConfig.crpCode
    ) {
      return {
        result: {
          success: false,
          message:
            "Não é possível alterar o código de CRP de uma conta já verificada por aqui. O novo CRP precisa passar pelas duas validações de IA e conferência no CFP.",
        },
        revalidatePaths: [],
      };
    }

    if (!providedCrp && !existingValid) {
      return {
        result: {
          success: false,
          message:
            "Para definir o perfil como Psicólogo, informe um CRP válido (ex.: 06/123456).",
        },
        revalidatePaths: [],
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: data.userId },
        data: { role: "PROFESSIONAL" },
      });
      if (providedCrp) {
        const registryLabel = formatCrpRegistryLabel(providedCrp);
        await tx.clinicScheduleConfig.upsert({
          where: { userId: data.userId },
          create: {
            userId: data.userId,
            crpCode: providedCrp,
            professionalRegistry: registryLabel,
          },
          update: {
            crpCode: providedCrp,
            professionalRegistry: registryLabel,
          },
        });
      }
    });

    return {
      result: {
        success: true,
        message: "Perfil atualizado para Psicólogo com sucesso.",
        data: { role: "PROFESSIONAL", crpCode: effectiveCrp },
      },
      revalidatePaths: [
        "/admin",
        "/painel",
        "/consultas",
        "/perfil",
        "/psicologos",
      ],
    };
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: data.userId },
      data: { role: "PATIENT" },
    });
    if (targetUser.scheduleConfig) {
      await tx.clinicScheduleConfig.update({
        where: { userId: data.userId },
        data: { directoryListed: false },
      });
    }
  });

  return {
    result: {
      success: true,
      message: "Perfil atualizado para Paciente com sucesso.",
      data: {
        role: "PATIENT",
        crpCode: targetUser.scheduleConfig?.crpCode ?? null,
      },
    },
    revalidatePaths: [
      "/admin",
      "/painel",
      "/consultas",
      "/perfil",
      "/psicologos",
    ],
  };
}

export async function revokeUserSessions(
  adminUserId: string,
  data: AdminRevokeSessionInput,
): Promise<ActionResult> {
  if (data.userId === adminUserId) {
    return {
      success: false,
      message: "Você não pode revogar a própria sessão pelo painel admin.",
    };
  }

  await prisma.user.update({
    where: { id: data.userId },
    data: { sessionVersion: { increment: 1 } },
  });

  return {
    success: true,
    message: "Sessões ativas do usuário revogadas com sucesso.",
  };
}
