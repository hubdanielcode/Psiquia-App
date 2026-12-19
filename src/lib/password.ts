import "server-only";
import bcrypt from "bcryptjs";

/**
 * Single bcrypt cost used by every password write in the application.
 * Raising it is a product decision that also requires updating the privacy pages.
 */
export const BCRYPT_COST = 12;

/**
 * Dummy bcrypt hash compared when an account does not exist, so a missing account
 * and a wrong password take the same time. It never matches a real password.
 */
export const DUMMY_PASSWORD_HASH = "$2b$12$iI0s/pCerTAQh1ht2fgxG.m.rTw8pRC6P7K8WqUlL5IeK00LKrwde";

/**
 * Hashes a plaintext password with bcrypt at `BCRYPT_COST`.
 *
 * @param plainPassword - The password chosen by the person. It is never trimmed or normalized.
 * @returns A bcrypt hash suitable for `User.passwordHash`.
 * @throws {Error} If bcrypt fails to generate the hash.
 */
export function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, BCRYPT_COST);
}

/**
 * Compares a plaintext password with a stored hash using the asynchronous bcrypt API.
 *
 * @param plainPassword - The password sent on the sign-in form.
 * @param storedHash - The value stored in `User.passwordHash`.
 * @returns `true` when the password matches, `false` otherwise.
 * @throws {Error} If bcrypt cannot process the stored hash.
 */
export function comparePassword(plainPassword: string, storedHash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, storedHash);
}

/**
 * Tells whether a stored password hash must be rewritten at the next successful login.
 * A value that is not bcrypt, or that uses a cost different from `BCRYPT_COST`, is legacy.
 *
 * @param storedHash - The value stored in `User.passwordHash`.
 * @returns `true` when the hash should be replaced with a fresh `hashPassword` result.
 */
export function needsRehash(storedHash: string): boolean {
  if (!/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    return true;
  }

  try {
    return bcrypt.getRounds(storedHash) !== BCRYPT_COST;
  } catch {
    return true;
  }
}
