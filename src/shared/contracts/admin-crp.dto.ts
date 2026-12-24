import type {
  CfpCheckStatus,
  CrpAiCheckStatus,
  CrpAiConsensusStatus,
  CrpAiFraudCheckStatus,
  CrpVerificationStatus,
} from "@/modules/directory/domain/crp-validation";

/**
 * Shared admin CRP verification queue item DTO used by `admin` and `admin-crp`.
 * Never carries raw document bytes (`crpDocumentData` / `identityDocumentData`).
 */
export interface AdminCrpSubmissionDTO {
  configId: string;
  userName: string;
  userEmail: string;
  clinicName: string | null;
  crpCode: string;
  hasCrpDocument: boolean;
  crpDocumentName: string | null;
  crpDocumentMimeType: string | null;
  hasIdentityDocument: boolean;
  identityDocumentName: string | null;
  crpVerificationStatus: CrpVerificationStatus;
  crpRejectionReason: string | null;
  crpAiCheckStatus: CrpAiCheckStatus | null;
  crpAiCheckSummary: string | null;
  crpAiCheck1Model: string | null;
  crpAiCheck2Status: CrpAiFraudCheckStatus | null;
  crpAiCheck2Summary: string | null;
  crpAiCheck2Model: string | null;
  crpAiConsensusStatus: CrpAiConsensusStatus;
  bothAiChecksComplete: boolean;
  cfpCheckStatus: CfpCheckStatus | null;
  cfpNameMatches: boolean | null;
  cfpDocumentsChecked: boolean | null;
  requiresDocumentsCheck: boolean;
  cfpCheckedAtIso: string | null;
  cfpCheckedByName: string | null;
  cfpCheckedByEmail: string | null;
  crpSubmittedAtIso: string | null;
  crpVerifiedAtIso: string | null;
  stripeConnectOnboardingComplete: boolean;
  stripeConnectKycVerified: boolean;
  hasProfessionalCpf: boolean;
}
