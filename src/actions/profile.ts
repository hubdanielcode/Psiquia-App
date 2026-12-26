"use server";

import { revalidatePath } from "next/cache";
import { auth, signOut } from "@/auth";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { requireProfessionalActionContext } from "@/modules/authentication/application/professional-access.application";
import {
  cancelSubscriptionBeforeDeletion,
  executeAccountDeletion,
  getAccountDeletionEligibility,
  leaveVitrineForAccountDeletion,
  type AccountDeletionEligibility,
  type ExecuteAccountDeletionInput,
} from "@/modules/authentication/application/account-deletion.application";
import { checkDistributedRateLimit, formatRateLimitMessage } from "@/shared/security/rate-limit";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import {
  professionalProfileUpdateSchema,
  profileUpdateSchema,
  type ProfessionalProfileUpdateInput,
  type ProfileUpdateInput,
} from "@/modules/directory/domain/profile-utils";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  getProfileHubForUser,
  updateProfessionalProfileRecord,
  updateUserProfileRecord,
  type ProfileHubDTO,
} from "@/modules/directory/application/profile-hub.application";

export type { ProfileHubDTO };

/**
 * Reads the signed-in professional's profile hub data.
 */
export async function getProfileForCurrentUser(): Promise<ProfileHubDTO | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;
  return getProfileHubForUser(userId);
}

/**
 * Updates the signed-in user's display name and avatar.
 */
export async function updateProfileAction(
  input: ProfileUpdateInput
): Promise<ActionResult<{ name: string; image: string | null }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados do seu perfil.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateUserProfileRecord(userId, parsed.data);

    revalidatePath("/perfil");
    revalidatePath("/painel");
    revalidatePath("/psicologos");
    revalidatePath("/divulgacao");
    if (updated.bookingSlug) {
      revalidatePath(`/agendar/${updated.bookingSlug}`);
    }

    return {
      success: true,
      message: "Perfil atualizado com sucesso!",
      data: {
        name: updated.name,
        image: updated.image,
      },
    };
  } catch (error) {
    logSafeError("updateProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível salvar seu perfil agora."),
    };
  }
}

/**
 * Updates the signed-in professional's public profile details.
 */
export async function updateProfessionalProfileAction(
  input: ProfessionalProfileUpdateInput
): Promise<ActionResult> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return { success: false, message: profCheck.message };
  }

  const parsed = professionalProfileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Revise os dados profissionais informados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateProfessionalProfileRecord(profCheck.userId, parsed.data);

    revalidatePath("/perfil");
    revalidatePath("/psicologos");
    revalidatePath("/divulgacao");
    revalidatePath("/fiscal");
    if (updated.bookingSlug) {
      revalidatePath(`/agendar/${updated.bookingSlug}`);
    }

    return {
      success: true,
      message: "Dados profissionais atualizados com sucesso!",
    };
  } catch (error) {
    logSafeError("updateProfessionalProfileAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível salvar seus dados profissionais agora."
      ),
    };
  }
}

export async function getAccountDeletionEligibilityAction(): Promise<
  ActionResult<AccountDeletionEligibility>
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const eligibility = await getAccountDeletionEligibility(userId);
    return { success: true, message: "Elegibilidade verificada.", data: eligibility };
  } catch (error) {
    logSafeError("getAccountDeletionEligibilityAction", error);
    return { success: false, message: "Não foi possível verificar suas pendências agora." };
  }
}

export async function leaveVitrineBeforeDeletionAction(): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const res = await leaveVitrineForAccountDeletion(userId);
    revalidatePath("/perfil");
    revalidatePath("/divulgacao");
    revalidatePath("/psicologos");
    return { success: res.ok, message: res.message };
  } catch (error) {
    logSafeError("leaveVitrineBeforeDeletionAction", error);
    return { success: false, message: "Não foi possível sair da Vitrine agora." };
  }
}

export async function cancelSubscriptionBeforeDeletionAction(): Promise<ActionResult> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  try {
    const res = await cancelSubscriptionBeforeDeletion(userId);
    revalidatePath("/perfil");
    revalidatePath("/planos");
    return { success: res.ok, message: res.message };
  } catch (error) {
    logSafeError("cancelSubscriptionBeforeDeletionAction", error);
    return { success: false, message: "Não foi possível cancelar sua assinatura agora." };
  }
}

export async function deleteAccountAction(
  input: ExecuteAccountDeletionInput,
): Promise<ActionResult<{ stripeCanceledButDbFailed?: boolean }>> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return { success: false, message: "Sessão expirada. Faça login novamente." };
  }

  const rate = await checkDistributedRateLimit(`delete-account:${userId}`, {
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return { success: false, message: formatRateLimitMessage(rate.retryAfterSeconds) };
  }

  try {
    const res = await executeAccountDeletion(userId, input);
    if (!res.ok) {
      return {
        success: false,
        message: res.message,
        data: { stripeCanceledButDbFailed: res.stripeCanceledButDbFailed },
      };
    }

    await signOut({ redirect: false }).catch(() => undefined);
    return { success: true, message: res.message };
  } catch (error) {
    logSafeError("deleteAccountAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível excluir sua conta agora."),
    };
  }
}
