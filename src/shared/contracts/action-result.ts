/**
 * Canonical return contract for Next.js Server Actions across Psiquia.
 * Lives in `src/shared/contracts` so no action module depends on `@/actions/auth`.
 */
export interface ActionResult<T = undefined> {
  success: boolean;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
  data?: T;
}
