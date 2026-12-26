export const MARKETPLACE_PIX_MED_WAIT_DAYS = 80;
export const ACCOUNT_DELETION_PHRASE = "EXCLUIR MINHA CONTA";

export type AccountDeletionBlockerCode =
  | "PENDING_REFUND"
  | "DISPUTED_PIX_PLAN"
  | "FUTURE_PAID_APPOINTMENT"
  | "VITRINE_DISPUTE_OR_REVERSAL"
  | "SUBSCRIPTION_PAST_DUE"
  | "MED_80_DAYS_HOLD"
  | "STRIPE_OPEN_INVOICE"
  | "STRIPE_OPEN_DISPUTE"
  | "STRIPE_CONNECT_BALANCE"
  | "STRIPE_CONNECT_PAYOUT_PENDING"
  | "STRIPE_VERIFICATION_FAILED";

export interface AccountDeletionBlocker {
  code: AccountDeletionBlockerCode;
  title: string;
  description: string;
  howToResolve: string;
  releaseDateIso?: string;
  releaseDateFormatted?: string;
}

export interface AccountDeletionEligibility {
  eligible: boolean;
  isProfessional: boolean;
  requiresPassword: boolean;
  refundWindowNotice: boolean;
  canCancelSubscriptionNow: boolean;
  canLeaveVitrineNow: boolean;
  blockers: AccountDeletionBlocker[];
}

export interface ExecuteAccountDeletionInput {
  password?: string;
  confirmationPhrase?: string;
  acknowledgedClinicalCustody?: boolean;
}

export interface ExecuteAccountDeletionResult {
  ok: boolean;
  message: string;
  stripeCanceledButDbFailed?: boolean;
  eligibility?: AccountDeletionEligibility;
}
