export const PROTECTED_PREFIXES = [
  "/dashboard",
  "/billing",
  "/patients",
  "/fiscal",
  "/integrations",
  "/marketing",
  "/profile",
] as const;

export const AUTH_ROUTES = ["/auth", "/sign-in", "/sign-up"] as const;

export type RouteAction = "redirect-to-auth" | "redirect-to-dashboard" | "clear-stale-cookies" | "allow";

export function resolveRouteAction(pathname: string, hasValidSession: boolean): RouteAction {
  const isProtected = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  if (isProtected) return hasValidSession ? "allow" : "redirect-to-auth";

  const isAuthRoute = AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
  if (isAuthRoute) return hasValidSession ? "redirect-to-dashboard" : "clear-stale-cookies";

  return "allow";
}
