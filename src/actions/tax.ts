"use server";

import { auth } from "@/auth";
import { getCurrentUserAccessContext } from "@/shared/auth/access-context.server";
import {
  getFiscalPageDataForUser,
  type FiscalPageDataDTO,
  type FiscalPaidAppointmentDTO,
} from "@/modules/tax/application/tax.application";

export type { FiscalPageDataDTO, FiscalPaidAppointmentDTO };

/**
 * Loads the fiscal page data for the signed-in professional: plan, fiscal profile, and paid sessions.
 * Unexpected database failures are logged and rethrown so the route error boundary renders them.
 *
 * @returns The fiscal page data, or `null` when there is no session.
 * @throws {Error} When the database read fails.
 */
export async function getFiscalPageDataForCurrentUser(): Promise<FiscalPageDataDTO | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const access = await getCurrentUserAccessContext();
  return getFiscalPageDataForUser({
    userId,
    userName: session?.user?.name || session?.user?.email || "Profissional",
    isAdmin: Boolean(access?.isAdmin),
  });
}
