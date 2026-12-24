import { prisma } from "@/shared/database/prisma";
import { hashPassword } from "@/modules/authentication/infrastructure/password";
import { generateSecureToken, hashToken } from "@/modules/authentication/infrastructure/credential-tokens";
import { sendPasswordResetEmail } from "@/shared/notifications/email";
import { getAppBaseUrl } from "@/shared/config/app-url";
import type { ActionResult } from "@/shared/contracts/action-result";

export async function createPasswordResetRequest(
  email: string
): Promise<ActionResult<{ devResetUrl?: string }>> {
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
}

export async function confirmPasswordReset(
  token: string,
  newPassword: string
): Promise<ActionResult> {
  const tokenHash = hashToken(token);

  const resetRecord = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
  });

  const now = new Date();
  if (!resetRecord || resetRecord.usedAt !== null || resetRecord.expiresAt < now) {
    return {
      success: false,
      message: "Este link de recuperação é inválido ou já expirou.",
    };
  }

  const passwordHash = await hashPassword(newPassword);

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
}
