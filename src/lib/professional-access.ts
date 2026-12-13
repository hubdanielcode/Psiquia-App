import { isValidCrpCode } from "./crp-validation";

export const ACCOUNT_ROLES = ["PATIENT", "PROFESSIONAL"] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export interface ProfessionalAccessInput {
  role: string | null | undefined;
  crpCode?: string | null;
  professionalRegistry?: string | null;
}

/**
 * Normalizes a persisted account role into `"PATIENT"` or `"PROFESSIONAL"`.
 */
export function normalizeAccountRole(raw: string | null | undefined): AccountRole {
  return raw?.trim().toUpperCase() === "PROFESSIONAL" ? "PROFESSIONAL" : "PATIENT";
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
 * Requires both `role === "PROFESSIONAL"` and a valid CRP code.
 */
export function canAccessProfessionalWorkspace(input: ProfessionalAccessInput | null | undefined): boolean {
  if (!input) return false;
  return normalizeAccountRole(input.role) === "PROFESSIONAL" && hasValidProfessionalCrp(input);
}
