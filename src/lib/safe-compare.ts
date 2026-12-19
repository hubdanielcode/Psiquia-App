import "server-only";
import crypto from "node:crypto";

/**
 * Compares two strings in constant time, for secrets and tokens.
 *
 * @param a - The first value, possibly empty.
 * @param b - The second value, possibly empty.
 * @returns `true` only when both are strings of equal length and content.
 */
export function safeEqualStrings(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const aBuf = Buffer.from(a, "utf8");
  const bBuf = Buffer.from(b, "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}
