import "server-only";
import type { z } from "zod";
import { prisma } from "@/shared/database";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
  getMarketplaceCommissionPercent,
} from "@/modules/billing/domain/billing";
import type { directoryProfileSchema } from "@/modules/directory/domain/directory-utils";
import { canPublishToDirectory } from "@/modules/directory/domain/crp-validation";
import { isStripeConnectReady } from "@/modules/billing/domain/stripe-connect-utils";
import {
  hasAcceptedLatestVitrineTerms,
  resolveNextDirectoryListedAt,
  VITRINE_COMMISSION_TERMS_VERSION,
} from "@/modules/directory/domain/vitrine-commission";

export type ValidatedDirectoryProfile = z.output<typeof directoryProfileSchema>;

/**
 * Saves a professional's public directory profile after the entry point validated the input.
 * Returns the booking slug so the caller can revalidate the public page.
 */
export async function updateDirectoryProfileForUser(params: {
  userId: string;
  isAdmin: boolean;
  data: ValidatedDirectoryProfile;
}): Promise<{ result: ActionResult; bookingSlug: string | null }> {
  const { userId, isAdmin, data } = params;

  const existing = await prisma.clinicScheduleConfig.findUnique({
    where: { userId },
    select: {
      bookingSlug: true,
      bookingEnabled: true,
      directoryListedAt: true,
      commissionOptIn: true,
      commissionTermsVersion: true,
      crpCode: true,
      crpDocumentData: true,
      crpVerificationStatus: true,
      stripeConnectAccountId: true,
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      user: {
        select: {
          subscription: {
            select: { plan: true, status: true, currentPeriodEnd: true },
          },
        },
      },
    },
  });

  if (data.directoryListed) {
    if (!data.commissionOptIn) {
      return {
        result: {
          success: false,
          message:
            "Para publicar seu perfil na Vitrine de Psicólogos, é obrigatório aceitar os termos de comissão da Vitrine.",
        },
        bookingSlug: null,
      };
    }

    const alreadyAcceptedLatest = hasAcceptedLatestVitrineTerms(existing?.commissionTermsVersion);
    const acceptedInRequest = data.commissionTermsAccepted === true;
    if (data.commissionTermsAccepted === false || (!acceptedInRequest && !alreadyAcceptedLatest)) {
      return {
        result: {
          success: false,
          message:
            "Leia e marque o aceite obrigatório com todas as regras da Vitrine antes de salvar.",
        },
        bookingSlug: null,
      };
    }

    if (!isStripeConnectReady(existing)) {
      return {
        result: {
          success: false,
          message:
            "Conecte e conclua sua conta bancária (Stripe Connect) antes de publicar na Vitrine.",
        },
        bookingSlug: null,
      };
    }
  }

  if (data.directoryListed) {
    if (isAdmin) {
      if (!existing?.bookingEnabled || !existing?.bookingSlug) {
        return {
          result: {
            success: false,
            message:
              "Ative seu link de agendamento online em Fiscal & Link antes de publicar na Vitrine.",
          },
          bookingSlug: null,
        };
      }
    } else {
      const eligibility = canPublishToDirectory({
        bookingEnabled: Boolean(existing?.bookingEnabled),
        bookingSlug: existing?.bookingSlug ?? null,
        crpCode: existing?.crpCode ?? null,
        hasCrpDocument: Boolean(existing?.crpDocumentData),
        crpVerificationStatus: existing?.crpVerificationStatus ?? "UNSUBMITTED",
      });

      if (!eligibility.allowed) {
        return {
          result: { success: false, message: eligibility.reason },
          bookingSlug: null,
        };
      }
    }
  }

  const nextDirectoryListedAt = resolveNextDirectoryListedAt(
    existing?.directoryListedAt,
    data.directoryListed,
  );

  const effectiveCommissionOptIn = data.directoryListed ? data.commissionOptIn : false;

  const isNewCommissionAcceptance =
    effectiveCommissionOptIn &&
    (!existing?.commissionOptIn ||
      (data.commissionTermsAccepted === true &&
        !hasAcceptedLatestVitrineTerms(existing?.commissionTermsVersion)));
  let acceptanceAudit:
    | {
        commissionAcceptedPercent: number;
        commissionAcceptedAt: Date;
        commissionTermsVersion: string;
      }
    | undefined;

  if (isNewCommissionAcceptance) {
    const subscription = isAdmin
      ? null
      : existing
        ? (existing.user?.subscription ?? null)
        : await prisma.subscription.findUnique({
            where: { userId },
            select: { plan: true, status: true, currentPeriodEnd: true },
          });
    const effectiveCommissionPercent = isAdmin
      ? ULTRA_MARKETPLACE_COMMISSION_PERCENT
      : getMarketplaceCommissionPercent(subscription);
    acceptanceAudit = {
      commissionAcceptedPercent: effectiveCommissionPercent,
      commissionAcceptedAt: new Date(),
      commissionTermsVersion: VITRINE_COMMISSION_TERMS_VERSION,
    };
  }

  const updated = await prisma.clinicScheduleConfig.upsert({
    where: { userId },
    create: {
      userId,
      directoryListed: data.directoryListed,
      directoryListedAt: nextDirectoryListedAt,
      commissionOptIn: effectiveCommissionOptIn,
      ...(acceptanceAudit ?? {}),
      acceptingNewPatients: data.acceptingNewPatients,
      specialties: data.specialties,
      approach: data.approach || null,
      modality: data.modality,
      city: data.city || null,
      state: data.state || null,
    },
    update: {
      directoryListed: data.directoryListed,
      ...(data.directoryListed && !existing?.directoryListedAt
        ? { directoryListedAt: nextDirectoryListedAt }
        : {}),
      commissionOptIn: effectiveCommissionOptIn,
      ...(acceptanceAudit ?? {}),
      acceptingNewPatients: data.acceptingNewPatients,
      specialties: data.specialties,
      approach: data.approach || null,
      modality: data.modality,
      city: data.city || null,
      state: data.state || null,
    },
    select: { bookingSlug: true },
  });

  return {
    result: {
      success: true,
      message: data.directoryListed
        ? "Perfil salvo e publicado na Vitrine de Psicólogos!"
        : "Suas preferências de divulgação foram salvas.",
    },
    bookingSlug: updated.bookingSlug ?? null,
  };
}
