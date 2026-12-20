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

/**
 * Detects PostgreSQL `23P01` (`exclusion_violation`) errors raised by
 * `appointments_no_overlapping_active_slots`, whether surfaced directly by `pg`
 * or wrapped inside a Prisma / `@prisma/adapter-pg` error (`P2010`, `meta`, or `cause`).
 */
export function isScheduleConflictDatabaseError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;

  const record = error as {
    code?: unknown;
    meta?: {
      code?: unknown;
      driverAdapterError?: {
        cause?: {
          originalCode?: unknown;
          code?: unknown;
        };
      };
    };
    cause?: {
      code?: unknown;
      originalCode?: unknown;
    };
  };

  if (record.code === "23P01") return true;
  if (record.meta?.code === "23P01") return true;
  if (record.meta?.driverAdapterError?.cause?.originalCode === "23P01") return true;
  if (record.meta?.driverAdapterError?.cause?.code === "23P01") return true;
  if (record.cause?.code === "23P01" || record.cause?.originalCode === "23P01") return true;

  const raw = getErrorText(error).toLowerCase();
  return raw.includes("appointments_no_overlapping_active_slots");
}

/**
 * Extracts text for the network/auth pattern scan.
 *
 * Only `Error` instances (and plain objects that carry a real stack, i.e. thrown
 * errors from the runtime) are inspected. A thrown validation string or a `{ message }`
 * object is deliberately ignored: a patient literally named "Fetch Failed" or a note
 * containing "econnrefused" must never be reported as a fake connection failure.
 * Prisma codes are handled separately by `getErrorCode`.
 */
function getErrorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const candidate = error as { message?: unknown; stack?: unknown };
    if (typeof candidate.message === "string" && typeof candidate.stack === "string") {
      return candidate.message;
    }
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
  // Auth.js surfaces `CredentialsSignin` as an error class NAME, not a message, so the
  // identifier is read from the constructor/name before the message-only scan runs.
  const errorName = (
    typeof error === "object" && error !== null && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : ""
  ).toLowerCase();
  const raw = getErrorText(error).toLowerCase();
  const patternSource = `${errorName} ${raw}`;

  if (isScheduleConflictDatabaseError(error)) {
    return "Este horário acabou de ser ocupado por outro agendamento. Escolha outro horário livre.";
  }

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
    patternSource.includes("can't reach database server") ||
    patternSource.includes("econnrefused") ||
    patternSource.includes("enotfound") ||
    patternSource.includes("etimedout") ||
    patternSource.includes("fetch failed") ||
    patternSource.includes("networkerror") ||
    patternSource.includes("failed to fetch")
  ) {
    return "Parece que houve uma falha de conexão com o servidor. Verifique sua internet ou tente novamente em instantes.";
  }

  if (
    patternSource.includes("authentication failed") ||
    patternSource.includes("password authentication failed") ||
    patternSource.includes("tenant or user not found")
  ) {
    return "Não conseguimos concluir a operação agora. Tente novamente em instantes.";
  }

  if (patternSource.includes("credentialssignin")) {
    return "E-mail ou senha incorretos. Confira seus dados e tente novamente.";
  }

  return fallback;
}
