-- Psiquia Supabase RLS Lockdown & DB-Level Overlap Constraint
--
-- Schema DDL (tables, columns, indexes) is managed exclusively by Prisma (`prisma/schema.prisma`).
-- Run `npx prisma db push` (or Prisma migrations) first, then run this script in Supabase SQL Editor
-- to lock down direct PostgREST (`anon` / `authenticated`) access across all 18 tables.

-- 1. Enable Row Level Security on every application table (no permissive policies => default deny)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_schedule_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointment_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_document_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acquisition_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_reminder_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.google_calendar_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.professional_reviews ENABLE ROW LEVEL SECURITY;

-- 2. Revoke all direct table privileges from Supabase Data API roles
REVOKE ALL ON TABLE public.users FROM anon, authenticated;
REVOKE ALL ON TABLE public.accounts FROM anon, authenticated;
REVOKE ALL ON TABLE public.password_reset_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.email_verification_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.appointments FROM anon, authenticated;
REVOKE ALL ON TABLE public.subscriptions FROM anon, authenticated;
REVOKE ALL ON TABLE public.patients FROM anon, authenticated;
REVOKE ALL ON TABLE public.clinic_schedule_configs FROM anon, authenticated;
REVOKE ALL ON TABLE public.blocked_slots FROM anon, authenticated;
REVOKE ALL ON TABLE public.appointment_series FROM anon, authenticated;
REVOKE ALL ON TABLE public.clinical_notes FROM anon, authenticated;
REVOKE ALL ON TABLE public.clinical_documents FROM anon, authenticated;
REVOKE ALL ON TABLE public.clinical_document_delivery_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.acquisition_leads FROM anon, authenticated;
REVOKE ALL ON TABLE public.whatsapp_reminder_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.google_calendar_integrations FROM anon, authenticated;
REVOKE ALL ON TABLE public.ai_usage_logs FROM anon, authenticated;
REVOKE ALL ON TABLE public.professional_reviews FROM anon, authenticated;

-- 3. Optional defense-in-depth PostgreSQL exclusion constraint against double-booking
-- (Application actions already serialize bookings via `pg_advisory_xact_lock` inside `$transaction`.)
CREATE EXTENSION IF NOT EXISTS btree_gist;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_overlapping_active_slots'
  ) THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_no_overlapping_active_slots
      EXCLUDE USING gist (
        "userId" WITH =,
        tstzrange(date, date + make_interval(mins => GREATEST(15, "durationMinutes")), '[)') WITH &&
      )
      WHERE ("confirmationStatus" <> 'CANCELLED');
  END IF;
END $$;
