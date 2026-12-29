-- Add closing_notes to cash_shifts for shift cash variance explanations
-- and indexes to speed up Rekap Shift date-range queries and per-shift transaction rollups.

ALTER TABLE public.cash_shifts
  ADD COLUMN IF NOT EXISTS closing_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_cash_shifts_start_time_desc
  ON public.cash_shifts (start_time DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_shift_id
  ON public.transactions (shift_id)
  WHERE shift_id IS NOT NULL;
