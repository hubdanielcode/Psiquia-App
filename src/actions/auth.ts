"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { AuthError } from "next-auth";
import { signIn, signOut, isGoogleAuthConfigured } from "@/auth";
import { confirmPasswordResetSchema, professionalRegistrationSchema, requestPasswordResetSchema, signInSchema, signUpSchema } from "@/modules/authentication/presentation/schemas/auth.schema";
import { getFriendlyErrorMessage, isNextRedirectError } from "@/shared/errors/friendly-errors";
import {
  checkDistributedRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
} from "@/shared/security/rate-limit";
import type { ActionResult } from "@/shared/contracts/action-result";
import { hasCredentialTokenShape } from "@/modules/authentication/infrastructure/credential-tokens";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { normalizeSafeNextPath } from "@/modules/authentication/application/auth-utils";
import {
  validateProfessionalIdentityDocuments,
  type CrpDocumentMimeType,
} from "@/modules/directory/domain/crp-validation";
import { parsePublicSignUpRole, type PublicSignUpRole } from "@/modules/authentication/domain/professional-access";
import {
  checkCredentialsBeforeSignIn,
  isSignInErrorReturn,
  readSessionCookieValue,
} from "@/modules/authentication/application/auth-signin.application";
import {
  registerUserAccount,
  resendEmailVerificationForEmail,
  verifyEmailByToken,
} from "@/modules/authentication/application/auth-signup.application";
import {
  confirmPasswordReset,
  createPasswordResetRequest,
} from "@/modules/authentication/application/auth-password-reset.application";

export type { ActionResult };

/**
 * Signs in with e-mail and password, returning generic messages for every auth failure.
 */
export async function signInWithCredentialsAction(input: {
  email: string;
  password: string;
}): Promise<ActionResult<{ needsEmailVerification?: boolean; email?: string }>> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os campos informados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const [ipRate, emailRate] = await Promise.all([
    checkDistributedRateLimit(`auth:signin:${ip}:${parsed.data.email}`, {
      limit: 10,
      windowMs: 15 * 60_000,
    }),
    checkDistributedRateLimit(`auth:signin:email:${parsed.data.email}`, {
      limit: 15,
      windowMs: 15 * 60_000,
    }),
  ]);
  if (!ipRate.allowed || !emailRate.allowed) {
    const retry = Math.max(ipRate.retryAfterSeconds, emailRate.retryAfterSeconds);
    return {
      success: false,
      message: formatRateLimitMessage(retry),
    };
  }

  try {
    const precheck = await checkCredentialsBeforeSignIn(parsed.data.email, parsed.data.password);
    if (precheck.status === "needs_email_verification") {
      return {
        success: false,
        message:
          "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada ou reenvie o link abaixo.",
        data: { needsEmailVerification: true, email: precheck.email },
      };
    }
    if (precheck.status === "invalid_credentials") {
      return {
        success: false,
        message: "E-mail ou senha incorretos. Confira seus dados e tente novamente.",
      };
    }

    const cookieStoreBefore = await cookies();
    const previousSessionCookie = readSessionCookieValue(cookieStoreBefore);

    const signInResult: unknown = await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    });

    const cookieStoreAfter = await cookies();
    const nextSessionCookie = readSessionCookieValue(cookieStoreAfter);

    if (
      !nextSessionCookie ||
      nextSessionCookie === previousSessionCookie ||
      isSignInErrorReturn(signInResult)
    ) {
      console.error("[auth] signInWithCredentialsAction completed without a new session cookie");
      return {
        success: false,
        message: "Não foi possível entrar na sua conta agora. Tente novamente em instantes.",
      };
    }

    return { success: true, message: "Login realizado com sucesso!" };
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") {
        return {
          success: false,
          message: "E-mail ou senha incorretos. Confira seus dados e tente novamente.",
        };
      }
      return {
        success: false,
        message: "Não foi possível entrar na sua conta agora. Tente novamente em instantes.",
      };
    }
    logSafeError("signInWithCredentialsAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não conseguimos concluir seu login agora. Tente novamente em alguns instantes."
      ),
    };
  }
}

/**
 * Creates an account with a hashed password and sends an e-mail verification link.
 */
