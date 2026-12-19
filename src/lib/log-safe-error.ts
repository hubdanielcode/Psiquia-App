/**
 * The only fields allowed in a server log line for a caught error.
 * They never include messages, inputs, identifiers, or provider payloads.
 */
export interface SafeErrorFields {
  name: string;
  code?: string;
  status?: number;
}

/**
 * Extracts the safe diagnostic fields from an unknown caught value.
 *
 * @param error - The value caught by a `catch` block.
 * @returns The error name plus the Prisma `code` and HTTP `status` when present.
 */
export function describeErrorForLog(error: unknown): SafeErrorFields {
  const name = error instanceof Error ? error.name : "UnknownError";
  const candidate = error as { code?: unknown; status?: unknown } | null;

  const code = typeof candidate?.code === "string" ? candidate.code : undefined;
  const status = typeof candidate?.status === "number" ? candidate.status : undefined;

  return {
    name: name || "UnknownError",
    ...(code ? { code } : {}),
    ...(status ? { status } : {}),
  };
}

/**
 * Logs a failure once, with a fixed context and only the safe diagnostic fields.
 *
 * @param context - A fixed string naming the operation that failed, for example `createPatientAction`.
 * @param error - The value caught by a `catch` block.
 */
export function logSafeError(context: string, error: unknown): void {
  console.error(`${context} failed:`, describeErrorForLog(error));
}
