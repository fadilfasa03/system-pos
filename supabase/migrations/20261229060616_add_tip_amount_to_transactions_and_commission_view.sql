-- Add tip_amount to transactions (100% kapster tip; excluded from revenue, commission %, loyalty, and cash drawer)
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS tip_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_non_negative_tip'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT chk_non_negative_tip CHECK (tip_amount >= 0);
  END IF;
END $$;

-- Update v_kapster_commission_summary to expose total_tip and total_payout (total_commission + total_tip)
CREATE OR REPLACE VIEW public.v_kapster_commission_summary
WITH (security_invoker = true) AS
WITH tx_service_totals AS (
  SELECT
    tx.id,
    tx.therapist_id,
    tx.status,
    tx.total_amount,
    COALESCE(tx.tip_amount, 0) AS tip_amount,
    CASE
      WHEN EXISTS (SELECT 1 FROM public.transaction_items ti WHERE ti.transaction_id = tx.id) THEN
        COALESCE((
          SELECT SUM(ti.price_at_sale * ti.quantity)
          FROM public.transaction_items ti
          JOIN public.services s ON s.id = ti.service_id
          WHERE ti.transaction_id = tx.id
            AND s.item_type <> 'retail'
        ), 0)
      ELSE
        tx.total_amount + COALESCE(tx.discount_amount, 0)
    END AS service_subtotal_before_discount
  FROM public.transactions tx
)
SELECT
  t.id AS therapist_id,
  t.nama AS therapist_name,
  t.commission_rate,
  t.is_active,
  COUNT(tx.id) FILTER (WHERE tx.status = 'Done' AND tx.service_subtotal_before_discount > 0) AS total_jobs,
  COALESCE(SUM(tx.service_subtotal_before_discount) FILTER (WHERE tx.status = 'Done' AND tx.service_subtotal_before_discount > 0), 0) AS total_subtotal_before_discount,
  COALESCE(SUM(tx.total_amount) FILTER (WHERE tx.status = 'Done' AND tx.service_subtotal_before_discount > 0), 0) AS total_net_revenue,
  COALESCE(SUM(ROUND(tx.service_subtotal_before_discount * (t.commission_rate / 100.0))) FILTER (WHERE tx.status = 'Done' AND tx.service_subtotal_before_discount > 0), 0) AS total_commission,
  COALESCE(SUM(tx.tip_amount) FILTER (WHERE tx.status = 'Done'), 0) AS total_tip,
  COALESCE(SUM(ROUND(tx.service_subtotal_before_discount * (t.commission_rate / 100.0))) FILTER (WHERE tx.status = 'Done' AND tx.service_subtotal_before_discount > 0), 0)
    + COALESCE(SUM(tx.tip_amount) FILTER (WHERE tx.status = 'Done'), 0) AS total_payout
FROM public.therapists t
LEFT JOIN tx_service_totals tx ON tx.therapist_id = t.id
GROUP BY t.id, t.nama, t.commission_rate, t.is_active;
