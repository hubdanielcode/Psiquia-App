"use server";

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { AuthError } from "next-auth";
import { prisma } from "@/lib/prisma";
import { signIn, signOut, isGoogleAuthConfigured } from "@/auth";
import {
  confirmPasswordResetSchema,
  requestPasswordResetSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validations";
import {
  getFriendlyErrorMessage,
  isNextRedirectError,
} from "@/lib/friendly-errors";
import {
  checkRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
} from "@/lib/rate-limit";
import { sendPasswordResetEmail } from "@/lib/email";
import { getAppBaseUrl } from "@/lib/stripe";

export interface ActionResult<T = undefined> {
  success: boolean;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
  data?: T;
}

export async function signInWithCredentialsAction(input: {
  email: string;
  password: string;
}): Promise<ActionResult> {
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
  const rate = checkRateLimit(`auth:signin:${ip}:${parsed.data.email}`, {
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    });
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
    console.error("signInWithCredentialsAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não conseguimos concluir seu login agora. Tente novamente em alguns instantes."
      ),
    };
  }
}

export async function signUpAction(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Corrija os campos destacados antes de continuar.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { name, email, password } = parsed.data;

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = checkRateLimit(`auth:signup:${ip}`, {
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

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
      },
    });

    await signIn("credentials", {
      email,
      password,
      redirect: false,
    });

    return {
      success: true,
      message: "Conta criada com sucesso! Redirecionando...",
    };
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    console.error("signUpAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível criar sua conta agora. Tente novamente em alguns instantes."
      ),
    };
  }
}

export async function signInWithGoogleAction(): Promise<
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
    const redirectUrl = await signIn("google", {
      redirectTo: "/dashboard",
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
    console.error("signInWithGoogleAction error:", error);
    return {
      success: false,
      message:
        "Não foi possível iniciar o login com Google agora. Tente abrir no Chrome/Safari ou entre com e-mail e senha.",
    };
  }
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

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
  const rate = checkRateLimit(`auth:reset:${ip}:${email}`, {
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
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return {
        success: true,
        message:
          "Se existir uma conta com este e-mail, geramos um link de redefinição válido por 1 hora.",
      };
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.passwordResetToken.create({
      data: {
        email,
        tokenHash,
        expiresAt,
      },
    });

    const baseUrl = getAppBaseUrl();
    const resetUrl = `${baseUrl}/recover-password?token=${rawToken}`;

    const emailResult = await sendPasswordResetEmail({
      to: email,
      recipientName: user.name,
      resetUrl,
    });

    if (process.env.NODE_ENV === "production" && !emailResult.sent && emailResult.errorMessage) {
      console.error("[auth] Password reset email delivery issue:", emailResult.errorMessage);
    }

    return {
      success: true,
      message: emailResult.sent
        ? "Enviamos o link de redefinição para o seu e-mail! Ele expira em 1 hora."
        : "Link de redefinição gerado com sucesso! Ele expira em 1 hora.",
      data:
        process.env.NODE_ENV !== "production" && !emailResult.sent
          ? { devResetUrl: `/recover-password?token=${rawToken}` }
          : undefined,
    };
  } catch (error) {
    console.error("requestPasswordResetAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não foi possível gerar o link de recuperação agora. Tente novamente em alguns instantes."
      ),
    };
  }
}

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

  const tokenHash = crypto
    .createHash("sha256")
    .update(parsed.data.token)
    .digest("hex");

  try {
    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (
      !resetRecord ||
      resetRecord.usedAt !== null ||
      resetRecord.expiresAt < new Date()
    ) {
      return {
        success: false,
        message: "Este link de recuperação é inválido ou já expirou.",
      };
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);

    await prisma.$transaction([
      prisma.user.update({
        where: { email: resetRecord.email },
        data: { passwordHash },
      }),
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return {
      success: true,
      message: "Senha redefinida com sucesso! Você já pode entrar.",
    };
  } catch (error) {
    console.error("resetPasswordAction error:", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(
        error,
        "Não conseguimos atualizar sua senha agora. Solicite um novo link e tente novamente."
      ),
    };
  }
}
