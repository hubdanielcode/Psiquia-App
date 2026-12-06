-- Marcaí Supabase PostgreSQL Schema + Row-Level Security Lockdown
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

CREATE TABLE IF NOT EXISTS public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  date timestamptz(6) NOT NULL,
  "isPaid" boolean NOT NULL DEFAULT false,
  "priceCents" integer,
  phone text,
  notes text,
  "userId" uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  updated_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS appointments_userId_date_idx ON public.appointments ("userId", date);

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

-- Lock down all tables against direct Supabase Data API (anon / authenticated) access
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.users FROM anon, authenticated;
REVOKE ALL ON TABLE public.accounts FROM anon, authenticated;
REVOKE ALL ON TABLE public.password_reset_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.appointments FROM anon, authenticated;
REVOKE ALL ON TABLE public.subscriptions FROM anon, authenticated;
