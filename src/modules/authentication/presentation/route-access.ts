export const PROTECTED_PREFIXES = [
  "/painel",
  "/consultas",
  "/ativar-psicologo",
  "/planos",
  "/pacientes",
  "/fiscal",
  "/integracoes",
  "/divulgacao",
  "/perfil",
  "/admin",
  "/crp-em-analise",
] as const;

export const AUTH_ROUTES = ["/entrar", "/cadastro"] as const;

export type RouteAction = "redirect-to-auth" | "redirect-to-dashboard" | "clear-stale-cookies" | "allow";

/**
 * Decides how the middleware must treat a request for the given path.
 *
 * @param pathname - The request path, without the query string.
 * @param hasValidSession - Whether the request carries a verified session.
 * @returns The route action: allow, redirect, or clear stale cookies.
 */
export function resolveRouteAction(pathname: string, hasValidSession: boolean): RouteAction {
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (isProtected) return hasValidSession ? "allow" : "redirect-to-auth";

  const isAuthRoute = AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  if (isAuthRoute) return hasValidSession ? "redirect-to-dashboard" : "clear-stale-cookies";

  return "allow";
}
