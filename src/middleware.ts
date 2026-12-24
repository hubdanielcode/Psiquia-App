import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { clearAuthCookies } from "@/modules/authentication/infrastructure/auth-cookies";
import { isSessionClaimValid } from "@/modules/authentication/domain/session-policy";
import { resolveRouteAction } from "@/modules/authentication/presentation/route-access";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { nextUrl } = req;
  const token = req.auth as { sessionExpiresAt?: number; sessionStartedAt?: number } | null;
  const hasValidClaims = Boolean(token && isSessionClaimValid(token));

  // A page redirected here with `sessao=invalida` because the server rejected a session that the
  // edge middleware still considers valid (e.g. deleted user or bumped sessionVersion). Redirecting
  // to /painel again would loop forever, so drop the stale cookies and redirect to a clean /entrar.
  if (nextUrl.pathname === "/entrar" && nextUrl.searchParams.get("sessao") === "invalida") {
    const response = NextResponse.redirect(new URL("/entrar", nextUrl));
    clearAuthCookies(response);
    return response;
  }

  const action = resolveRouteAction(nextUrl.pathname, hasValidClaims);

  if (action === "redirect-to-auth") {
    const response = NextResponse.redirect(new URL("/entrar", nextUrl));
    clearAuthCookies(response);
    return response;
  }

  if (action === "redirect-to-dashboard") {
    return NextResponse.redirect(new URL("/painel", nextUrl));
  }

  // Clear stale cookies on auth routes when session is invalid/missing.
  // GET only: on POST (server actions) this would race with the cookies set by the login itself.
  if (action === "clear-stale-cookies" && req.method === "GET" && req.cookies.getAll().some((cookie) => cookie.name.includes("authjs"))) {
    const response = NextResponse.next();
    clearAuthCookies(response);
    return response;
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/painel/:path*",
    "/consultas/:path*",
    "/ativar-psicologo/:path*",
    "/planos/:path*",
    "/pacientes/:path*",
    "/fiscal/:path*",
    "/integracoes/:path*",
    "/divulgacao/:path*",
    "/perfil/:path*",
    "/admin/:path*",
    "/crp-em-analise/:path*",
    "/entrar",
    "/cadastro",
  ],
};
