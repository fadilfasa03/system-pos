-- Migration: 20261228033830_allow_zero_duration_for_retail_services

ALTER TABLE public.services
  DROP CONSTRAINT IF EXISTS chk_positive_duration;

ALTER TABLE public.services
  ADD CONSTRAINT chk_positive_duration
  CHECK (
    (item_type = 'retail' AND duration_minutes >= 0)
    OR (item_type <> 'retail' AND duration_minutes > 0)
  );
