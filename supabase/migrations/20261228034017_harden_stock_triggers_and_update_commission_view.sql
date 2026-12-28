-- Migration: 20261228034017_harden_stock_triggers_and_update_commission_view

-- 1. Revoke direct API/RPC execute grants on internal trigger functions
REVOKE ALL ON FUNCTION public.fn_log_initial_retail_stock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_deduct_retail_stock_on_sale() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_restore_retail_stock_on_void() FROM PUBLIC, anon, authenticated;

-- 2. Update v_kapster_commission_summary so SQL view matches services-only commission rule
CREATE OR REPLACE VIEW public.v_kapster_commission_summary
WITH (security_invoker = true) AS
WITH tx_service_totals AS (
  SELECT
    tx.id,
    tx.therapist_id,
    tx.status,
    tx.total_amount,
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
  COALESCE(SUM(ROUND(tx.service_subtotal_before_discount * (t.commission_rate / 100.0))) FILTER (WHERE tx.status = 'Done' AND tx.service_subtotal_before_discount > 0), 0) AS total_commission
FROM public.therapists t
LEFT JOIN tx_service_totals tx ON tx.therapist_id = t.id
GROUP BY t.id, t.nama, t.commission_rate, t.is_active;
