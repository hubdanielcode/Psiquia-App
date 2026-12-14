import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  canAccessProfessionalWorkspace,
  hasValidProfessionalCrp,
  normalizeAccountRole,
  type AccountRole,
} from "@/lib/professional-access";

export interface CurrentUserAccessContext {
  userId: string;
  name: string | null;
  email: string;
  image: string | null;
  role: AccountRole;
  hasValidCrp: boolean;
  canAccessProfessional: boolean;
  crpCode: string | null;
}

/**
 * Reads the current authenticated user's account role and CRP status.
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

  const role = normalizeAccountRole(user.role);
  const hasValidCrp = hasValidProfessionalCrp(user.scheduleConfig);
  const canAccessProfessional = canAccessProfessionalWorkspace({
    role,
    crpCode: user.scheduleConfig?.crpCode,
    professionalRegistry: user.scheduleConfig?.professionalRegistry,
  });

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    role,
    hasValidCrp,
    canAccessProfessional,
    crpCode: user.scheduleConfig?.crpCode ?? null,
  };
});

/**
 * Enforces professional access (role = PROFESSIONAL + valid CRP) on clinic workspace routes.
 * Redirects unauthenticated visitors to `/entrar` and non-CRP / patient accounts to `/minhas-consultas`.
 */
/**
 * Enforces professional access (role = PROFESSIONAL + valid CRP) inside Server Actions
 * without throwing a Next.js redirect.
 */
export async function requireProfessionalActionContext(): Promise<
  { ok: true; userId: string } | { ok: false; message: string }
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
  return { ok: true, userId: ctx.userId };
}

export async function requireProfessionalWorkspaceAccess(): Promise<CurrentUserAccessContext> {
  const ctx = await getCurrentUserAccessContext();
  if (!ctx) {
    redirect("/entrar?modo=entrar");
  }
  if (!ctx.canAccessProfessional) {
    redirect("/consultas");
  }
  return ctx;
}
