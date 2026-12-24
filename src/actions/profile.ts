"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { requireProfessionalActionContext } from "@/modules/authentication/application/professional-access.application";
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
