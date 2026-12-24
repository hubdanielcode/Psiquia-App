import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import {
  canAccessProfessionalWorkspace,
  explainProfessionalWorkspaceDenial,
  hasValidProfessionalCrp,
  isAdminAccount,
  normalizeAccountRole,
  type AccountRole,
  type ProfessionalWorkspaceDenial,
} from "@/modules/authentication/domain/professional-access";

export interface CurrentUserAccessContext {
  userId: string;
  name: string | null;
  email: string;
  image: string | null;
  role: AccountRole;
  isAdmin: boolean;
  hasValidCrp: boolean;
  canAccessProfessional: boolean;
  crpCode: string | null;
  /** `null` when the professional workspace is allowed; otherwise why it is not. */
  professionalDenial: ProfessionalWorkspaceDenial | null;
}

/**
 * Reads the current authenticated user's account role, admin flag, and CRP status.
 */
export const getCurrentUserAccessContext = cache(async (): Promise<CurrentUserAccessContext | null> => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      role: true,
      scheduleConfig: {
        select: {
          crpCode: true,
          professionalRegistry: true,
          crpVerificationStatus: true,
        },
      },
    },
  });

  if (!user) return null;

  const isAdmin = isAdminAccount({ role: user.role, isAdmin: isAdminEmail(user.email) });
  const role: AccountRole = isAdmin ? "ADMIN" : normalizeAccountRole(user.role);
  const hasValidCrp = hasValidProfessionalCrp(user.scheduleConfig);
  const crpVerificationStatus = user.scheduleConfig?.crpVerificationStatus ?? null;
  const canAccessProfessional = canAccessProfessionalWorkspace({
    role,
    isAdmin,
    crpCode: user.scheduleConfig?.crpCode,
    professionalRegistry: user.scheduleConfig?.professionalRegistry,
    crpVerificationStatus,
  });
  const professionalDenial = explainProfessionalWorkspaceDenial({
    role,
    isAdmin,
    crpCode: user.scheduleConfig?.crpCode,
    professionalRegistry: user.scheduleConfig?.professionalRegistry,
    crpVerificationStatus,
  });

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    role,
    isAdmin,
    hasValidCrp,
    canAccessProfessional,
    crpCode: user.scheduleConfig?.crpCode ?? null,
    professionalDenial,
  };
});

/**
 * Enforces professional (or Admin) access inside Server Actions without throwing a Next.js redirect.
 */
export async function requireProfessionalActionContext(): Promise<
  { ok: true; userId: string; isAdmin: boolean } | { ok: false; message: string }
> {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    return { ok: false, message: "Sessão expirada. Faça login novamente." };
  }
  if (!ctx.canAccessProfessional) {
    const denial = ctx.professionalDenial ?? "NOT_A_PROFESSIONAL";
    return {
      ok: false,
      message:
        denial === "CRP_UNSUBMITTED"
          ? "Envie sua Carteira do CRP e documento de identidade em Ativar Psicólogo para liberar o painel."
          : denial === "CRP_PENDING"
            ? "Seu CRP está em análise. O painel é liberado automaticamente assim que a verificação for aprovada."
            : denial === "CRP_REJECTED"
              ? "Seu CRP não foi aprovado. Reenvie seus documentos na tela de análise do CRP para liberar o painel."
              : "Recurso exclusivo para psicólogos com CRP cadastrado.",
    };
  }
  return { ok: true, userId: ctx.userId, isAdmin: ctx.isAdmin };
}

/**
 * Enforces eligibility for submitting or resubmitting CRP verification documents for the
 * authenticated user's own account without unlocking the rest of the professional workspace.
 *
 * Allows Admins, verified professionals, and professionals with `CRP_REJECTED`.
 * Denies `PATIENT`, `CRP_UNSUBMITTED`, and `CRP_PENDING`.
 */
export async function requireCrpSubmissionActionContext(): Promise<
  | { ok: true; userId: string; isAdmin: boolean; isRejectedResubmission: boolean }
  | { ok: false; message: string }
> {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    return { ok: false, message: "Sessão expirada. Faça login novamente." };
  }
  if (ctx.isAdmin || ctx.canAccessProfessional) {
    return { ok: true, userId: ctx.userId, isAdmin: ctx.isAdmin, isRejectedResubmission: false };
  }
  if (ctx.professionalDenial === "CRP_REJECTED") {
    return { ok: true, userId: ctx.userId, isAdmin: false, isRejectedResubmission: true };
  }
  if (ctx.professionalDenial === "CRP_PENDING") {
    return {
      ok: false,
      message: "Seu CRP já está em análise. Se precisar corrigir algum dado ou documento, fale com o suporte.",
    };
  }
  if (ctx.professionalDenial === "CRP_UNSUBMITTED") {
    return {
      ok: false,
      message: "Envie sua Carteira do CRP e documento de identidade em Ativar Psicólogo para liberar o painel.",
    };
  }
  return { ok: false, message: "Recurso exclusivo para psicólogos com CRP cadastrado." };
}

/**
 * Route prefix each denial reason is sent to.
 *
 * A professional whose CRP is still under review keeps the page they were trying to open in
 * `proximo`, so they land back on it the moment moderation approves them.
 */
const PROFESSIONAL_DENIAL_ROUTES: Record<ProfessionalWorkspaceDenial, string> = {
  NOT_AUTHENTICATED: "/entrar?modo=entrar&sessao=invalida",
  NOT_A_PROFESSIONAL: "/consultas",
  CRP_UNSUBMITTED: "/ativar-psicologo",
  CRP_PENDING: "/crp-em-analise",
  CRP_REJECTED: "/crp-em-analise?estado=rejeitado",
};

/**
 * Guards a professional-only page: redirects to the screen that explains the refusal.
 *
 * @returns The current user context, only when the professional workspace is allowed.
 */
export async function requireProfessionalWorkspaceAccess(): Promise<CurrentUserAccessContext> {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    redirect(PROFESSIONAL_DENIAL_ROUTES.NOT_AUTHENTICATED);
  }
  if (!ctx.canAccessProfessional) {
    redirect(PROFESSIONAL_DENIAL_ROUTES[ctx.professionalDenial ?? "NOT_A_PROFESSIONAL"]);
  }
  return ctx;
}

/**
 * Verifies whether the current authenticated session belongs to an Admin
 * (either via `User.role === "ADMIN"` in the database or `ADMIN_EMAILS`).
 */
export async function requireAdminSessionContext(): Promise<{
  userId: string;
  email: string;
} | null> {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx || !ctx.isAdmin) return null;
  return { userId: ctx.userId, email: ctx.email };
}
