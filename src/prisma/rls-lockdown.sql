-- Psiquia Supabase RLS Lockdown & DB-Level Overlap Constraint
--
-- Schema DDL (tables, columns, indexes) is managed exclusively by Prisma (`src/prisma/schema.prisma`).
-- Apply the Prisma schema/migrations first, then run this script in the Supabase SQL Editor
-- to lock down direct PostgREST (`anon` / `authenticated`) access across all 21 tables.
--
-- REGRA PARA TABELAS FUTURAS:
-- Toda tabela nova adicionada ao `src/prisma/schema.prisma` DEVE receber neste arquivo:
--   ALTER TABLE public.<tabela> ENABLE ROW LEVEL SECURITY;
--   REVOKE ALL ON TABLE public.<tabela> FROM anon, authenticated;

-- 1. Enable Row Level Security on every application table (no permissive policies => default deny)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_plan_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_refund_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.processed_stripe_events ENABLE ROW LEVEL SECURITY;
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
REVOKE ALL ON TABLE public.pix_plan_payments FROM anon, authenticated;
REVOKE ALL ON TABLE public.plan_refund_records FROM anon, authenticated;
REVOKE ALL ON TABLE public.processed_stripe_events FROM anon, authenticated;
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
-- Warning: re-running this section on a database that already has the constraint drops the
-- protection briefly between DROP and ADD and acquires a brief lock on `public.appointments`.
-- Read-only verification query:
--   SELECT conname, pg_get_constraintdef(oid)
--   FROM pg_constraint
--   WHERE conname = 'appointments_no_overlapping_active_slots';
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
