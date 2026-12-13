/**
 * Translates technical server, Prisma, auth, and network errors into
 * clear, friendly Portuguese messages that any user can understand.
 * Never exposes stack traces, SQL, or internal error codes to the UI.
 */

/**
 * Detects Next.js internal `NEXT_REDIRECT` control-flow errors so `catch` blocks
 * rethrow them instead of treating navigation redirects as failures.
 *
 * @param error - Unknown caught value to inspect.
 * @returns `true` if `error` is a Next.js redirect control-flow error.
 */
export function isNextRedirectError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const digest = (error as { digest?: unknown }).digest;
  if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) {
    return true;
  }
  const message = (error as { message?: unknown }).message;
  return message === "NEXT_REDIRECT";
}

function getErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}

function getErrorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string") return msg;
  }
  return "";
}

/**
 * Translates a caught value to a safe PT-BR message using the known Prisma and network codes.
 *
 * @param error - The unknown value caught by a `catch` block.
 * @param fallback - The context-specific PT-BR message used when no known code matches.
 * @returns A PT-BR message that never contains the raw error, a code, or a provider payload.
 */
export function getFriendlyErrorMessage(
  error: unknown,
  fallback = "Ops! Algo não saiu como esperado. Tente novamente em alguns instantes."
): string {
  const code = getErrorCode(error);
  const raw = getErrorText(error).toLowerCase();

  // Prisma known error codes
  if (code === "P1000") {
    return "Não conseguimos concluir a operação agora. Tente novamente em instantes.";
  }
  if (code === "P1001" || code === "P1002" || code === "P1008" || code === "P1017") {
    return "Não conseguimos nos conectar ao servidor neste momento. Aguarde alguns segundos e tente novamente.";
  }
  if (code === "P2002") {
    return "Já existe um cadastro com essas informações. Verifique os dados e tente novamente.";
  }
  if (code === "P2025") {
    return "Não encontramos o item selecionado — ele pode já ter sido alterado ou removido.";
  }
  if (code === "P2003") {
    return "Não foi possível concluir essa ação porque existem informações vinculadas a ela.";
  }

  // Network / Connectivity / Auth patterns
  if (
    raw.includes("can't reach database server") ||
    raw.includes("econnrefused") ||
    raw.includes("enotfound") ||
    raw.includes("etimedout") ||
    raw.includes("fetch failed") ||
    raw.includes("networkerror") ||
    raw.includes("failed to fetch")
  ) {
    return "Parece que houve uma falha de conexão com o servidor. Verifique sua internet ou tente novamente em instantes.";
  }

  if (
    raw.includes("authentication failed") ||
    raw.includes("password authentication failed") ||
    raw.includes("tenant or user not found")
  ) {
    return "Não conseguimos concluir a operação agora. Tente novamente em instantes.";
  }

  if (raw.includes("credentialssignin")) {
    return "E-mail ou senha incorretos. Confira seus dados e tente novamente.";
  }

  return fallback;
}
