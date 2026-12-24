import "server-only";
import { prisma } from "@/shared/database";
import { isProSubscription } from "@/modules/billing/domain/billing";

/**
 * Central server-side Pro subscription check for a verified `userId`.
 * Pass `isAdmin = true` to short-circuit for administrator accounts without querying.
 */
export async function checkUserProAccess(
  userId: string,
  options?: { isAdmin?: boolean },
): Promise<boolean> {
  if (options?.isAdmin) return true;
  const sub = await prisma.subscription.findUnique({ where: { userId } });
  return isProSubscription(sub);
}
