import { prisma } from "@/shared/database/prisma";
import { hashPassword } from "@/modules/authentication/infrastructure/password";
import { generateSecureToken, hashToken } from "@/modules/authentication/infrastructure/credential-tokens";
import { sendEmailVerificationEmail } from "@/shared/notifications/email";
import { getAppBaseUrl } from "@/shared/config/app-url";
import { logSafeError } from "@/shared/observability/log-safe-error";
import { formatCrpRegistryLabel, type CrpDocumentMimeType } from "@/modules/directory/domain/crp-validation";
import { runDualCrpDocumentAiCheck } from "@/modules/directory/infrastructure/crp-ai-check";
import { isCrpAi1Enabled } from "@/shared/config/ai/gemini";
import { isCrpAi2Enabled } from "@/shared/config/ai/anthropic";
import type { PublicSignUpRole } from "@/modules/authentication/domain/professional-access";
import type { ActionResult } from "@/shared/contracts/action-result";

const CRP_AI_TIMEOUT_MS = 25_000;

export async function issueEmailVerificationToken(
  email: string,
  recipientName?: string | null
): Promise<{ sent: boolean; devVerifyUrl?: string }> {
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

export interface RegisterUserAccountInput {
  role: PublicSignUpRole;
  name: string;
  cleanedCpf: string;
  phone: string;
  email: string;
  password: string;
  normalizedCrp: string | null;
  crpDocData: string | null;
  crpDocName: string | null;
  crpDocMimeType: CrpDocumentMimeType | null;
  identityDocData: string | null;
  identityDocName: string | null;
  identityDocMimeType: CrpDocumentMimeType | null;
}

export async function registerUserAccount(
  input: RegisterUserAccountInput
): Promise<ActionResult<{ role: PublicSignUpRole; requiresEmailVerification: boolean; devVerifyUrl?: string }>> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    return {
      success: false,
      message: "Já existe uma conta cadastrada com este e-mail.",
      fieldErrors: { email: ["Este e-mail já está em uso."] },
    };
  }

  const passwordHash = await hashPassword(input.password);
  const isProfessional =
    input.role === "PROFESSIONAL" &&
    Boolean(input.normalizedCrp) &&
    Boolean(input.cleanedCpf) &&
    Boolean(input.crpDocData) &&
    Boolean(input.crpDocMimeType) &&
    Boolean(input.identityDocData) &&
    Boolean(input.identityDocMimeType);

  const createdUser = await prisma.user.create({
    data: {
      name: input.name,
      cpf: input.cleanedCpf,
      phone: input.phone,
      email: input.email,
      passwordHash,
      role: input.role,
      ...(isProfessional
        ? {
            scheduleConfig: {
              create: {
                crpCode: input.normalizedCrp!,
                professionalRegistry: formatCrpRegistryLabel(input.normalizedCrp!),
                professionalCpf: input.cleanedCpf,
                crpDocumentData: input.crpDocData!,
                crpDocumentName: input.crpDocName,
                crpDocumentMimeType: input.crpDocMimeType!,
                identityDocumentData: input.identityDocData!,
                identityDocumentName: input.identityDocName,
                identityDocumentMimeType: input.identityDocMimeType!,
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

  if (
    input.role === "PROFESSIONAL" &&
    createdUser.scheduleConfig?.id &&
    input.normalizedCrp &&
    input.crpDocData &&
    input.crpDocMimeType &&
    (isCrpAi1Enabled() || isCrpAi2Enabled())
  ) {
    let aiTimeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const dualCheck = await Promise.race([
        runDualCrpDocumentAiCheck({
          userId: createdUser.id,
          crpDocumentDataUrl: input.crpDocData,
          crpMimeType: input.crpDocMimeType,
          identityDocumentDataUrl: input.identityDocData,
          identityMimeType: input.identityDocMimeType,
          submittedCrpCode: input.normalizedCrp,
          accountName: input.name,
        }),
        new Promise<null>((resolve) => {
          aiTimeoutId = setTimeout(() => resolve(null), CRP_AI_TIMEOUT_MS);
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

  const verification = await issueEmailVerificationToken(input.email, input.name);

  return {
    success: true,
    message: "Conta criada! Confirme seu e-mail pelo link enviado antes de entrar.",
    data: {
      role: input.role,
      requiresEmailVerification: true,
      devVerifyUrl: verification.devVerifyUrl,
    },
  };
}

export async function resendEmailVerificationForEmail(
  email: string
): Promise<ActionResult<{ devVerifyUrl?: string }>> {
  const genericMessage =
    "Se esta conta existir e ainda não estiver confirmada, enviamos um novo link de confirmação para o seu e-mail.";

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
}

export async function verifyEmailByToken(token: string): Promise<ActionResult> {
  const tokenHash = hashToken(token);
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
}
