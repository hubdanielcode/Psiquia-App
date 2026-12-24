import { isValidCrpCode } from "@/modules/directory/domain/crp-validation";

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
 * Fail-closed allowlist: only `"VERIFIED"` (case-insensitive) grants workspace access.
 * `UNSUBMITTED`, `SUBMITTED`, `REJECTED`, `null`, `undefined`, empty, and unknown values
 * are all treated as unverified.
 */
export function isCrpVerifiedForWorkspace(status: string | null | undefined): boolean {
  return status?.trim().toUpperCase() === "VERIFIED";
}

/**
 * Determines whether a user is allowed to access the professional clinic workspace
 * (`/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao`, `/planos`).
 *
 * Admins always have access (even without a CRP) scoped to their own account.
 * Regular professionals need `role === "PROFESSIONAL"`, a syntactically valid CRP **and** a
 * verified CRP (`crpVerificationStatus === "VERIFIED"`).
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

/**
 * Determines whether a user may call `submitCrpVerificationAction` for their own account.
 *
 * Allowed strictly for:
 * - Admins,
 * - Already-verified professionals (updating CRP on `/divulgacao`),
 * - Professionals whose CRP was `REJECTED` (resubmitting documents for moderation).
 *
 * Denied for `PATIENT`, `UNSUBMITTED` (must go through `/ativar-psicologo` with CPF + RG/CNH),
 * and `SUBMITTED` (already under review).
 */
export function canSubmitCrpVerification(input: ProfessionalAccessInput | null | undefined): boolean {
  if (!input) return false;
  if (isAdminAccount(input)) return true;
  if (canAccessProfessionalWorkspace(input)) return true;
  return explainProfessionalWorkspaceDenial(input) === "CRP_REJECTED";
}

export type ProfessionalWorkspaceDenial =
  | "NOT_AUTHENTICATED"
  | "NOT_A_PROFESSIONAL"
  | "CRP_UNSUBMITTED"
  | "CRP_PENDING"
  | "CRP_REJECTED";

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
  if (status === "VERIFIED") return null;
  if (status === "SUBMITTED") return "CRP_PENDING";
  if (status === "REJECTED") return "CRP_REJECTED";
  return "CRP_UNSUBMITTED";
}

export type GuardedProfessionalRoute = "/painel" | "/crp-em-analise" | "/ativar-psicologo";

/**
 * Computes the single-hop redirect destination (or `null` when the page should render)
 * for `/painel`, `/crp-em-analise`, and `/ativar-psicologo`, guaranteeing a loop-free DAG.
 */
export function resolveProfessionalRouteRedirect(
  route: GuardedProfessionalRoute,
  input: ProfessionalAccessInput | null | undefined,
): string | null {
  const denial = explainProfessionalWorkspaceDenial(input);

  if (route === "/painel") {
    if (denial === null) return null;
    if (denial === "NOT_AUTHENTICATED") return "/entrar?modo=entrar&sessao=invalida";
    if (denial === "NOT_A_PROFESSIONAL") return "/consultas";
    if (denial === "CRP_UNSUBMITTED") return "/ativar-psicologo";
    if (denial === "CRP_REJECTED") return "/crp-em-analise?estado=rejeitado";
    return "/crp-em-analise";
  }

  if (route === "/crp-em-analise") {
    if (denial === "NOT_AUTHENTICATED") return "/entrar?modo=entrar&sessao=invalida";
    if (denial === null) return "/painel";
    if (denial === "NOT_A_PROFESSIONAL") return "/consultas";
    if (denial === "CRP_UNSUBMITTED") return "/ativar-psicologo";
    return null;
  }

  // `/ativar-psicologo`
  if (denial === "NOT_AUTHENTICATED") return "/entrar?modo=cadastro";
  if (denial === null) return "/painel";
  if (denial === "CRP_PENDING") return "/crp-em-analise";
  if (denial === "CRP_REJECTED") return "/crp-em-analise?estado=rejeitado";
  return null;
}
