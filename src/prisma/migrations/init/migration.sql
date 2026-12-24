-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "emailVerified" TIMESTAMPTZ(6),
    "image" TEXT,
    "cpf" TEXT,
    "phone" TEXT,
    "passwordHash" TEXT,
    "role" TEXT NOT NULL DEFAULT 'PATIENT',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "usedAt" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "date" TIMESTAMPTZ(6) NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "isPaid" BOOLEAN NOT NULL DEFAULT false,
    "priceCents" INTEGER,
    "phone" TEXT,
    "notes" TEXT,
    "confirmationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "confirmedAt" TIMESTAMPTZ(6),
    "reminderSentAt" TIMESTAMPTZ(6),
    "googleEventId" TEXT,
    "meetLink" TEXT,
    "whatsappCallLink" TEXT,
    "acquisitionSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "stripeCheckoutSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "paymentHoldExpiresAt" TIMESTAMPTZ(6),
    "userId" UUID NOT NULL,
    "patientId" UUID,
    "bookedByUserId" UUID,
    "seriesId" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "cpf" TEXT,
    "defaultPriceCents" INTEGER,
    "packageCredits" INTEGER NOT NULL DEFAULT 0,
    "packageTotal" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "acquisitionSource" TEXT NOT NULL DEFAULT 'MANUAL',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_schedule_configs" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "workStartMinutes" INTEGER NOT NULL DEFAULT 480,
    "workEndMinutes" INTEGER NOT NULL DEFAULT 1200,
    "slotDurationMinutes" INTEGER NOT NULL DEFAULT 60,
    "workingDays" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6, 0]::INTEGER[],
    "bookingSlug" TEXT,
    "bookingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "clinicName" TEXT,
    "professionalTitle" TEXT,
    "professionalRegistry" TEXT,
    "professionalCpf" TEXT,
    "defaultBookingPriceCents" INTEGER,
    "bookingDescription" TEXT,
    "whatsappRemindersEnabled" BOOLEAN NOT NULL DEFAULT false,
    "whatsappLeadHours" INTEGER NOT NULL DEFAULT 24,
    "whatsappTemplateName" TEXT,
    "whatsappNeutralCopy" BOOLEAN NOT NULL DEFAULT false,
    "whatsappVideoCallsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultWhatsappCallLink" TEXT,
    "pixKey" TEXT,
    "pixReceiverName" TEXT,
    "pixCity" TEXT,
    "directoryListed" BOOLEAN NOT NULL DEFAULT false,
    "directoryListedAt" TIMESTAMPTZ(6),
    "crpCode" TEXT,
    "crpDocumentData" TEXT,
    "crpDocumentName" TEXT,
    "crpDocumentMimeType" TEXT,
    "identityDocumentData" TEXT,
    "identityDocumentName" TEXT,
    "identityDocumentMimeType" TEXT,
    "crpVerificationStatus" TEXT NOT NULL DEFAULT 'UNSUBMITTED',
    "crpRejectionReason" TEXT,
    "crpAiCheckStatus" TEXT,
    "crpAiCheckSummary" TEXT,
    "crpAiCheck1Model" TEXT,
    "crpAiCheck2Status" TEXT,
    "crpAiCheck2Summary" TEXT,
    "crpAiCheck2Model" TEXT,
    "crpAiConsensusStatus" TEXT,
    "cfpCheckStatus" TEXT,
    "cfpNameMatches" BOOLEAN,
    "cfpDocumentsChecked" BOOLEAN,
    "cfpCheckedAt" TIMESTAMPTZ(6),
    "cfpCheckedByUserId" UUID,
    "crpSubmittedAt" TIMESTAMPTZ(6),
    "crpVerifiedAt" TIMESTAMPTZ(6),
    "commissionOptIn" BOOLEAN NOT NULL DEFAULT false,
    "commissionAcceptedPercent" INTEGER,
    "commissionAcceptedAt" TIMESTAMPTZ(6),
    "stripeConnectAccountId" TEXT,
    "stripeConnectOnboardingComplete" BOOLEAN NOT NULL DEFAULT false,
    "stripeConnectChargesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "stripeConnectPayoutsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "specialties" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "approach" TEXT,
    "modality" TEXT NOT NULL DEFAULT 'ONLINE',
    "city" TEXT,
    "state" TEXT,
    "acceptingNewPatients" BOOLEAN NOT NULL DEFAULT true,
    "profileViews" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinic_schedule_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_notes" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "appointmentId" UUID,
    "sessionDate" TIMESTAMPTZ(6) NOT NULL,
    "title" TEXT NOT NULL,
    "encryptedContent" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinical_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_documents" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "appointmentId" UUID,
    "documentType" TEXT NOT NULL,
    "documentCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "title" TEXT NOT NULL,
    "sessionDate" TIMESTAMPTZ(6) NOT NULL,
    "encryptedPayload" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "keyVersion" INTEGER NOT NULL DEFAULT 1,
    "shareTokenHash" TEXT,
    "shareExpiresAt" TIMESTAMPTZ(6),
    "issuedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinical_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_document_delivery_logs" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "providerMessageId" TEXT,
    "errorMessage" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinical_document_delivery_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blocked_slots" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "dayOfWeek" INTEGER,
    "dateIso" TEXT,
    "startMinutes" INTEGER NOT NULL,
    "endMinutes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blocked_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointment_series" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "patientId" UUID,
    "frequency" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL DEFAULT 60,
    "occurrences" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "stripeSubscriptionId" TEXT,
    "stripePriceId" TEXT,
    "billingSource" TEXT NOT NULL DEFAULT 'STRIPE_SUBSCRIPTION',
    "plan" TEXT NOT NULL DEFAULT 'FREE',
    "interval" TEXT,
    "status" TEXT NOT NULL DEFAULT 'INACTIVE',
    "currentPeriodEnd" TIMESTAMPTZ(6),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "expirationNoticeSentFor" TIMESTAMPTZ(6),
    "cardUpgradePaymentIntentId" TEXT,
    "cardUpgradeAmountCents" INTEGER,
    "cardUpgradePaidAt" TIMESTAMPTZ(6),
    "cardUpgradeForSubscriptionId" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pix_plan_payments" (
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

    CONSTRAINT "pix_plan_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_refund_records" (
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

    CONSTRAINT "plan_refund_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "processed_stripe_events" (
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "processedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_stripe_events_pkey" PRIMARY KEY ("eventId")
);

