-- Psiquia Production Schema Sync, RLS Lockdown & Overlap Constraint
-- Applied manually to Production (2026-12-25) to align with `src/prisma/schema.prisma`,
-- `src/prisma/migrations/init/migration.sql`, and `src/prisma/rls-lockdown.sql`.
--
-- IMPORTANT FOR FUTURE TABLES:
-- Every new table added to `src/prisma/schema.prisma` MUST also be added to
-- `src/prisma/rls-lockdown.sql` with:
--   ALTER TABLE public.<tabela> ENABLE ROW LEVEL SECURITY;
--   REVOKE ALL ON TABLE public.<tabela> FROM anon, authenticated;

BEGIN;

ALTER TABLE public.clinic_schedule_configs
  ADD COLUMN IF NOT EXISTS "directoryListedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "crpAiCheck1Model" TEXT,
  ADD COLUMN IF NOT EXISTS "crpAiCheck2Status" TEXT,
  ADD COLUMN IF NOT EXISTS "crpAiCheck2Summary" TEXT,
  ADD COLUMN IF NOT EXISTS "crpAiCheck2Model" TEXT,
  ADD COLUMN IF NOT EXISTS "crpAiConsensusStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "cfpCheckStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "cfpNameMatches" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "cfpDocumentsChecked" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "cfpCheckedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cfpCheckedByUserId" UUID,
  ADD COLUMN IF NOT EXISTS "commissionAcceptedPercent" INTEGER,
  ADD COLUMN IF NOT EXISTS "commissionAcceptedAt" TIMESTAMPTZ(6);

ALTER TABLE public.clinic_schedule_configs
  DROP CONSTRAINT IF EXISTS "clinic_schedule_configs_cfpCheckedByUserId_fkey";
ALTER TABLE public.clinic_schedule_configs
  ADD CONSTRAINT "clinic_schedule_configs_cfpCheckedByUserId_fkey"
  FOREIGN KEY ("cfpCheckedByUserId") REFERENCES public.users("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "clinic_schedule_configs_crpAiConsensusStatus_idx"
  ON public.clinic_schedule_configs("crpAiConsensusStatus");

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS "billingSource" TEXT NOT NULL DEFAULT 'STRIPE_SUBSCRIPTION',
  ADD COLUMN IF NOT EXISTS "expirationNoticeSentFor" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cardUpgradePaymentIntentId" TEXT,
  ADD COLUMN IF NOT EXISTS "cardUpgradeAmountCents" INTEGER,
  ADD COLUMN IF NOT EXISTS "cardUpgradePaidAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cardUpgradeForSubscriptionId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "subscriptions_cardUpgradePaymentIntentId_key"
  ON public.subscriptions("cardUpgradePaymentIntentId");

CREATE TABLE IF NOT EXISTS public.pix_plan_payments (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "stripeCheckoutSessionId" TEXT NOT NULL,
  "stripePaymentIntentId" TEXT,
  "kind" TEXT NOT NULL DEFAULT 'NEW_PERIOD',
  "tier" TEXT NOT NULL,
  "interval" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "previousTier" TEXT,
  "grantedFrom" TIMESTAMPTZ(6) NOT NULL,
  "grantedUntil" TIMESTAMPTZ(6) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PAID',
  "revokedAt" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "pix_plan_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pix_plan_payments_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES public.users("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "pix_plan_payments_stripeCheckoutSessionId_key" ON public.pix_plan_payments("stripeCheckoutSessionId");
CREATE UNIQUE INDEX IF NOT EXISTS "pix_plan_payments_stripePaymentIntentId_key" ON public.pix_plan_payments("stripePaymentIntentId");
CREATE INDEX IF NOT EXISTS "pix_plan_payments_userId_created_at_idx" ON public.pix_plan_payments("userId", "created_at");
CREATE INDEX IF NOT EXISTS "pix_plan_payments_status_idx" ON public.pix_plan_payments("status");

CREATE TABLE IF NOT EXISTS public.plan_refund_records (
  "id" UUID NOT NULL,
  "userId" UUID,
  "userEmailSnapshot" TEXT,
  "userNameSnapshot" TEXT,
  "crpRegion" TEXT,
  "crpNumber" TEXT,
  "crpNormalized" TEXT,
  "item" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "paymentMethod" TEXT NOT NULL,
  "interval" TEXT,
  "amountCents" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "isRepeatedRefund" BOOLEAN NOT NULL DEFAULT false,
  "stripePaymentIntentId" TEXT,
  "stripeUpgradePaymentIntentId" TEXT,
  "stripeSubscriptionId" TEXT,
  "stripeRefundIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMPTZ(6),
  "resolvedByUserId" UUID,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "plan_refund_records_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "plan_refund_records_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES public.users("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "plan_refund_records_crpNormalized_item_status_idx" ON public.plan_refund_records("crpNormalized", "item", "status");
CREATE INDEX IF NOT EXISTS "plan_refund_records_status_requestedAt_idx" ON public.plan_refund_records("status", "requestedAt");
CREATE INDEX IF NOT EXISTS "plan_refund_records_userId_requestedAt_idx" ON public.plan_refund_records("userId", "requestedAt");

CREATE TABLE IF NOT EXISTS public.processed_stripe_events (
  "eventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "processedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "processed_stripe_events_pkey" PRIMARY KEY ("eventId")
);
CREATE INDEX IF NOT EXISTS "processed_stripe_events_processedAt_idx" ON public.processed_stripe_events("processedAt");

DO $$
DECLARE tabela text;
BEGIN
  FOREACH tabela IN ARRAY ARRAY[
    'users','accounts','password_reset_tokens','email_verification_tokens',
    'appointments','subscriptions','pix_plan_payments','plan_refund_records',
    'processed_stripe_events','patients','clinic_schedule_configs','blocked_slots',
    'appointment_series','clinical_notes','clinical_documents',
    'clinical_document_delivery_logs','acquisition_leads','whatsapp_reminder_logs',
    'google_calendar_integrations','ai_usage_logs','professional_reviews'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabela);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', tabela);
  END LOOP;
END $$;

CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_no_overlapping_active_slots;
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_no_overlapping_active_slots
  EXCLUDE USING gist (
    "userId" WITH =,
    tsrange(
      date AT TIME ZONE 'UTC',
      (date AT TIME ZONE 'UTC') + make_interval(mins => GREATEST(15, "durationMinutes")),
      '[)'
    ) WITH &&
  )
  WHERE ("confirmationStatus" <> 'CANCELLED');

COMMIT;
