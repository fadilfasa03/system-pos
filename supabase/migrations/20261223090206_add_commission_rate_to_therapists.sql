-- Migration: 20261223090206_add_commission_rate_to_therapists

ALTER TABLE public.therapists
  ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (commission_rate >= 0);

NOTIFY pgrst, 'reload schema';
