/**
 * Pure, browser-safe authentication helpers (no node:* imports).
 */

const IN_APP_BROWSER_PATTERNS: Array<{ pattern: RegExp; appName: string }> = [
  { pattern: /WhatsApp/i, appName: "WhatsApp" },
  { pattern: /Instagram/i, appName: "Instagram" },
  { pattern: /FBAN|FBAV|FB_IAB/i, appName: "Facebook" },
  { pattern: /Messenger/i, appName: "Messenger" },
  { pattern: /BytedanceWebview|TikTok/i, appName: "TikTok" },
  { pattern: /Line\//i, appName: "LINE" },
  { pattern: /LinkedInApp/i, appName: "LinkedIn" },
  { pattern: /\bwv\b/i, appName: "aplicativo" },
];

/**
 * Detects embedded mobile WebViews (WhatsApp, Instagram, Facebook, etc.)
 * where Google OAuth blocks sign-in with `403: disallowed_useragent`.
 *
 * @param userAgent - Browser `User-Agent` header or `navigator.userAgent` string.
 * @returns Object indicating whether the client is an in-app browser and the detected `appName` (or `null`).
 */
export function detectInAppBrowser(userAgent: string | null | undefined): {
  isInApp: boolean;
  appName: string | null;
} {
  if (!userAgent) {
    return { isInApp: false, appName: null };
  }

  for (const { pattern, appName } of IN_APP_BROWSER_PATTERNS) {
    if (pattern.test(userAgent)) {
      return { isInApp: true, appName };
    }
  }

  return { isInApp: false, appName: null };
}

/**
 * Maps Auth.js v5 `?error=` query codes to friendly PT-BR messages.
 *
 * @param errorCode - Auth.js error code from the URL query parameter, or null/undefined.
 * @returns Friendly PT-BR error message, or `null` when no error code is present.
 */
export function getAuthErrorMessage(errorCode: string | null | undefined): string | null {
  if (!errorCode) return null;

  switch (errorCode) {
    case "OAuthAccountNotLinked":
      return "Este e-mail já está cadastrado com outro método de login. Entre com e-mail e senha ou use o método original.";
    case "AccessDenied":
      return "O acesso com Google foi cancelado ou não autorizado. Tente novamente ou entre com e-mail e senha.";
    case "OAuthSignin":
    case "OAuthCallback":
    case "OAuthCallbackError":
    case "OAuthCreateAccount":
      return "Não foi possível concluir o login com o Google. Se você abriu pelo WhatsApp, abra este link no Chrome ou Safari — ou entre com e-mail e senha.";
    case "Configuration":
      return "O login com Google não está disponível no momento. Por favor, entre usando e-mail e senha.";
    case "Verification":
      return "O link de verificação expirou ou já foi utilizado. Tente novamente.";
    case "CredentialsSignin":
      return "E-mail ou senha incorretos. Confira seus dados e tente novamente.";
    default:
      return "Não foi possível concluir o login agora. Tente novamente ou use e-mail e senha.";
  }
}

/**
 * Validates a post-authentication redirect path so only safe same-origin relative paths are accepted.
 * Prevents open-redirect attacks (rejects protocol-relative `//`, absolute URLs, and auth loops).
 */
export function normalizeSafeNextPath(raw: string | null | undefined, fallback = "/painel"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (trimmed === "/entrar" || trimmed.startsWith("/entrar?") || trimmed.startsWith("/entrar") || trimmed.startsWith("/entrar?modo=cadastro")) {
    return fallback;
  }
  return trimmed;
}
