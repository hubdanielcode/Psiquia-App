import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "__Secure-authjs.session-token";
export const SESSION_COOKIE_NAME_ALT = "authjs.session-token";
export const CSRF_COOKIE_NAME = "__Host-authjs.csrf-token";
export const CSRF_COOKIE_NAME_ALT = "authjs.csrf-token";
export const CALLBACK_COOKIE_NAME = "__Secure-authjs.callback-url";
export const CALLBACK_COOKIE_NAME_ALT = "authjs.callback-url";

const COOKIE_BASE = {
  httpOnly: true as const,
  secure: true as const,
  sameSite: "lax" as const,
  path: "/",
};

/**
 * Returns the hardened Auth.js cookie names and options.
 * Security attributes are fixed and never depend on the environment.
 *
 * @returns The session, callback, and CSRF cookie configuration.
 */
export function getAuthCookieOptions() {
  return {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
      options: COOKIE_BASE,
    },
    callbackUrl: {
      name: CALLBACK_COOKIE_NAME,
      options: COOKIE_BASE,
    },
    csrfToken: {
      name: CSRF_COOKIE_NAME,
      options: COOKIE_BASE,
    },
  };
}

/**
 * Clears every Auth.js cookie variant, including chunked session cookies, on the given response.
 *
 * @param response - The response whose cookies must be expired.
 */
export function clearAuthCookies(response: NextResponse): void {
  const names = [
    SESSION_COOKIE_NAME,
    SESSION_COOKIE_NAME_ALT,
    `${SESSION_COOKIE_NAME}.0`,
    `${SESSION_COOKIE_NAME}.1`,
    `${SESSION_COOKIE_NAME}.2`,
    `${SESSION_COOKIE_NAME_ALT}.0`,
    `${SESSION_COOKIE_NAME_ALT}.1`,
    `${SESSION_COOKIE_NAME_ALT}.2`,
    CSRF_COOKIE_NAME,
    CSRF_COOKIE_NAME_ALT,
    CALLBACK_COOKIE_NAME,
    CALLBACK_COOKIE_NAME_ALT,
  ];

  for (const name of names) {
    response.cookies.set({
      name,
      value: "",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
  }
}
