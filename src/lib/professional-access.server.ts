import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import {
  canAccessProfessionalWorkspace,
  hasValidProfessionalCrp,
  isAdminAccount,
  normalizeAccountRole,
  type AccountRole,
} from "@/lib/professional-access";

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
        },
      },
    },
  });

  if (!user) return null;

  const isAdmin = isAdminAccount({ role: user.role, isAdmin: isAdminEmail(user.email) });
  const role: AccountRole = isAdmin ? "ADMIN" : normalizeAccountRole(user.role);
  const hasValidCrp = hasValidProfessionalCrp(user.scheduleConfig);
  const canAccessProfessional = canAccessProfessionalWorkspace({
    role,
    isAdmin,
    crpCode: user.scheduleConfig?.crpCode,
    professionalRegistry: user.scheduleConfig?.professionalRegistry,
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
    return {
      ok: false,
      message: "Recurso exclusivo para psicólogos com CRP cadastrado.",
    };
  }
  return { ok: true, userId: ctx.userId, isAdmin: ctx.isAdmin };
}

export async function requireProfessionalWorkspaceAccess(): Promise<CurrentUserAccessContext> {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    redirect("/entrar?modo=entrar&sessao=invalida");
  }
  if (!ctx.canAccessProfessional) {
    redirect("/consultas");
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
