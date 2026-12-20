import { isValidCrpCode } from "./crp-validation";

export const ACCOUNT_ROLES = ["PATIENT", "PROFESSIONAL", "ADMIN"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export const PUBLIC_SIGNUP_ROLES = ["PATIENT", "PROFESSIONAL"] as const;
export type PublicSignUpRole = (typeof PUBLIC_SIGNUP_ROLES)[number];

/**
 * Parses an untrusted public signup `accountType` value.
 * Only `"PATIENT"` (or `undefined`) and `"PROFESSIONAL"` are accepted; any other value
 * (including `"ADMIN"` in any case/whitespace or non-string types) returns `null`.
 */
export function parsePublicSignUpRole(raw: unknown): PublicSignUpRole | null {
  if (raw === undefined) return "PATIENT";
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (upper === "PATIENT") return "PATIENT";
  if (upper === "PROFESSIONAL") return "PROFESSIONAL";
  return null;
}

export interface ProfessionalAccessInput {
  role: string | null | undefined;
  isAdmin?: boolean;
  crpCode?: string | null;
  professionalRegistry?: string | null;
  /** CRP moderation state; a syntactically valid CRP that is still `SUBMITTED` is not enough. */
  crpVerificationStatus?: string | null;
}

/**
 * Normalizes a persisted account role into `"PATIENT"`, `"PROFESSIONAL"`, or `"ADMIN"`.
 */
export function normalizeAccountRole(raw: string | null | undefined): AccountRole {
  const upper = raw?.trim().toUpperCase();
  if (upper === "ADMIN") return "ADMIN";
  if (upper === "PROFESSIONAL") return "PROFESSIONAL";
  return "PATIENT";
}

/**
 * Reports whether an account has platform Admin privileges (via role or `ADMIN_EMAILS`).
 */
export function isAdminAccount(input: { role?: string | null; isAdmin?: boolean } | null | undefined): boolean {
  if (!input) return false;
  return Boolean(input.isAdmin) || normalizeAccountRole(input.role) === "ADMIN";
}

/**
 * Formats an account role into a PT-BR display tag (`Admin`, `Psicólogo`, or `Paciente`).
 */
export function formatAccountRoleLabel(role: string | null | undefined, isAdmin = false): string {
  if (isAdmin || normalizeAccountRole(role) === "ADMIN") return "Admin";
  if (normalizeAccountRole(role) === "PROFESSIONAL") return "Psicólogo";
  return "Paciente";
}

/**
 * Checks whether a clinic schedule configuration carries a valid Brazilian CRP registration.
 */
export function hasValidProfessionalCrp(config: {
  crpCode?: string | null;
  professionalRegistry?: string | null;
} | null | undefined): boolean {
  if (!config) return false;
  return isValidCrpCode(config.crpCode) || isValidCrpCode(config.professionalRegistry);
}

/**
 * Whether a professional's CRP passed moderation.
 *
 * `undefined`/`null` is treated as verified for backwards compatibility with callers that do
 * not select the column (and with accounts created before moderation existed). Only an explicit
 * `SUBMITTED` or `REJECTED` holds the account back.
 */
export function isCrpVerifiedForWorkspace(status: string | null | undefined): boolean {
  const normalized = status?.trim().toUpperCase();
  return normalized !== "SUBMITTED" && normalized !== "REJECTED";
}

/**
 * Determines whether a user is allowed to access the professional clinic workspace
 * (`/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao`, `/planos`).
 *
 * Admins always have access (even without a CRP) scoped to their own account.
 * Regular professionals need `role === "PROFESSIONAL"`, a syntactically valid CRP **and** a
 * CRP that is not still pending/rejected moderation — otherwise the workspace would open and
 * every single action inside it would be refused, which is worse than not opening at all.
 */
export function canAccessProfessionalWorkspace(input: ProfessionalAccessInput | null | undefined): boolean {
  if (!input) return false;
  if (isAdminAccount(input)) return true;
  return (
    normalizeAccountRole(input.role) === "PROFESSIONAL" &&
    hasValidProfessionalCrp(input) &&
    isCrpVerifiedForWorkspace(input.crpVerificationStatus)
  );
}

export type ProfessionalWorkspaceDenial = "NOT_AUTHENTICATED" | "NOT_A_PROFESSIONAL" | "CRP_PENDING" | "CRP_REJECTED";

/**
 * Explains why a workspace request is being refused, so the UI can show the right screen
 * instead of dumping the professional back on `/consultas` with no explanation.
 *
 * @param input - Role, admin flag, CRP code and CRP moderation state of the current user.
 * @returns `null` when access is allowed, otherwise the reason.
 */
export function explainProfessionalWorkspaceDenial(
  input: ProfessionalAccessInput | null | undefined
): ProfessionalWorkspaceDenial | null {
  if (!input) return "NOT_AUTHENTICATED";
  if (isAdminAccount(input)) return null;
  if (normalizeAccountRole(input.role) !== "PROFESSIONAL" || !hasValidProfessionalCrp(input)) {
    return "NOT_A_PROFESSIONAL";
  }
  const status = input.crpVerificationStatus?.trim().toUpperCase();
  if (status === "SUBMITTED") return "CRP_PENDING";
  if (status === "REJECTED") return "CRP_REJECTED";
  return null;
}
