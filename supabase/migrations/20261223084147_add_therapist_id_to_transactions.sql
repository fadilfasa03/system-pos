-- Migration: 20261223084147_add_therapist_id_to_transactions

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS therapist_id UUID REFERENCES public.therapists(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_transactions_therapist_id
  ON public.transactions (therapist_id);

CREATE INDEX IF NOT EXISTS idx_transactions_therapist_done_created
  ON public.transactions (therapist_id, created_at)
  WHERE status = 'Done' AND therapist_id IS NOT NULL;

-- Backfill existing transactions linked to an appointment
UPDATE public.transactions t
SET therapist_id = a.therapist_id
FROM public.appointments a
WHERE t.appointment_id = a.id
  AND t.therapist_id IS NULL;

NOTIFY pgrst, 'reload schema';