export async function signUpAction(input: {
  name: string;
  cpf: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  accountType?: PublicSignUpRole;
  crpCode?: string | null;
  crpDocumentDataUrl?: string | null;
  crpDocumentName?: string | null;
  identityDocumentDataUrl?: string | null;
  identityDocumentName?: string | null;
}): Promise<ActionResult<{ role: PublicSignUpRole; requiresEmailVerification: boolean; devVerifyUrl?: string }>> {
  const role = parsePublicSignUpRole(input.accountType);
  if (!role) {
    return {
      success: false,
      message: "Tipo de conta inválido.",
      fieldErrors: { accountType: ["Selecione Paciente ou Psicólogo."] },
    };
  }

  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Corrija os campos destacados antes de continuar.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { name, cpf: cleanedCpf, phone, email, password } = parsed.data;
  let normalizedCrp: string | null = null;
  let crpDocData: string | null = null;
  let crpDocName: string | null = null;
  let crpDocMimeType: CrpDocumentMimeType | null = null;
  let identityDocData: string | null = null;
  let identityDocName: string | null = null;
  let identityDocMimeType: CrpDocumentMimeType | null = null;

  if (role === "PROFESSIONAL") {
    const profParsed = professionalRegistrationSchema.safeParse({
      crpCode: input.crpCode ?? "",
      cpf: cleanedCpf,
    });
    if (!profParsed.success) {
      const profFieldErrors = profParsed.error.flatten().fieldErrors;
      const firstMsg =
        profFieldErrors.crpCode?.[0] ??
        profFieldErrors.cpf?.[0] ??
        "Informe um CRP e CPF válidos para criar uma conta de psicólogo.";
      return {
        success: false,
        message: firstMsg,
        fieldErrors: profFieldErrors,
      };
    }
    normalizedCrp = profParsed.data.crpCode;

    const docsCheck = validateProfessionalIdentityDocuments({
      crpDocumentDataUrl: input.crpDocumentDataUrl,
      crpDocumentName: input.crpDocumentName,
      identityDocumentDataUrl: input.identityDocumentDataUrl,
      identityDocumentName: input.identityDocumentName,
    });
    if (!docsCheck.valid) {
      return {
        success: false,
        message: docsCheck.message,
        fieldErrors: docsCheck.fieldErrors,
      };
    }

    crpDocData = docsCheck.crpDocumentData;
    crpDocName = docsCheck.crpDocumentName;
    crpDocMimeType = docsCheck.crpDocumentMimeType;
    identityDocData = docsCheck.identityDocumentData;
    identityDocName = docsCheck.identityDocumentName;
    identityDocMimeType = docsCheck.identityDocumentMimeType;
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`auth:signup:${ip}`, {
    limit: 6,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    const result = await registerUserAccount({
      role,
      name,
      cleanedCpf,
      phone,
      email,
      password,
      normalizedCrp,
      crpDocData,
      crpDocName,
      crpDocMimeType,
      identityDocData,
      identityDocName,
      identityDocMimeType,
    });

    if (result.success && role === "PROFESSIONAL") {
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
    }

    return result;
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    logSafeError("signUpAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar sua conta agora. Tente novamente em alguns instantes."
      ),
    };
  }
}

/**
 * Starts the Google OAuth flow and returns the provider URL for the client to open.
 */
export async function signInWithGoogleAction(nextPath?: string): Promise<ActionResult<{ url: string }>> {
  if (!isGoogleAuthConfigured()) {
    return {
      success: false,
      message:
        "O login com Google não está disponível no momento. Por favor, entre usando e-mail e senha.",
    };
  }

  try {
    const safeRedirect = normalizeSafeNextPath(nextPath, "/painel");
    const redirectUrl = await signIn("google", {
      redirectTo: safeRedirect,
      redirect: false,
    });

    if (typeof redirectUrl !== "string" || !redirectUrl.trim()) {
      return {
        success: false,
        message:
          "Não foi possível iniciar o login com Google agora. Tente novamente ou entre com e-mail e senha.",
      };
    }

    return {
      success: true,
      message: "Redirecionando para o Google...",
      data: { url: redirectUrl },
    };
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    logSafeError("signInWithGoogleAction", error);
    return {
      success: false,
      message:
        "Não foi possível iniciar o login com Google agora. Tente abrir no Chrome/Safari ou entre com e-mail e senha.",
    };
  }
}

/**
 * Ends the current session and redirects to the landing page.
 */
export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

/**
 * Starts a password reset without revealing whether the account exists.
 */
export async function requestPasswordResetAction(input: {
  email: string;
}): Promise<ActionResult<{ devResetUrl?: string }>> {
  const parsed = requestPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Informe um e-mail válido.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { email } = parsed.data;
  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const [ipRate, emailRate] = await Promise.all([
    checkDistributedRateLimit(`auth:reset:${ip}:${email}`, {
      limit: 5,
      windowMs: 15 * 60_000,
    }),
    checkDistributedRateLimit(`auth:reset:email:${email}`, {
      limit: 5,
      windowMs: 15 * 60_000,
    }),
  ]);
  if (!ipRate.allowed || !emailRate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(Math.max(ipRate.retryAfterSeconds, emailRate.retryAfterSeconds)),
    };
  }

  try {
    return await createPasswordResetRequest(email);
  } catch (error) {
    logSafeError("requestPasswordResetAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível gerar o link de recuperação agora. Tente novamente em alguns instantes."
      ),
    };
  }
}

/**
 * Consumes a single-use reset token, stores the new password hash, and revokes other sessions.
 */
export async function resetPasswordAction(input: {
  token: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionResult> {
  const parsed = confirmPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Revise os campos da nova senha.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`auth:reset-confirm:${ip}`, {
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  if (!hasCredentialTokenShape(parsed.data.token)) {
    return {
      success: false,
      message: "Este link de recuperação é inválido ou já expirou.",
    };
  }

  try {
    return await confirmPasswordReset(parsed.data.token, parsed.data.password);
  } catch (error) {
    logSafeError("resetPasswordAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não conseguimos atualizar sua senha agora. Solicite um novo link e tente novamente."
      ),
    };
  }
}

/**
 * Re-sends an email verification link for an unverified email/password account without leaking account existence.
 */
export async function resendEmailVerificationAction(input: {
  email: string;
}): Promise<ActionResult<{ devVerifyUrl?: string }>> {
  const parsed = requestPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Informe um e-mail válido.",
    };
  }

  const email = parsed.data.email;
  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`auth:verify-resend:${ip}:${email}`, {
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    return await resendEmailVerificationForEmail(email);
  } catch (error) {
    logSafeError("resendEmailVerificationAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível reenviar o e-mail de confirmação agora."),
    };
  }
}

/**
 * Validates a 24-hour email verification token and marks `User.emailVerified`.
 */
export async function verifyEmailTokenAction(token: string): Promise<ActionResult> {
  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`auth:verify-email:${ip}`, {
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  if (!hasCredentialTokenShape(token)) {
    return {
      success: false,
      message: "Este link de confirmação é inválido ou já expirou.",
    };
  }

  try {
    return await verifyEmailByToken(token);
  } catch (error) {
    logSafeError("verifyEmailTokenAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível confirmar seu e-mail agora."),
    };
  }
}
