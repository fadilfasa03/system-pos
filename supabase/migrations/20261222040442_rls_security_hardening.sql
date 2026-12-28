-- Migration: 20261222040442_rls_security_hardening

-- Task 1: Harden get_current_user_role()
CREATE OR REPLACE FUNCTION get_current_user_role()
RETURNS VARCHAR AS $$
DECLARE
  v_role TEXT;
BEGIN
  v_role := COALESCE(
    current_setting('request.jwt.claims', true)::json->'user_metadata'->>'role',
    'anonymous'
  );
  IF v_role NOT IN ('Owner/Manager', 'Kasir/Front Desk') THEN
    RETURN 'anonymous';
  END IF;
  RETURN v_role;
END;
$$ LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public;

-- Task 2: Users table RLS + Secure RPCs
CREATE OR REPLACE FUNCTION get_user_salt(p_identifier TEXT)
RETURNS TABLE(salt TEXT, is_active BOOLEAN, role TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT password_salt::TEXT, is_active, role
  FROM users
  WHERE username = p_identifier OR email = p_identifier
  LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION get_user_salt(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION verify_user_credentials(
  p_identifier TEXT,
  p_computed_hash TEXT
)
RETURNS TABLE(
  id UUID,
  email TEXT,
  username TEXT,
  nama_lengkap TEXT,
  role TEXT,
  is_active BOOLEAN,
  created_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, email, username::TEXT, nama_lengkap::TEXT, role::TEXT, is_active, created_at
  FROM users
  WHERE (username = p_identifier OR email = p_identifier)
    AND password_hash = p_computed_hash
    AND is_active = TRUE
  LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION verify_user_credentials(TEXT, TEXT) TO anon, authenticated;

DROP POLICY IF EXISTS "Allow users to update their own profile" ON public.users;
DROP POLICY IF EXISTS "Owner full control on users" ON public.users;
DROP POLICY IF EXISTS "Kasir can read own profile" ON public.users;

CREATE POLICY "Owner full control on users"
ON public.users FOR ALL TO authenticated
USING (get_current_user_role() = 'Owner/Manager')
WITH CHECK (get_current_user_role() = 'Owner/Manager');

CREATE POLICY "Kasir can read own profile"
ON public.users FOR SELECT TO authenticated
USING (
  get_current_user_role() = 'Kasir/Front Desk'
  AND username = current_setting('request.jwt.claims', true)::json->'user_metadata'->>'username'
);

-- Task 3: Terminal model policies (cash_shifts, transactions, transaction_items)
DROP POLICY IF EXISTS "Cashiers can manage their shifts" ON public.cash_shifts;
DROP POLICY IF EXISTS "Owner full access on Cash Shifts" ON public.cash_shifts;
DROP POLICY IF EXISTS "Kasir can manage Cash Shifts" ON public.cash_shifts;

CREATE POLICY "Owner full access on Cash Shifts"
ON public.cash_shifts FOR ALL TO authenticated
USING (get_current_user_role() = 'Owner/Manager')
WITH CHECK (get_current_user_role() = 'Owner/Manager');

CREATE POLICY "Kasir can manage Cash Shifts"
ON public.cash_shifts FOR ALL TO authenticated
USING (get_current_user_role() = 'Kasir/Front Desk')
WITH CHECK (get_current_user_role() = 'Kasir/Front Desk');

DROP POLICY IF EXISTS "Secure insert for authenticated cashiers" ON public.transactions;
DROP POLICY IF EXISTS "Manage transactions based on role" ON public.transactions;
DROP POLICY IF EXISTS "Owner full access on Transactions" ON public.transactions;
DROP POLICY IF EXISTS "Kasir can handle POS Checkout" ON public.transactions;

CREATE POLICY "Manage transactions based on role"
ON public.transactions FOR ALL TO authenticated
USING (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'))
WITH CHECK (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'));

DROP POLICY IF EXISTS "Secure authenticated insert for transaction_items" ON public.transaction_items;
DROP POLICY IF EXISTS "Manage transaction items based on role" ON public.transaction_items;
DROP POLICY IF EXISTS "Owner full access on Transaction Items" ON public.transaction_items;
DROP POLICY IF EXISTS "Kasir can list/add Cart Items" ON public.transaction_items;

CREATE POLICY "Manage transaction items based on role"
ON public.transaction_items FOR ALL TO authenticated
USING (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'))
WITH CHECK (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'));

-- Customers, appointments, audit_logs, customer_loyalty_ledger RLS
DROP POLICY IF EXISTS "Manage customers based on role" ON public.customers;
CREATE POLICY "Manage customers based on role"
ON public.customers FOR ALL TO authenticated
USING (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'))
WITH CHECK (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'));

DROP POLICY IF EXISTS "Manage appointments based on role" ON public.appointments;
CREATE POLICY "Manage appointments based on role"
ON public.appointments FOR ALL TO authenticated
USING (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'))
WITH CHECK (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'));

DROP POLICY IF EXISTS "Owner full control on audit_logs" ON public.audit_logs;
CREATE POLICY "Owner full control on audit_logs"
ON public.audit_logs FOR ALL TO authenticated
USING (get_current_user_role() = 'Owner/Manager')
WITH CHECK (get_current_user_role() = 'Owner/Manager');

DROP POLICY IF EXISTS "Manage loyalty ledger based on role" ON public.customer_loyalty_ledger;
CREATE POLICY "Manage loyalty ledger based on role"
ON public.customer_loyalty_ledger FOR ALL TO authenticated
USING (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'))
WITH CHECK (get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'));

-- Task 4: services, discounts, therapists, telemetry_logs
DROP POLICY IF EXISTS "Manage services based on role" ON public.services;
DROP POLICY IF EXISTS "Owner can edit catalog" ON public.services;
DROP POLICY IF EXISTS "Kasir and Terapis can read services list" ON public.services;
DROP POLICY IF EXISTS "Owner can manage services" ON public.services;
DROP POLICY IF EXISTS "Kasir can read services catalog" ON public.services;

CREATE POLICY "Owner can manage services"
ON public.services FOR ALL TO authenticated
USING (get_current_user_role() = 'Owner/Manager')
WITH CHECK (get_current_user_role() = 'Owner/Manager');

CREATE POLICY "Kasir can read services catalog"
ON public.services FOR SELECT TO authenticated
USING (get_current_user_role() = 'Kasir/Front Desk');

DROP POLICY IF EXISTS "Manage discounts based on role" ON public.discounts;
DROP POLICY IF EXISTS "Owner full control on Discounts" ON public.discounts;
DROP POLICY IF EXISTS "Kasir can read Discounts list" ON public.discounts;
DROP POLICY IF EXISTS "Owner can manage discounts" ON public.discounts;
DROP POLICY IF EXISTS "Kasir can read discounts" ON public.discounts;

CREATE POLICY "Owner can manage discounts"
ON public.discounts FOR ALL TO authenticated
USING (get_current_user_role() = 'Owner/Manager')
WITH CHECK (get_current_user_role() = 'Owner/Manager');

CREATE POLICY "Kasir can read discounts"
ON public.discounts FOR SELECT TO authenticated
USING (get_current_user_role() = 'Kasir/Front Desk');

DROP POLICY IF EXISTS "Manage therapists based on role" ON public.therapists;
DROP POLICY IF EXISTS "Owner full control on Therapists" ON public.therapists;
DROP POLICY IF EXISTS "Kasir can read Therapists list" ON public.therapists;
DROP POLICY IF EXISTS "Owner can manage therapists" ON public.therapists;
DROP POLICY IF EXISTS "Kasir can read therapists" ON public.therapists;

CREATE POLICY "Owner can manage therapists"
ON public.therapists FOR ALL TO authenticated
USING (get_current_user_role() = 'Owner/Manager')
WITH CHECK (get_current_user_role() = 'Owner/Manager');

CREATE POLICY "Kasir can read therapists"
ON public.therapists FOR SELECT TO authenticated
USING (get_current_user_role() = 'Kasir/Front Desk');

DROP POLICY IF EXISTS "Enable insert for all users" ON public.telemetry_logs;
DROP POLICY IF EXISTS "Secure authenticated insert for telemetry_logs" ON public.telemetry_logs;
DROP POLICY IF EXISTS "Enable select for authenticated users" ON public.telemetry_logs;
DROP POLICY IF EXISTS "Authenticated insert for telemetry_logs" ON public.telemetry_logs;
DROP POLICY IF EXISTS "Owner can read telemetry logs" ON public.telemetry_logs;

CREATE POLICY "Authenticated insert for telemetry_logs"
ON public.telemetry_logs FOR INSERT TO authenticated
WITH CHECK (id IS NOT NULL);

CREATE POLICY "Owner can read telemetry logs"
ON public.telemetry_logs FOR SELECT TO authenticated
USING (get_current_user_role() = 'Owner/Manager');

-- Task 5: SECURITY INVOKER on upsert_transaction + Owner guard on integrity RPCs
ALTER FUNCTION public.upsert_transaction(jsonb) SECURITY INVOKER;

CREATE OR REPLACE FUNCTION check_orphan_transaction_items()
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF get_current_user_role() <> 'Owner/Manager' THEN
    RAISE EXCEPTION 'Access denied: Owner only function';
  END IF;
  RETURN (
    SELECT json_build_object('count', COUNT(ti.id))
    FROM transaction_items ti
    LEFT JOIN transactions t ON t.id = ti.transaction_id
    WHERE t.id IS NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION check_stale_drafts()
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF get_current_user_role() <> 'Owner/Manager' THEN
    RAISE EXCEPTION 'Access denied: Owner only function';
  END IF;
  RETURN (
    SELECT json_build_object('count', COUNT(id))
    FROM transactions
    WHERE status = 'Draft' AND created_at < NOW() - INTERVAL '1 hour'
  );
END;
$$;

CREATE OR REPLACE FUNCTION check_zero_amount_transactions()
RETURNS JSON LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF get_current_user_role() <> 'Owner/Manager' THEN
    RAISE EXCEPTION 'Access denied: Owner only function';
  END IF;
  RETURN (
    SELECT json_build_object('count', COUNT(id))
    FROM transactions
    WHERE status = 'Done' AND total_amount <= 0
  );
END;
$$;

-- Task 6: Audit trail operator identity
CREATE OR REPLACE FUNCTION set_current_operator(p_operator_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.current_operator_id', p_operator_id::TEXT, false);
END;
$$;
GRANT EXECUTE ON FUNCTION set_current_operator(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION fn_log_table_activity()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user_id UUID;
BEGIN
    IF TG_TABLE_NAME = 'transactions' THEN
        v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.processed_by ELSE NEW.processed_by END;
    ELSIF TG_TABLE_NAME = 'cash_shifts' THEN
        v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.cashier_id ELSE NEW.cashier_id END;
    ELSE
        BEGIN
            v_user_id := current_setting('app.current_operator_id', true)::UUID;
        EXCEPTION WHEN OTHERS THEN
            v_user_id := NULL;
        END;
        IF v_user_id IS NULL THEN
            BEGIN
                v_user_id := auth.uid();
            EXCEPTION WHEN OTHERS THEN
                v_user_id := NULL;
            END;
        END IF;
    END IF;

    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_logs (table_name, record_id, action, new_value, performed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', row_to_json(NEW)::JSONB, v_user_id);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_logs (table_name, record_id, action, old_value, new_value, performed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', row_to_json(OLD)::JSONB, row_to_json(NEW)::JSONB, v_user_id);
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO audit_logs (table_name, record_id, action, old_value, performed_by)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', row_to_json(OLD)::JSONB, v_user_id);
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;
