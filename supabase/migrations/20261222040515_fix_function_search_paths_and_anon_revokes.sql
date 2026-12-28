-- Migration: 20261222040515_fix_function_search_paths_and_anon_revokes

-- Lock down search_path on all public functions
ALTER FUNCTION public.fn_prevent_appointment_overlap() SET search_path = public;
ALTER FUNCTION public.fn_recalculate_and_validate_transaction_total() SET search_path = public;
ALTER FUNCTION public.fn_sync_transaction_to_ledger() SET search_path = public;
ALTER FUNCTION public.fn_recalculate_customer_loyalty() SET search_path = public;
ALTER FUNCTION public.fn_enforce_customer_link_immutability() SET search_path = public;
ALTER FUNCTION public.fn_preserve_transaction_customer_link() SET search_path = public;
ALTER FUNCTION public.update_modified_column() SET search_path = public;
ALTER FUNCTION public.upsert_transaction(jsonb) SET search_path = public;

-- Revoke anon execute on internal/admin SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.check_orphan_transaction_items() FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_orphan_transaction_items() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.check_stale_drafts() FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_stale_drafts() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.check_zero_amount_transactions() FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_zero_amount_transactions() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.fn_log_table_activity() FROM anon, authenticated, PUBLIC;