-- CreateTable
CREATE TABLE "whatsapp_reminder_logs" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "phoneE164" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "direction" TEXT NOT NULL DEFAULT 'OUTBOUND',
    "bodyPreview" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "whatsapp_reminder_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "google_calendar_integrations" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "googleAccountEmail" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL DEFAULT 'primary',
    "encryptedAccessToken" TEXT NOT NULL,
    "accessTokenIv" TEXT NOT NULL,
    "accessTokenAuthTag" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT NOT NULL,
    "refreshTokenIv" TEXT NOT NULL,
    "refreshTokenAuthTag" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMPTZ(6) NOT NULL,
    "syncEnabled" BOOLEAN NOT NULL DEFAULT true,
    "autoCreateMeetLinks" BOOLEAN NOT NULL DEFAULT true,
    "syncToken" TEXT,
    "lastSyncedAt" TIMESTAMPTZ(6),
    "lastSyncError" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "google_calendar_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acquisition_leads" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "patientId" UUID,
    "appointmentId" UUID,
    "source" TEXT NOT NULL DEFAULT 'MARKETPLACE',
    "sessionPriceCents" INTEGER NOT NULL,
    "commissionPercent" INTEGER NOT NULL DEFAULT 20,
    "commissionCents" INTEGER NOT NULL,
    "stripePaymentIntentId" TEXT,
    "stripeApplicationFeeCents" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "acquisition_leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_logs" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "thoughtTokens" INTEGER NOT NULL DEFAULT 0,
    "cachedTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "estimatedCostUsdMicros" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "errorCode" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "professional_reviews" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "professionalUserId" UUID NOT NULL,
    "reviewerUserId" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "sessionOccurred" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "professional_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "accounts_userId_idx" ON "accounts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_provider_providerAccountId_key" ON "accounts"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "password_reset_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_email_idx" ON "password_reset_tokens"("email");

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_tokenHash_key" ON "email_verification_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_email_idx" ON "email_verification_tokens"("email");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_stripeCheckoutSessionId_key" ON "appointments"("stripeCheckoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_stripePaymentIntentId_key" ON "appointments"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "appointments_userId_date_idx" ON "appointments"("userId", "date");

-- CreateIndex
CREATE INDEX "appointments_userId_isPaid_idx" ON "appointments"("userId", "isPaid");

-- CreateIndex
CREATE INDEX "appointments_patientId_idx" ON "appointments"("patientId");

-- CreateIndex
CREATE INDEX "appointments_bookedByUserId_date_idx" ON "appointments"("bookedByUserId", "date");

-- CreateIndex
CREATE INDEX "appointments_seriesId_idx" ON "appointments"("seriesId");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_userId_googleEventId_key" ON "appointments"("userId", "googleEventId");

-- CreateIndex
CREATE INDEX "patients_userId_name_idx" ON "patients"("userId", "name");

-- CreateIndex
CREATE INDEX "patients_userId_email_idx" ON "patients"("userId", "email");

-- CreateIndex
CREATE INDEX "patients_userId_cpf_idx" ON "patients"("userId", "cpf");

-- CreateIndex
CREATE INDEX "patients_userId_phone_idx" ON "patients"("userId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_schedule_configs_userId_key" ON "clinic_schedule_configs"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_schedule_configs_bookingSlug_key" ON "clinic_schedule_configs"("bookingSlug");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_schedule_configs_stripeConnectAccountId_key" ON "clinic_schedule_configs"("stripeConnectAccountId");

-- CreateIndex
CREATE INDEX "clinic_schedule_configs_directoryListed_bookingEnabled_idx" ON "clinic_schedule_configs"("directoryListed", "bookingEnabled");

-- CreateIndex
CREATE INDEX "clinic_schedule_configs_whatsappRemindersEnabled_idx" ON "clinic_schedule_configs"("whatsappRemindersEnabled");

-- CreateIndex
CREATE INDEX "clinic_schedule_configs_crpVerificationStatus_idx" ON "clinic_schedule_configs"("crpVerificationStatus");

-- CreateIndex
CREATE INDEX "clinic_schedule_configs_crpAiConsensusStatus_idx" ON "clinic_schedule_configs"("crpAiConsensusStatus");

-- CreateIndex
CREATE INDEX "clinical_notes_userId_patientId_sessionDate_idx" ON "clinical_notes"("userId", "patientId", "sessionDate");

-- CreateIndex
CREATE INDEX "clinical_notes_appointmentId_idx" ON "clinical_notes"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "clinical_documents_shareTokenHash_key" ON "clinical_documents"("shareTokenHash");

-- CreateIndex
CREATE INDEX "clinical_documents_userId_patientId_issuedAt_idx" ON "clinical_documents"("userId", "patientId", "issuedAt");

-- CreateIndex
CREATE INDEX "clinical_documents_appointmentId_idx" ON "clinical_documents"("appointmentId");

-- CreateIndex
CREATE INDEX "clinical_documents_documentCode_idx" ON "clinical_documents"("documentCode");

-- CreateIndex
CREATE INDEX "clinical_document_delivery_logs_documentId_created_at_idx" ON "clinical_document_delivery_logs"("documentId", "created_at");

-- CreateIndex
CREATE INDEX "clinical_document_delivery_logs_userId_created_at_idx" ON "clinical_document_delivery_logs"("userId", "created_at");

-- CreateIndex
CREATE INDEX "blocked_slots_userId_dayOfWeek_idx" ON "blocked_slots"("userId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "blocked_slots_userId_dateIso_idx" ON "blocked_slots"("userId", "dateIso");

-- CreateIndex
CREATE INDEX "appointment_series_userId_idx" ON "appointment_series"("userId");

-- CreateIndex
CREATE INDEX "appointment_series_patientId_idx" ON "appointment_series"("patientId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_userId_key" ON "subscriptions"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_stripeCustomerId_key" ON "subscriptions"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_stripeSubscriptionId_key" ON "subscriptions"("stripeSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_cardUpgradePaymentIntentId_key" ON "subscriptions"("cardUpgradePaymentIntentId");

-- CreateIndex
CREATE INDEX "subscriptions_status_idx" ON "subscriptions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "pix_plan_payments_stripeCheckoutSessionId_key" ON "pix_plan_payments"("stripeCheckoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "pix_plan_payments_stripePaymentIntentId_key" ON "pix_plan_payments"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "pix_plan_payments_userId_created_at_idx" ON "pix_plan_payments"("userId", "created_at");

-- CreateIndex
CREATE INDEX "pix_plan_payments_status_idx" ON "pix_plan_payments"("status");

-- CreateIndex
CREATE INDEX "plan_refund_records_crpNormalized_item_status_idx" ON "plan_refund_records"("crpNormalized", "item", "status");

-- CreateIndex
CREATE INDEX "plan_refund_records_status_requestedAt_idx" ON "plan_refund_records"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "plan_refund_records_userId_requestedAt_idx" ON "plan_refund_records"("userId", "requestedAt");

-- CreateIndex
CREATE INDEX "processed_stripe_events_processedAt_idx" ON "processed_stripe_events"("processedAt");

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_reminder_logs_providerMessageId_key" ON "whatsapp_reminder_logs"("providerMessageId");

-- CreateIndex
CREATE INDEX "whatsapp_reminder_logs_userId_created_at_idx" ON "whatsapp_reminder_logs"("userId", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_reminder_logs_appointmentId_idx" ON "whatsapp_reminder_logs"("appointmentId");

-- CreateIndex
CREATE INDEX "whatsapp_reminder_logs_phoneE164_created_at_idx" ON "whatsapp_reminder_logs"("phoneE164", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_reminder_logs_status_created_at_idx" ON "whatsapp_reminder_logs"("status", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_reminder_logs_created_at_idx" ON "whatsapp_reminder_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "google_calendar_integrations_userId_key" ON "google_calendar_integrations"("userId");

-- CreateIndex
CREATE INDEX "google_calendar_integrations_syncEnabled_lastSyncedAt_idx" ON "google_calendar_integrations"("syncEnabled", "lastSyncedAt");

-- CreateIndex
CREATE UNIQUE INDEX "acquisition_leads_appointmentId_key" ON "acquisition_leads"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "acquisition_leads_stripePaymentIntentId_key" ON "acquisition_leads"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "acquisition_leads_userId_status_idx" ON "acquisition_leads"("userId", "status");

-- CreateIndex
CREATE INDEX "acquisition_leads_userId_created_at_idx" ON "acquisition_leads"("userId", "created_at");

-- CreateIndex
CREATE INDEX "acquisition_leads_patientId_idx" ON "acquisition_leads"("patientId");

-- CreateIndex
CREATE INDEX "acquisition_leads_created_at_idx" ON "acquisition_leads"("created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_created_at_idx" ON "ai_usage_logs"("created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_userId_created_at_idx" ON "ai_usage_logs"("userId", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_feature_created_at_idx" ON "ai_usage_logs"("feature", "created_at");

-- CreateIndex
CREATE INDEX "ai_usage_logs_model_created_at_idx" ON "ai_usage_logs"("model", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "professional_reviews_appointmentId_key" ON "professional_reviews"("appointmentId");

-- CreateIndex
CREATE INDEX "professional_reviews_professionalUserId_created_at_idx" ON "professional_reviews"("professionalUserId", "created_at");

-- CreateIndex
CREATE INDEX "professional_reviews_reviewerUserId_idx" ON "professional_reviews"("reviewerUserId");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_bookedByUserId_fkey" FOREIGN KEY ("bookedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "appointment_series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_schedule_configs" ADD CONSTRAINT "clinic_schedule_configs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_schedule_configs" ADD CONSTRAINT "clinic_schedule_configs_cfpCheckedByUserId_fkey" FOREIGN KEY ("cfpCheckedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_notes" ADD CONSTRAINT "clinical_notes_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_document_delivery_logs" ADD CONSTRAINT "clinical_document_delivery_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_document_delivery_logs" ADD CONSTRAINT "clinical_document_delivery_logs_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "clinical_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "blocked_slots" ADD CONSTRAINT "blocked_slots_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_series" ADD CONSTRAINT "appointment_series_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointment_series" ADD CONSTRAINT "appointment_series_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pix_plan_payments" ADD CONSTRAINT "pix_plan_payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_refund_records" ADD CONSTRAINT "plan_refund_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_reminder_logs" ADD CONSTRAINT "whatsapp_reminder_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_reminder_logs" ADD CONSTRAINT "whatsapp_reminder_logs_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "google_calendar_integrations" ADD CONSTRAINT "google_calendar_integrations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acquisition_leads" ADD CONSTRAINT "acquisition_leads_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acquisition_leads" ADD CONSTRAINT "acquisition_leads_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acquisition_leads" ADD CONSTRAINT "acquisition_leads_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_usage_logs" ADD CONSTRAINT "ai_usage_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "professional_reviews" ADD CONSTRAINT "professional_reviews_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "professional_reviews" ADD CONSTRAINT "professional_reviews_professionalUserId_fkey" FOREIGN KEY ("professionalUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "professional_reviews" ADD CONSTRAINT "professional_reviews_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
