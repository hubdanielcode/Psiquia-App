import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { clearAuthCookies } from "@/lib/auth-cookies";
import { isSessionClaimValid } from "@/lib/session-policy";
import { resolveRouteAction } from "@/lib/route-access";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { nextUrl } = req;
  const token = req.auth as { sessionExpiresAt?: number; sessionStartedAt?: number } | null;
  const action = resolveRouteAction(nextUrl.pathname, Boolean(token && isSessionClaimValid(token)));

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
    "/entrar",
    "/cadastro",
  ],
};
