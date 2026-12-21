"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { AuthError } from "next-auth";
import { prisma } from "@/lib/prisma";
import { signIn, signOut, isGoogleAuthConfigured } from "@/auth";
import { SESSION_COOKIE_NAME, SESSION_COOKIE_NAME_ALT } from "@/lib/auth-cookies";
import {
  confirmPasswordResetSchema,
  professionalRegistrationSchema,
  requestPasswordResetSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validations";
import {
  getFriendlyErrorMessage,
  isNextRedirectError,
} from "@/lib/friendly-errors";
import {
  checkDistributedRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
} from "@/lib/rate-limit";
import { sendEmailVerificationEmail, sendPasswordResetEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/stripe";
import { comparePassword, hashPassword } from "@/lib/password";
import { generateSecureToken, hasCredentialTokenShape, hashToken } from "@/lib/credential-tokens";
import { logSafeError } from "@/lib/log-safe-error";
import { normalizeSafeNextPath } from "@/lib/auth-utils";
import {
  formatCrpRegistryLabel,
  validateProfessionalIdentityDocuments,
  type CrpDocumentMimeType,
} from "@/lib/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/lib/crp-ai-check";
import { isCrpAi1Enabled } from "@/lib/gemini-env";
import { isCrpAi2Enabled } from "@/lib/anthropic-env";
import { parsePublicSignUpRole, type PublicSignUpRole } from "@/lib/professional-access";

export interface ActionResult<T = undefined> {
  success: boolean;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
  data?: T;
}

/**
 * Signs in with e-mail and password, returning generic messages for every auth failure.
 *
 * @param input - The e-mail and password submitted by the form.
 * @returns A PT-BR success or failure message.
 */
async function issueEmailVerificationToken(email: string, recipientName?: string | null): Promise<{
  sent: boolean;
  devVerifyUrl?: string;
}> {
  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await prisma.emailVerificationToken.create({
    data: {
      email,
      tokenHash,
      expiresAt,
    },
  });

  const verifyUrl = `${getAppBaseUrl()}/verificar-email?token=${encodeURIComponent(rawToken)}`;
  const mailResult = await sendEmailVerificationEmail({
    to: email,
    recipientName,
    verifyUrl,
  });

  return {
    sent: mailResult.sent,
    devVerifyUrl: !mailResult.sent && process.env.NODE_ENV !== "production" ? verifyUrl : undefined,
  };
}

function readSessionCookieValue(cookieStore: {
  get(name: string): { value: string } | undefined;
}): string | null {
  const candidates = [
    SESSION_COOKIE_NAME,
    SESSION_COOKIE_NAME_ALT,
    `${SESSION_COOKIE_NAME}.0`,
    `${SESSION_COOKIE_NAME_ALT}.0`,
  ];
  for (const name of candidates) {
    const value = cookieStore.get(name)?.value?.trim();
    if (value) {
      return value;
    }
  }
  return null;
}

function isSignInErrorReturn(result: unknown): boolean {
  if (typeof result === "string") {
    const trimmed = result.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed, "https://psiquia.invalid");
      if (parsed.searchParams.has("error")) return true;
      if (parsed.pathname.includes("/api/auth/callback/credentials")) return true;
    } catch {
      if (/[?&]error=/.test(trimmed)) return true;
    }
    return false;
  }
  if (result && typeof result === "object" && "error" in result) {
    return Boolean((result as { error?: unknown }).error);
  }
  return false;
}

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
    const existing = await prisma.user.findUnique({
      where: { email: parsed.data.email },
      select: { passwordHash: true, emailVerified: true },
    });
    if (existing?.passwordHash && !existing.emailVerified) {
      const passwordMatches = await comparePassword(parsed.data.password, existing.passwordHash);
      if (passwordMatches) {
        return {
          success: false,
          message: "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada ou reenvie o link abaixo.",
          data: { needsEmailVerification: true, email: parsed.data.email },
        };
      }
      // Avoid running bcrypt a second time inside NextAuth authorize() when password already failed.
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
 * Creates an account with a hashed password and then starts a session.
 *
 * @param input - The name, e-mail, and matching password fields.
 * @returns A PT-BR success or failure message.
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
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return {
        success: false,
        message: "Já existe uma conta cadastrada com este e-mail.",
        fieldErrors: { email: ["Este e-mail já está em uso."] },
      };
    }

    const passwordHash = await hashPassword(password);
    const createdUser = await prisma.user.create({
      data: {
        name,
        cpf: cleanedCpf,
        phone,
        email,
        passwordHash,
        role,
        ...(role === "PROFESSIONAL" && normalizedCrp && cleanedCpf && crpDocData && crpDocMimeType && identityDocData && identityDocMimeType
          ? {
              scheduleConfig: {
                create: {
                  crpCode: normalizedCrp,
                  professionalRegistry: formatCrpRegistryLabel(normalizedCrp),
                  professionalCpf: cleanedCpf,
                  crpDocumentData: crpDocData,
                  crpDocumentName: crpDocName,
                  crpDocumentMimeType: crpDocMimeType,
                  identityDocumentData: identityDocData,
                  identityDocumentName: identityDocName,
                  identityDocumentMimeType: identityDocMimeType,
                  crpVerificationStatus: "SUBMITTED",
                  crpAiCheckStatus: isCrpAi1Enabled() ? "SKIPPED" : "DISABLED",
                  crpAiCheckSummary: isCrpAi1Enabled()
                    ? "Validação por IA 1 (Gemini) em processamento ou aguardando reexecução."
                    : "IA 1 desativada temporariamente (CRP_AI1_ENABLED=false). Conferência manual dos documentos e do CFP obrigatória.",
                  crpAiCheck1Model: null,
                  crpAiCheck2Status: isCrpAi2Enabled() ? "SKIPPED" : "DISABLED",
                  crpAiCheck2Summary: isCrpAi2Enabled()
                    ? "Perícia por IA 2 (Claude) em processamento ou aguardando reexecução."
                    : "IA 2 desativada temporariamente (CRP_AI2_ENABLED=false). Conferência manual no CFP continua obrigatória.",
                  crpAiCheck2Model: null,
                  crpAiConsensusStatus: !isCrpAi1Enabled() && !isCrpAi2Enabled() ? "NO_AI" : "PENDING",
                  cfpCheckStatus: null,
                  cfpNameMatches: null,
                  cfpDocumentsChecked: null,
                  cfpCheckedAt: null,
                  cfpCheckedByUserId: null,
                  crpSubmittedAt: new Date(),
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        scheduleConfig: { select: { id: true } },
      },
    });

    if (role === "PROFESSIONAL" && createdUser.scheduleConfig?.id && normalizedCrp && crpDocData && crpDocMimeType) {
      if (isCrpAi1Enabled() || isCrpAi2Enabled()) {
        let aiTimeoutId: ReturnType<typeof setTimeout> | undefined;
        try {
          const dualCheck = await Promise.race([
            runDualCrpDocumentAiCheck({
              userId: createdUser.id,
              crpDocumentDataUrl: crpDocData,
              crpMimeType: crpDocMimeType,
              identityDocumentDataUrl: identityDocData,
              identityMimeType: identityDocMimeType,
              submittedCrpCode: normalizedCrp,
              accountName: name,
            }),
            new Promise<null>((resolve) => {
              aiTimeoutId = setTimeout(() => resolve(null), 25_000);
            }),
          ]);
          if (dualCheck) {
            await prisma.clinicScheduleConfig.update({
              where: { id: createdUser.scheduleConfig.id },
              data: {
                crpAiCheckStatus: dualCheck.ai1.status,
                crpAiCheckSummary: dualCheck.ai1.summary,
                crpAiCheck1Model: dualCheck.ai1.model ?? null,
                crpAiCheck2Status: dualCheck.ai2.status,
                crpAiCheck2Summary: dualCheck.ai2.summary,
                crpAiCheck2Model: dualCheck.ai2.model ?? null,
                crpAiConsensusStatus: dualCheck.consensus,
              },
            });
          } else {
            await prisma.clinicScheduleConfig.update({
              where: { id: createdUser.scheduleConfig.id },
              data: {
                crpAiConsensusStatus: "FAILED",
              },
            });
          }
        } catch (aiError) {
          logSafeError("signUpAction.crpAiPreCheck", aiError);
        } finally {
          if (aiTimeoutId !== undefined) {
            clearTimeout(aiTimeoutId);
          }
        }
      }
      revalidatePath("/admin");
      revalidatePath("/admin/crp");
    }

    const verification = await issueEmailVerificationToken(email, name);

    return {
      success: true,
      message: "Conta criada! Confirme seu e-mail pelo link enviado antes de entrar.",
      data: {
        role,
        requiresEmailVerification: true,
        devVerifyUrl: verification.devVerifyUrl,
      },
    };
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
 *
 * @returns The Google consent URL on success, or a PT-BR failure message.
 */
export async function signInWithGoogleAction(nextPath?: string): Promise<
  ActionResult<{ url: string }>
> {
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
 *
 * @param input - The e-mail address submitted by the form.
 * @returns A generic success message, plus a development-only reset URL when e-mail is not configured.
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
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return {
        success: true,
        message:
          "Se existir uma conta com este e-mail, enviaremos um link de redefinição válido por 1 hora.",
      };
    }

    const rawToken = generateSecureToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await prisma.passwordResetToken.create({
      data: {
        email,
        tokenHash,
        expiresAt,
      },
    });

    const baseUrl = getAppBaseUrl();
    const resetUrl = `${baseUrl}/recuperar-senha?token=${rawToken}`;

    const emailResult = await sendPasswordResetEmail({
      to: email,
      recipientName: user.name,
      resetUrl,
    });

    if (process.env.NODE_ENV === "production" && !emailResult.sent) {
      // The provider message can embed the recipient address, so only the fixed context is logged.
      console.error("[auth] Password reset email delivery failed");
    }

    return {
      success: true,
      message:
        "Se existir uma conta com este e-mail, enviaremos um link de redefinição válido por 1 hora.",
      data:
        process.env.NODE_ENV !== "production" && !emailResult.sent
          ? { devResetUrl: `/recuperar-senha?token=${rawToken}` }
          : undefined,
    };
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
 *
 * @param input - The reset token and the new password pair.
 * @returns A PT-BR success or failure message.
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

  const tokenHash = hashToken(parsed.data.token);

  try {
    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    const now = new Date();
    if (
      !resetRecord ||
      resetRecord.usedAt !== null ||
      resetRecord.expiresAt < now
    ) {
      return {
        success: false,
        message: "Este link de recuperação é inválido ou já expirou.",
      };
    }

    const passwordHash = await hashPassword(parsed.data.password);

    const consumed = await prisma.$transaction(async (tx) => {
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: resetRecord.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return false;

      // Invalidate any other outstanding reset links for the same account.
      await tx.passwordResetToken.updateMany({
        where: { email: resetRecord.email, usedAt: null, id: { not: resetRecord.id } },
        data: { usedAt: now },
      });

      await tx.user.update({
        where: { email: resetRecord.email },
        data: {
          passwordHash,
          // Invalidates every session issued before the password change.
          sessionVersion: { increment: 1 },
        },
      });
      return true;
    });

    if (!consumed) {
      return {
        success: false,
        message: "Este link de recuperação é inválido ou já expirou.",
      };
    }

    return {
      success: true,
      message: "Senha redefinida com sucesso! Você já pode entrar.",
    };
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

  const genericMessage =
    "Se esta conta existir e ainda não estiver confirmada, enviamos um novo link de confirmação para o seu e-mail.";

  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { name: true, emailVerified: true },
    });
    if (!user || user.emailVerified) {
      return { success: true, message: genericMessage };
    }

    const verification = await issueEmailVerificationToken(email, user.name);
    return {
      success: true,
      message: genericMessage,
      data: verification.devVerifyUrl ? { devVerifyUrl: verification.devVerifyUrl } : undefined,
    };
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

  const tokenHash = hashToken(token);

  try {
    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
    });

    const now = new Date();
    if (!record || record.usedAt !== null || record.expiresAt < now) {
      return {
        success: false,
        message: "Este link de confirmação é inválido ou já expirou. Solicite um novo link na tela de login.",
      };
    }

    const consumed = await prisma.$transaction(async (tx) => {
      const claimed = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return false;

      await tx.user.update({
        where: { email: record.email },
        data: { emailVerified: now },
      });
      return true;
    });

    if (!consumed) {
      return {
        success: false,
        message: "Este link de confirmação é inválido ou já expirou. Solicite um novo link na tela de login.",
      };
    }

    return {
      success: true,
      message: "Seu e-mail foi confirmado com sucesso! Agora você já pode entrar na sua conta.",
    };
  } catch (error) {
    logSafeError("verifyEmailTokenAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível confirmar seu e-mail agora."),
    };
  }
}
