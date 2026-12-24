"use server";

import { revalidatePath } from "next/cache";
import { requireAdminSessionContext } from "@/shared/auth/access-context.server";
import { getFriendlyErrorMessage, logSafeError } from "@/shared/errors";
import type { ActionResult } from "@/shared/contracts/action-result";
import type { AccountRole } from "@/modules/authentication/domain/professional-access";
import {
  adminRevokeSessionSchema,
  adminSubscriptionOverrideSchema,
  adminToggleDirectorySchema,
  adminUpdateLeadStatusSchema,
  adminUpdateUserRoleSchema,
  type AdminRevokeSessionInput,
  type AdminSubscriptionOverrideInput,
  type AdminToggleDirectoryInput,
  type AdminUpdateLeadStatusInput,
  type AdminUpdateUserRoleInput,
} from "@/modules/admin/presentation/schemas/admin.schema";
import {
  getAdminHubData,
  type AdminHubDataDTO,
  type AdminLeadRowDTO,
  type AdminRefundRowDTO,
  type AdminSystemHealthDTO,
  type AdminUserRowDTO,
} from "@/modules/admin/application/admin-dashboard.application";
import {
  revokeUserSessions,
  updateUserRole,
  updateUserSubscriptionOverride,
} from "@/modules/admin/application/admin-users.application";
import {
  approvePlanRefund,
  rejectPlanRefund,
  toggleDirectoryListing,
  updateLeadStatus,
} from "@/modules/admin/application/admin-marketplace.application";

export type {
  AdminHubDataDTO,
  AdminLeadRowDTO,
  AdminRefundRowDTO,
  AdminSystemHealthDTO,
  AdminUserRowDTO,
};

/**
 * Loads all data required for the `/admin` Hub in parallel.
 * Strictly fail-closed: returns `null` when caller is not an authenticated admin.
 */
export async function getAdminHubDataForCurrentUser(): Promise<AdminHubDataDTO | null> {
  const admin = await requireAdminSessionContext();
  if (!admin) return null;
  return getAdminHubData(admin.userId);
}

/**
 * Grants or revokes a manual Admin Pro/Ultra override for a user.
 */
export async function adminUpdateUserSubscriptionAction(
  input: AdminSubscriptionOverrideInput,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminSubscriptionOverrideSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }

  try {
    const result = await updateUserSubscriptionOverride(parsed.data);
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/painel");
      revalidatePath("/planos");
      revalidatePath("/integracoes");
    }
    return result;
  } catch (error) {
    logSafeError("adminUpdateUserSubscriptionAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar a assinatura agora.",
      ),
    };
  }
}

/**
 * Switches a user's account role between `PATIENT`, `PROFESSIONAL`, and `ADMIN`.
 */
export async function adminUpdateUserRoleAction(
  input: AdminUpdateUserRoleInput,
): Promise<ActionResult<{ role: AccountRole; crpCode: string | null }>> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminUpdateUserRoleSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }

  try {
    const { result, revalidatePaths } = await updateUserRole(parsed.data);
    for (const p of revalidatePaths) {
      revalidatePath(p);
    }
    return result;
  } catch (error) {
    logSafeError("adminUpdateUserRoleAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível alterar o perfil do usuário agora.",
      ),
    };
  }
}

/**
 * Increments a user's `sessionVersion` to immediately invalidate active JWT sessions.
 */
export async function adminRevokeUserSessionsAction(
  input: AdminRevokeSessionInput,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminRevokeSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Identificador de usuário inválido." };
  }

  try {
    const result = await revokeUserSessions(admin.userId, parsed.data);
    if (result.success) {
      revalidatePath("/admin");
    }
    return result;
  } catch (error) {
    logSafeError("adminRevokeUserSessionsAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível revogar as sessões agora.",
      ),
    };
  }
}

/**
 * Toggles a clinician's public Vitrine listing visibility.
 */
export async function adminToggleDirectoryListingAction(
  input: AdminToggleDirectoryInput,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminToggleDirectorySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: "Dados inválidos." };
  }

  try {
    const { result, bookingSlug } = await toggleDirectoryListing(parsed.data);
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/psicologos");
      revalidatePath("/divulgacao");
      if (bookingSlug) {
        revalidatePath(`/agendar/${bookingSlug}`);
      }
    }
    return result;
  } catch (error) {
    logSafeError("adminToggleDirectoryListingAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar a Vitrine agora.",
      ),
    };
  }
}

/**
 * Updates an `AcquisitionLead` settlement status.
 */
export async function adminUpdateLeadStatusAction(
  input: AdminUpdateLeadStatusInput,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  const parsed = adminUpdateLeadStatusSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Status inválido.",
    };
  }

  try {
    const result = await updateLeadStatus(parsed.data);
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/divulgacao");
    }
    return result;
  } catch (error) {
    logSafeError("adminUpdateLeadStatusAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível atualizar o status da comissão.",
      ),
    };
  }
}

/**
 * Approves a pending 7-day plan refund request and executes the refund via Stripe API.
 */
export async function adminApprovePlanRefundAction(
  refundRecordId: string,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  if (!refundRecordId?.trim()) {
    return {
      success: false,
      message: "Identificador do pedido de reembolso inválido.",
    };
  }

  try {
    const result = await approvePlanRefund(refundRecordId.trim(), admin.userId);
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/planos");
      revalidatePath("/painel");
    }
    return result;
  } catch (error) {
    logSafeError("adminApprovePlanRefundAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível aprovar e estornar o pedido na Stripe agora.",
      ),
    };
  }
}

/**
 * Marks a pending plan refund request as REJECTED without calling Stripe.
 */
export async function adminRejectPlanRefundAction(
  refundRecordId: string,
  notes?: string,
): Promise<ActionResult> {
  const admin = await requireAdminSessionContext();
  if (!admin) {
    return { success: false, message: "Acesso restrito a administradores." };
  }

  if (!refundRecordId?.trim()) {
    return {
      success: false,
      message: "Identificador do pedido de reembolso inválido.",
    };
  }

  try {
    const result = await rejectPlanRefund(
      refundRecordId.trim(),
      admin.userId,
      notes,
    );
    if (result.success) {
      revalidatePath("/admin");
      revalidatePath("/planos");
    }
    return result;
  } catch (error) {
    logSafeError("adminRejectPlanRefundAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível recusar o pedido de reembolso agora.",
      ),
    };
  }
}
