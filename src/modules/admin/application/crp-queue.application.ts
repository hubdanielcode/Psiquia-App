import "server-only";
import { prisma } from "@/shared/database";
import {
  areBothCrpAiChecksComplete,
  computeCrpAiConsensus,
  type CfpCheckStatus,
  type CrpAiCheckStatus,
  type CrpAiConsensusStatus,
  type CrpAiFraudCheckStatus,
  type CrpVerificationStatus,
} from "@/modules/directory/domain/crp-validation";
import { isCrpAi1Enabled } from "@/shared/config/ai/gemini";
import { isCrpAi2Enabled } from "@/shared/config/ai/anthropic";
import type { AdminCrpSubmissionDTO } from "@/shared/contracts/admin-crp.dto";

/**
 * Queries the admin CRP verification queue.
 * Caller MUST have verified administrator authorization before invoking.
 * Never selects raw document bytes (`crpDocumentData` / `identityDocumentData`).
 */
export async function listAdminCrpSubmissions(): Promise<AdminCrpSubmissionDTO[]> {
  const rows = await prisma.clinicScheduleConfig.findMany({
    where: {
      OR: [
        { crpCode: { not: null } },
        { crpVerificationStatus: { in: ["SUBMITTED", "VERIFIED", "REJECTED"] } },
        { crpDocumentData: { not: null } },
      ],
    },
    select: {
      id: true,
      clinicName: true,
      crpCode: true,
      professionalRegistry: true,
      crpDocumentName: true,
      crpDocumentMimeType: true,
      identityDocumentName: true,
      identityDocumentMimeType: true,
      crpVerificationStatus: true,
      crpRejectionReason: true,
      crpAiCheckStatus: true,
      crpAiCheckSummary: true,
      crpAiCheck1Model: true,
      crpAiCheck2Status: true,
      crpAiCheck2Summary: true,
      crpAiCheck2Model: true,
      crpAiConsensusStatus: true,
      cfpCheckStatus: true,
      cfpNameMatches: true,
      cfpDocumentsChecked: true,
      cfpCheckedAt: true,
      cfpCheckedByUser: {
        select: { name: true, email: true },
      },
      crpSubmittedAt: true,
      crpVerifiedAt: true,
      professionalCpf: true,
      stripeConnectOnboardingComplete: true,
      stripeConnectChargesEnabled: true,
      stripeConnectPayoutsEnabled: true,
      user: {
        select: { name: true, email: true },
      },
    },
    orderBy: [{ crpSubmittedAt: "desc" }, { updated_at: "desc" }],
    take: 100,
  });

  const ai1Enabled = isCrpAi1Enabled();
  const ai2Enabled = isCrpAi2Enabled();

  return rows.map((row) => {
    const resolvedStatus: CrpVerificationStatus =
      row.crpVerificationStatus === "VERIFIED" ||
      row.crpVerificationStatus === "REJECTED" ||
      row.crpVerificationStatus === "SUBMITTED"
        ? row.crpVerificationStatus
        : "SUBMITTED";

    const ai1Status = (row.crpAiCheckStatus as CrpAiCheckStatus | null) ?? null;
    const ai2Status = (row.crpAiCheck2Status as CrpAiFraudCheckStatus | null) ?? null;
    const bothAiChecksComplete = areBothCrpAiChecksComplete(ai1Status, ai2Status, {
      ai1Enabled,
      ai2Enabled,
    });
    const consensus =
      !ai1Enabled && !ai2Enabled
        ? "NO_AI"
        : ((row.crpAiConsensusStatus as CrpAiConsensusStatus | null) ??
          computeCrpAiConsensus(ai1Status, ai2Status, { ai1Enabled, ai2Enabled }));

    return {
      configId: row.id,
      userName: row.user.name?.trim() || "Sem nome",
      userEmail: row.user.email,
      clinicName: row.clinicName ?? null,
      crpCode: row.crpCode?.trim() || row.professionalRegistry?.trim() || "Não informado",
      hasCrpDocument: Boolean(row.crpDocumentName || row.crpDocumentMimeType),
      crpDocumentName: row.crpDocumentName ?? null,
      crpDocumentMimeType: row.crpDocumentMimeType ?? null,
      hasIdentityDocument: Boolean(row.identityDocumentName || row.identityDocumentMimeType),
      identityDocumentName: row.identityDocumentName ?? null,
      crpVerificationStatus: resolvedStatus,
      crpRejectionReason: row.crpRejectionReason ?? null,
      crpAiCheckStatus: ai1Status,
      crpAiCheckSummary: row.crpAiCheckSummary ?? null,
      crpAiCheck1Model: row.crpAiCheck1Model ?? null,
      crpAiCheck2Status: ai2Status,
      crpAiCheck2Summary: row.crpAiCheck2Summary ?? null,
      crpAiCheck2Model: row.crpAiCheck2Model ?? null,
      crpAiConsensusStatus: consensus,
      bothAiChecksComplete,
      cfpCheckStatus: (row.cfpCheckStatus as CfpCheckStatus | null) ?? null,
      cfpNameMatches: typeof row.cfpNameMatches === "boolean" ? row.cfpNameMatches : null,
      cfpDocumentsChecked:
        typeof row.cfpDocumentsChecked === "boolean" ? row.cfpDocumentsChecked : null,
      requiresDocumentsCheck: !ai1Enabled,
      cfpCheckedAtIso: row.cfpCheckedAt ? row.cfpCheckedAt.toISOString() : null,
      cfpCheckedByName: row.cfpCheckedByUser?.name?.trim() || null,
      cfpCheckedByEmail: row.cfpCheckedByUser?.email ?? null,
      crpSubmittedAtIso: row.crpSubmittedAt ? row.crpSubmittedAt.toISOString() : null,
      crpVerifiedAtIso: row.crpVerifiedAt ? row.crpVerifiedAt.toISOString() : null,
      stripeConnectOnboardingComplete: Boolean(row.stripeConnectOnboardingComplete),
      stripeConnectKycVerified: Boolean(
        row.stripeConnectOnboardingComplete &&
          row.stripeConnectChargesEnabled &&
          row.stripeConnectPayoutsEnabled,
      ),
      hasProfessionalCpf: Boolean(
        row.professionalCpf && row.professionalCpf.trim().length === 11,
      ),
    };
  });
}
