-- psiquia Supabase PostgreSQL Schema + Row-Level Security Lockdown
-- Supabase is used strictly as the PostgreSQL database (accessed server-side via Prisma).
-- Enabling RLS and revoking anon/authenticated privileges guarantees zero accidental exposure via PostgREST.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text,
  email text NOT NULL UNIQUE,
  "emailVerified" timestamptz(6),
  image text,
  "passwordHash" text,
  "sessionVersion" integer NOT NULL DEFAULT 0,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  type text NOT NULL,
  provider text NOT NULL,
  "providerAccountId" text NOT NULL,
  refresh_token text,
  access_token text,
  expires_at integer,
  token_type text,
  scope text,
  id_token text,
  session_state text,
  CONSTRAINT accounts_provider_providerAccountId_key UNIQUE (provider, "providerAccountId")
);

CREATE INDEX IF NOT EXISTS accounts_userId_idx ON public.accounts ("userId");

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  "tokenHash" text NOT NULL UNIQUE,
  "expiresAt" timestamptz(6) NOT NULL,
  "usedAt" timestamptz(6),
  created_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_email_idx ON public.password_reset_tokens (email);

CREATE TABLE IF NOT EXISTS public.patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  email text,
  cpf text,
  "defaultPriceCents" integer,
  "packageCredits" integer NOT NULL DEFAULT 0,
  "packageTotal" integer NOT NULL DEFAULT 0,
  notes text,
  "acquisitionSource" text NOT NULL DEFAULT 'MANUAL',
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS patients_userId_name_idx ON public.patients ("userId", name);

CREATE TABLE IF NOT EXISTS public.clinic_schedule_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  "workStartMinutes" integer NOT NULL DEFAULT 480,
  "workEndMinutes" integer NOT NULL DEFAULT 1200,
  "slotDurationMinutes" integer NOT NULL DEFAULT 60,
  "workingDays" integer[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6,0],
  "bookingSlug" text UNIQUE,
  "bookingEnabled" boolean NOT NULL DEFAULT false,
  "clinicName" text,
  "professionalTitle" text,
  "professionalRegistry" text,
  "professionalCpf" text,
  "defaultBookingPriceCents" integer,
  "bookingDescription" text,
  "whatsappRemindersEnabled" boolean NOT NULL DEFAULT false,
  "whatsappLeadHours" integer NOT NULL DEFAULT 24,
  "whatsappTemplateName" text,
  "whatsappNeutralCopy" boolean NOT NULL DEFAULT false,
  "whatsappVideoCallsEnabled" boolean NOT NULL DEFAULT false,
  "defaultWhatsappCallLink" text,
  "pixKey" text,
  "pixReceiverName" text,
  "pixCity" text,
  "directoryListed" boolean NOT NULL DEFAULT false,
  "commissionOptIn" boolean NOT NULL DEFAULT false,
  "specialties" text[] NOT NULL DEFAULT ARRAY[]::text[],
  "approach" text,
  "modality" text NOT NULL DEFAULT 'ONLINE',
  "city" text,
  "state" text,
  "acceptingNewPatients" boolean NOT NULL DEFAULT true,
  "profileViews" integer NOT NULL DEFAULT 0,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blocked_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  "dayOfWeek" integer,
  "dateIso" text,
  "startMinutes" integer NOT NULL,
  "endMinutes" integer NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS blocked_slots_userId_dayOfWeek_idx ON public.blocked_slots ("userId", "dayOfWeek");
CREATE INDEX IF NOT EXISTS blocked_slots_userId_dateIso_idx ON public.blocked_slots ("userId", "dateIso");

CREATE TABLE IF NOT EXISTS public.appointment_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "patientId" uuid REFERENCES public.patients(id) ON DELETE SET NULL,
  frequency text NOT NULL,
  "durationMinutes" integer NOT NULL DEFAULT 60,
  occurrences integer NOT NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointment_series_userId_idx ON public.appointment_series ("userId");

CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  date timestamptz(6) NOT NULL,
  "durationMinutes" integer NOT NULL DEFAULT 60,
  "isPaid" boolean NOT NULL DEFAULT false,
  "priceCents" integer,
  phone text,
  notes text,
  "confirmationStatus" text NOT NULL DEFAULT 'PENDING',
  "confirmedAt" timestamptz(6),
  "reminderSentAt" timestamptz(6),
  "googleEventId" text,
  "meetLink" text,
  "whatsappCallLink" text,
  "acquisitionSource" text NOT NULL DEFAULT 'MANUAL',
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "patientId" uuid REFERENCES public.patients(id) ON DELETE SET NULL,
  "seriesId" uuid REFERENCES public.appointment_series(id) ON DELETE SET NULL,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointments_userId_date_idx ON public.appointments ("userId", date);
