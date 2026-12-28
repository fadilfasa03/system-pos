-- Migration: 20261222040343_crm_ledger_revenue_view_and_auth

-- 20260607000001_harden_crm_metadata
ALTER TABLE public.customers ALTER COLUMN nomor_telepon DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.customer_loyalty_ledger (
    id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID        NOT NULL UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
    customer_id    UUID        NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    amount         NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    visits_count   INTEGER     NOT NULL DEFAULT 1 CHECK (visits_count >= 0),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.customer_loyalty_ledger ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS trg_on_transaction_finished ON transactions;
DROP FUNCTION IF EXISTS fn_recalculate_loyalty_tier_and_visits();

CREATE OR REPLACE FUNCTION fn_sync_transaction_to_ledger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.status = 'Done' AND NEW.customer_id IS NOT NULL THEN
        INSERT INTO customer_loyalty_ledger (transaction_id, customer_id, amount, visits_count)
        VALUES (NEW.id, NEW.customer_id, NEW.total_amount, 1)
        ON CONFLICT (transaction_id) DO UPDATE SET
            customer_id = EXCLUDED.customer_id,
            amount = EXCLUDED.amount;
    ELSIF NEW.status = 'Voided' THEN
        DELETE FROM customer_loyalty_ledger WHERE transaction_id = NEW.id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sync_transaction_ledger ON transactions;
CREATE TRIGGER trg_sync_transaction_ledger
AFTER INSERT OR UPDATE ON transactions
FOR EACH ROW EXECUTE FUNCTION fn_sync_transaction_to_ledger();

CREATE OR REPLACE FUNCTION fn_recalculate_customer_loyalty()
RETURNS TRIGGER AS $$
DECLARE
    v_omset NUMERIC(12,2);
    v_kunjungan INT;
    v_new_tier VARCHAR(20);
    v_cust_id UUID;
    v_exists BOOLEAN;
BEGIN
    v_cust_id := COALESCE(NEW.customer_id, OLD.customer_id);
    SELECT EXISTS(SELECT 1 FROM customers WHERE id = v_cust_id) INTO v_exists;
    IF NOT v_exists THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(SUM(amount), 0.00), COALESCE(SUM(visits_count), 0)
    INTO v_omset, v_kunjungan
    FROM customer_loyalty_ledger
    WHERE customer_id = v_cust_id;

    IF v_omset >= 5000000.00 AND v_kunjungan >= 25 THEN v_new_tier := 'Platinum';
    ELSIF v_omset >= 2000000.00 AND v_kunjungan >= 10 THEN v_new_tier := 'Gold';
    ELSE v_new_tier := 'Silver';
    END IF;

    UPDATE customers
    SET total_omset = v_omset,
        total_kunjungan = v_kunjungan,
        membership_tier = v_new_tier
    WHERE id = v_cust_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_recalculate_loyalty ON customer_loyalty_ledger;
CREATE TRIGGER trg_recalculate_loyalty
AFTER INSERT OR UPDATE OR DELETE ON customer_loyalty_ledger
FOR EACH ROW EXECUTE FUNCTION fn_recalculate_customer_loyalty();

CREATE OR REPLACE FUNCTION fn_enforce_customer_link_immutability()
RETURNS TRIGGER AS $$
DECLARE
    v_user_role VARCHAR(50);
BEGIN
    IF OLD.status = 'Done' AND OLD.customer_id IS NOT NULL THEN
        IF NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN
            BEGIN
                v_user_role := get_current_user_role();
            EXCEPTION WHEN OTHERS THEN
                v_user_role := 'Terapis';
            END;

            IF v_user_role <> 'Owner/Manager' THEN
                RAISE EXCEPTION 'UNAUTHORIZED: Customer link on finalized transactions can only be modified by Owner/Manager.';
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_customer_immutability ON transactions;
CREATE TRIGGER trg_enforce_customer_immutability
BEFORE UPDATE ON transactions
FOR EACH ROW EXECUTE FUNCTION fn_enforce_customer_link_immutability();

-- 20260607000002_preserve_customer_on_replay
CREATE OR REPLACE FUNCTION fn_preserve_transaction_customer_link()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.customer_id IS NOT NULL AND NEW.customer_id IS NULL THEN
        NEW.customer_id := OLD.customer_id;
    END IF;
    IF OLD.customer_name IS NOT NULL AND NEW.customer_name IS NULL THEN
        NEW.customer_name := OLD.customer_name;
    END IF;
    IF OLD.customer_phone IS NOT NULL AND NEW.customer_phone IS NULL THEN
        NEW.customer_phone := OLD.customer_phone;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_preserve_customer_link ON transactions;
CREATE TRIGGER trg_preserve_customer_link
BEFORE UPDATE ON transactions
FOR EACH ROW EXECUTE FUNCTION fn_preserve_transaction_customer_link();

-- 20260609000001_hybrid_revenue_view (with security_invoker = true)
CREATE OR REPLACE VIEW v_daily_revenue WITH (security_invoker = true) AS
SELECT 
  (created_at AT TIME ZONE 'Asia/Jakarta')::date::text AS date,
  SUM(total_amount)::numeric AS total
FROM transactions
WHERE status = 'Done'
GROUP BY (created_at AT TIME ZONE 'Asia/Jakarta')::date;

GRANT SELECT ON v_daily_revenue TO authenticated, service_role;

-- 20260610000000_database_driven_auth
ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(100) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_salt VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Seed default cashier (kasir / kasirpassword)
INSERT INTO users (id, email, username, nama_lengkap, role, password_salt, password_hash, is_active)
VALUES (
    'e0000000-0000-0000-0000-000000000000',
    'kasir@fenina.com',
    'kasir',
    'Kasir Fenina',
    'Kasir/Front Desk',
    '9f72b64d1f2e4a8b',
    '315a8c4f14ed9b2bf09fb48af8be56a0aead98230f273a5a7cce2538a278856d',
    TRUE
) ON CONFLICT (email) DO UPDATE
SET username = EXCLUDED.username,
    password_salt = EXCLUDED.password_salt,
    password_hash = EXCLUDED.password_hash;

-- Seed default owner (owner / ownerpassword)
INSERT INTO users (id, email, username, nama_lengkap, role, password_salt, password_hash, is_active)
VALUES (
    'e0000000-0000-0000-0000-000000000001',
    'owner@fenina.com',
    'owner',
    'Owner Utama',
    'Owner/Manager',
    '5c91a32b8e0f1d7a',
    '75e2c1fb2e2554f62b188ae39a1469e573d6c3744e550048cff47f4584a701b5',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- Seed generic role-based terminal users
INSERT INTO users (id, email, username, nama_lengkap, role, password_salt, password_hash, is_active)
VALUES (
    'e0000000-0000-0000-0000-000000000002',
    'cashier-terminal@fenina.com',
    'cashier_terminal',
    'Terminal Kasir',
    'Kasir/Front Desk',
    'dummy_salt',
    'dummy_hash',
    TRUE
) ON CONFLICT (id) DO NOTHING;

INSERT INTO users (id, email, username, nama_lengkap, role, password_salt, password_hash, is_active)
VALUES (
    'e0000000-0000-0000-0000-000000000003',
    'owner-terminal@fenina.com',
    'owner_terminal',
    'Terminal Owner',
    'Owner/Manager',
    'dummy_salt',
    'dummy_hash',
    TRUE
) ON CONFLICT (id) DO NOTHING;

-- Backfill legacy simulator rows so NOT NULL succeeds
UPDATE users
SET username = COALESCE(username, split_part(email, '@', 1)),
    password_salt = COALESCE(password_salt, 'legacy_salt'),
    password_hash = COALESCE(password_hash, 'legacy_disabled_hash')
WHERE username IS NULL OR password_hash IS NULL OR password_salt IS NULL;

ALTER TABLE users ALTER COLUMN username SET NOT NULL;
ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL;
ALTER TABLE users ALTER COLUMN password_salt SET NOT NULL;

CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_update_users_timestamp ON users;
CREATE TRIGGER trg_update_users_timestamp
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION update_modified_column();
