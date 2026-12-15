import { isValidCrpCode } from "./crp-validation";

export const ACCOUNT_ROLES = ["PATIENT", "PROFESSIONAL", "ADMIN"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export interface ProfessionalAccessInput {
  role: string | null | undefined;
  isAdmin?: boolean;
  crpCode?: string | null;
  professionalRegistry?: string | null;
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
 * Determines whether a user is allowed to access the professional clinic workspace
 * (`/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao`, `/planos`).
 * Admins always have access (even without a CRP) scoped to their own account;
 * regular professionals require both `role === "PROFESSIONAL"` and a valid CRP code.
 */
export function canAccessProfessionalWorkspace(input: ProfessionalAccessInput | null | undefined): boolean {
  if (!input) return false;
  if (isAdminAccount(input)) return true;
  return normalizeAccountRole(input.role) === "PROFESSIONAL" && hasValidProfessionalCrp(input);
}