CREATE INDEX IF NOT EXISTS appointments_userId_googleEventId_idx ON public.appointments ("userId", "googleEventId");
CREATE INDEX IF NOT EXISTS appointments_patientId_idx ON public.appointments ("patientId");
CREATE INDEX IF NOT EXISTS appointments_seriesId_idx ON public.appointments ("seriesId");

CREATE TABLE IF NOT EXISTS public.clinical_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "patientId" uuid NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  "appointmentId" uuid REFERENCES public.appointments(id) ON DELETE SET NULL,
  "sessionDate" timestamptz(6) NOT NULL,
  title text NOT NULL,
  "encryptedContent" text NOT NULL,
  iv text NOT NULL,
  "authTag" text NOT NULL,
  "keyVersion" integer NOT NULL DEFAULT 1,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clinical_notes_userId_patientId_sessionDate_idx
  ON public.clinical_notes ("userId", "patientId", "sessionDate");

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  "stripeCustomerId" text NOT NULL UNIQUE,
  "stripeSubscriptionId" text UNIQUE,
  "stripePriceId" text,
  plan text NOT NULL DEFAULT 'FREE',
  interval text,
  status text NOT NULL DEFAULT 'INACTIVE',
  "currentPeriodEnd" timestamptz(6),
  "cancelAtPeriodEnd" boolean NOT NULL DEFAULT false,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscriptions_status_idx ON public.subscriptions (status);

CREATE TABLE IF NOT EXISTS public.acquisition_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "patientId" uuid REFERENCES public.patients(id) ON DELETE SET NULL,
  "appointmentId" uuid UNIQUE REFERENCES public.appointments(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'MARKETPLACE',
  "sessionPriceCents" integer NOT NULL,
  "commissionPercent" integer NOT NULL DEFAULT 20,
  "commissionCents" integer NOT NULL,
  status text NOT NULL DEFAULT 'BOOKED',
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS acquisition_leads_userId_status_idx ON public.acquisition_leads ("userId", status);
CREATE INDEX IF NOT EXISTS acquisition_leads_userId_created_at_idx ON public.acquisition_leads ("userId", created_at);

CREATE TABLE IF NOT EXISTS public.whatsapp_reminder_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  "appointmentId" uuid NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  "phoneE164" text NOT NULL,
  "providerMessageId" text UNIQUE,
  status text NOT NULL DEFAULT 'QUEUED',
  direction text NOT NULL DEFAULT 'OUTBOUND',
  "bodyPreview" text,
  "errorMessage" text,
  "sentAt" timestamptz(6),
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_reminder_logs_userId_created_at_idx ON public.whatsapp_reminder_logs ("userId", created_at);
CREATE INDEX IF NOT EXISTS whatsapp_reminder_logs_appointmentId_idx ON public.whatsapp_reminder_logs ("appointmentId");
CREATE INDEX IF NOT EXISTS whatsapp_reminder_logs_phoneE164_created_at_idx ON public.whatsapp_reminder_logs ("phoneE164", created_at);

CREATE TABLE IF NOT EXISTS public.google_calendar_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  "googleAccountEmail" text NOT NULL,
  "calendarId" text NOT NULL DEFAULT 'primary',
  "encryptedAccessToken" text NOT NULL,
  "accessTokenIv" text NOT NULL,
  "accessTokenAuthTag" text NOT NULL,
  "encryptedRefreshToken" text NOT NULL,
  "refreshTokenIv" text NOT NULL,
  "refreshTokenAuthTag" text NOT NULL,
  "tokenExpiresAt" timestamptz(6) NOT NULL,
  "syncEnabled" boolean NOT NULL DEFAULT true,
  "autoCreateMeetLinks" boolean NOT NULL DEFAULT true,
  "syncToken" text,
  "lastSyncedAt" timestamptz(6),
  "lastSyncError" text,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

-- Lock down all tables against direct Supabase Data API (anon / authenticated) access
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_schedule_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acquisition_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_reminder_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_calendar_integrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users FROM anon, authenticated;
REVOKE ALL ON TABLE public.accounts FROM anon, authenticated;
REVOKE ALL ON TABLE public.password_reset_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.appointments FROM anon, authenticated;
REVOKE ALL ON TABLE public.subscriptions FROM anon, authenticated;
REVOKE ALL ON TABLE public.patients FROM anon, authenticated;
REVOKE ALL ON TABLE public.clinic_schedule_configs FROM anon, authenticated;
REVOKE ALL ON TABLE public.blocked_slots FROM anon, authenticated;
REVOKE ALL ON TABLE public.appointment_series FROM anon, authenticated;
REVOKE ALL ON TABLE public.clinical_notes FROM anon, authenticated;
REVOKE ALL ON TABLE public.acquisition_leads FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_reminder_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.google_calendar_integrations FROM anon, authenticated;
