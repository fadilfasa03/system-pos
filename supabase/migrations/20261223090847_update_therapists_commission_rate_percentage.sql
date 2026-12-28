-- Migration: 20261223090847_update_therapists_commission_rate_percentage

UPDATE public.therapists
SET commission_rate = 0
WHERE commission_rate > 100 OR commission_rate < 0;

ALTER TABLE public.therapists
  DROP CONSTRAINT IF EXISTS therapists_commission_rate_check;

ALTER TABLE public.therapists
  ADD CONSTRAINT chk_therapists_commission_rate_pct
  CHECK (commission_rate >= 0 AND commission_rate <= 100);

COMMENT ON COLUMN public.therapists.commission_rate IS
  'Persentase komisi kapster (0-100%) dihitung dari subtotal layanan sebelum diskon.';

CREATE OR REPLACE VIEW public.v_kapster_commission_summary
WITH (security_invoker = true) AS
SELECT
  t.id AS therapist_id,
  t.nama AS therapist_name,
  t.commission_rate,
  t.is_active,
  COUNT(tx.id) FILTER (WHERE tx.status = 'Done') AS total_jobs,
  COALESCE(SUM(tx.total_amount + COALESCE(tx.discount_amount, 0)) FILTER (WHERE tx.status = 'Done'), 0) AS total_subtotal_before_discount,
  COALESCE(SUM(tx.total_amount) FILTER (WHERE tx.status = 'Done'), 0) AS total_net_revenue,
  COALESCE(
    SUM(ROUND((tx.total_amount + COALESCE(tx.discount_amount, 0)) * (t.commission_rate / 100.0)))
    FILTER (WHERE tx.status = 'Done'),
    0
  ) AS total_commission
FROM public.therapists t
LEFT JOIN public.transactions tx ON tx.therapist_id = t.id
GROUP BY t.id, t.nama, t.commission_rate, t.is_active;

NOTIFY pgrst, 'reload schema';
