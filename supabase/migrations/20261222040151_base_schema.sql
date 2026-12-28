-- Migration: 20261222040151_base_schema

-- Enable UUID Extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Table: users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    nama_lengkap VARCHAR(150) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    role VARCHAR(50) NOT NULL CONSTRAINT chk_user_role CHECK (role IN ('Owner/Manager', 'Kasir/Front Desk')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- 1b. Table: therapists
CREATE TABLE IF NOT EXISTS therapists (
    id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    nama       VARCHAR(150) NOT NULL,
    is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_therapists_active ON therapists (is_active, nama) WHERE is_active = TRUE;
ALTER TABLE therapists ENABLE ROW LEVEL SECURITY;

-- 1c. Table: discounts
CREATE TABLE IF NOT EXISTS discounts (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    nama        VARCHAR(100) NOT NULL,
    tipe        VARCHAR(20) NOT NULL CHECK (tipe IN ('percentage', 'nominal')),
    nilai       NUMERIC(12,2) NOT NULL CHECK (nilai > 0),
    is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE discounts ENABLE ROW LEVEL SECURITY;

-- 2. Table: customers
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama_lengkap VARCHAR(150) NOT NULL,
    nomor_telepon VARCHAR(14) NOT NULL UNIQUE CONSTRAINT chk_clean_phone CHECK (nomor_telepon ~ '^[0-9]{10,14}$'),
    discount_id UUID REFERENCES discounts(id) ON DELETE SET NULL,
    catatan_khusus TEXT NULL,
    membership_tier VARCHAR(20) NOT NULL DEFAULT 'Silver' CONSTRAINT chk_membership_tier CHECK (membership_tier IN ('Silver', 'Gold', 'Platinum')),
    total_omset NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    total_kunjungan INTEGER NOT NULL DEFAULT 0 CONSTRAINT chk_visits_non_negative CHECK (total_kunjungan >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

-- 3. Table: services
CREATE TABLE IF NOT EXISTS services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama_layanan VARCHAR(150) NOT NULL,
    harga_jual NUMERIC(12,2) NOT NULL CONSTRAINT chk_positive_service_price CHECK (harga_jual > 0),
    kategori VARCHAR(100) NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 60 CONSTRAINT chk_positive_duration CHECK (duration_minutes > 0),
    description TEXT NULL,
    available_offline BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE services ENABLE ROW LEVEL SECURITY;

-- 4. Table: appointments
CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id  UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    therapist_id UUID NOT NULL REFERENCES therapists(id) ON DELETE RESTRICT,
    service_id   UUID NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    appointment_ts TIMESTAMPTZ NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Scheduled' CONSTRAINT chk_appointment_status CHECK (status IN ('Scheduled', 'In Progress', 'Done', 'Cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

-- 5. Table: cash_shifts
CREATE TABLE IF NOT EXISTS cash_shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cashier_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    end_time TIMESTAMPTZ,
    starting_cash NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    expected_cash NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    actual_cash NUMERIC(12,2),
    status VARCHAR(20) NOT NULL DEFAULT 'Open' CONSTRAINT chk_shift_status CHECK (status IN ('Open', 'Closed'))
);
ALTER TABLE cash_shifts ENABLE ROW LEVEL SECURITY;

-- 6. Table: transactions
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    appointment_id UUID NULL REFERENCES appointments(id) ON DELETE SET NULL,
    processed_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    payment_method VARCHAR(30) NOT NULL CONSTRAINT chk_payment_method CHECK (payment_method IN ('Cash', 'QRIS', 'Bank Transfer')),
    offline_sender VARCHAR(100) NULL,
    offline_media VARCHAR(512) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Draft' CONSTRAINT chk_transaction_status CHECK (status IN ('Draft', 'Done', 'Voided')),
    voided_by UUID REFERENCES users(id) ON DELETE SET NULL,
    voided_at TIMESTAMPTZ,
    void_reason TEXT,
    total_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    discount_id UUID REFERENCES discounts(id) ON DELETE SET NULL,
    discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
    shift_id UUID REFERENCES cash_shifts(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    synchronized_at TIMESTAMPTZ NULL
);
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;

-- 7. Table: transaction_items
CREATE TABLE IF NOT EXISTS transaction_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
    price_at_sale NUMERIC(12,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE transaction_items ENABLE ROW LEVEL SECURITY;

-- 8. Table: audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name VARCHAR(100) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(20) NOT NULL CHECK (action IN ('INSERT','UPDATE','DELETE')),
    old_value JSONB,
    new_value JSONB,
    performed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers (nomor_telepon);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers USING GIN (to_tsvector('indonesian', nama_lengkap));
CREATE INDEX IF NOT EXISTS idx_services_catalog ON services (nama_layanan, kategori);
CREATE INDEX IF NOT EXISTS idx_transactions_dashboard ON transactions (status, created_at) WHERE status = 'Done';

-- Helper function
CREATE OR REPLACE FUNCTION get_current_user_role()
RETURNS VARCHAR AS $$
BEGIN
    RETURN COALESCE(
        current_setting('request.jwt.claims', true)::json->'user_metadata'->>'role',
        'Terapis'
    );
END;
$$ LANGUAGE plpgsql;

-- Triggers
CREATE OR REPLACE FUNCTION fn_recalculate_loyalty_tier_and_visits()
RETURNS TRIGGER AS $$
DECLARE
    v_omset NUMERIC(12,2);
    v_kunjungan INT;
    v_new_tier VARCHAR(20);
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'Done' THEN
            UPDATE customers
            SET total_omset = total_omset + NEW.total_amount,
                total_kunjungan = total_kunjungan + 1
            WHERE id = NEW.customer_id
            RETURNING total_omset, total_kunjungan INTO v_omset, v_kunjungan;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.status = 'Done' AND OLD.status <> 'Done' THEN
            UPDATE customers
            SET total_omset = total_omset + NEW.total_amount,
                total_kunjungan = total_kunjungan + 1
            WHERE id = NEW.customer_id
            RETURNING total_omset, total_kunjungan INTO v_omset, v_kunjungan;
        ELSIF NEW.status = 'Voided' AND OLD.status = 'Done' THEN
            UPDATE customers
            SET total_omset = total_omset - NEW.total_amount,
                total_kunjungan = total_kunjungan - 1
            WHERE id = NEW.customer_id
            RETURNING total_omset, total_kunjungan INTO v_omset, v_kunjungan;
        END IF;
    END IF;

    IF v_omset IS NOT NULL THEN
        IF (v_omset >= 5000000.00 AND v_kunjungan >= 25) THEN
            v_new_tier := 'Platinum';
        ELSIF (v_omset >= 2000000.00 AND v_kunjungan >= 10) THEN
            v_new_tier := 'Gold';
        ELSE
            v_new_tier := 'Silver';
        END IF;

        UPDATE customers
        SET membership_tier = v_new_tier
        WHERE id = NEW.customer_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_on_transaction_finished ON transactions;
CREATE TRIGGER trg_on_transaction_finished
AFTER INSERT OR UPDATE ON transactions
FOR EACH ROW
WHEN (NEW.status IN ('Done', 'Voided'))
EXECUTE FUNCTION fn_recalculate_loyalty_tier_and_visits();

CREATE OR REPLACE FUNCTION fn_prevent_appointment_overlap()
RETURNS TRIGGER AS $$
DECLARE
    v_service_duration INT;
    v_overlap_exists BOOLEAN;
    v_therapist_name VARCHAR(150);
BEGIN
    SELECT duration_minutes INTO v_service_duration FROM services WHERE id = NEW.service_id;
    IF v_service_duration IS NULL THEN
        v_service_duration := 60;
    END IF;

    SELECT nama INTO v_therapist_name FROM therapists WHERE id = NEW.therapist_id;

    SELECT EXISTS (
        SELECT 1 
        FROM appointments a
        JOIN services s ON a.service_id = s.id
        WHERE a.therapist_id = NEW.therapist_id
          AND a.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
          AND a.status <> 'Cancelled'
          AND NEW.status <> 'Cancelled'
          AND NEW.appointment_ts < a.appointment_ts + (s.duration_minutes * INTERVAL '1 minute')
          AND a.appointment_ts < NEW.appointment_ts + (v_service_duration * INTERVAL '1 minute')
    ) INTO v_overlap_exists;

    IF v_overlap_exists THEN
        RAISE EXCEPTION 'Database Overlap Constraint: Terapis % sudah memiliki agenda aktif pada jam tersebut!', COALESCE(v_therapist_name, NEW.therapist_id::text);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_on_appointment_overlap_check ON appointments;
CREATE TRIGGER trg_on_appointment_overlap_check
BEFORE INSERT OR UPDATE ON appointments
FOR EACH ROW
EXECUTE FUNCTION fn_prevent_appointment_overlap();

CREATE OR REPLACE FUNCTION fn_recalculate_and_validate_transaction_total()
RETURNS TRIGGER AS $$
DECLARE
    v_items_subtotal NUMERIC(12,2);
    v_discount_val NUMERIC(12,2) := 0.00;
    v_discount_type VARCHAR(20) := 'percentage';
    v_discount_amount NUMERIC(12,2) := 0.00;
    v_has_items BOOLEAN;
BEGIN
    IF NEW.status = 'Done' THEN
        SELECT EXISTS (
            SELECT 1 FROM transaction_items WHERE transaction_id = NEW.id
        ) INTO v_has_items;

        IF v_has_items THEN
            SELECT COALESCE(SUM(s.harga_jual), 0.00) INTO v_items_subtotal
            FROM transaction_items ti
            JOIN services s ON ti.service_id = s.id
            WHERE ti.transaction_id = NEW.id;

            IF NEW.discount_id IS NOT NULL THEN
                SELECT nilai, tipe INTO v_discount_val, v_discount_type
                FROM discounts
                WHERE id = NEW.discount_id AND is_active = TRUE;

                IF FOUND THEN
                    IF v_discount_type = 'percentage' THEN
                        v_discount_amount := ROUND(v_items_subtotal * v_discount_val / 100);
                    ELSE
                        v_discount_amount := ROUND(v_discount_val);
                    END IF;
                END IF;
            END IF;

            NEW.discount_amount := v_discount_amount;
            NEW.total_amount := ROUND(v_items_subtotal - v_discount_amount);
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_transaction_total ON transactions;
CREATE TRIGGER trg_validate_transaction_total
BEFORE INSERT OR UPDATE ON transactions
FOR EACH ROW
EXECUTE FUNCTION fn_recalculate_and_validate_transaction_total();

-- Audit logging trigger
CREATE OR REPLACE FUNCTION fn_log_table_activity()
RETURNS TRIGGER AS $$
DECLARE
    v_user_id UUID;
BEGIN
    BEGIN
        v_user_id := auth.uid();
    EXCEPTION WHEN OTHERS THEN
        v_user_id := NULL;
    END;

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
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_audit_transactions ON transactions;
CREATE TRIGGER trg_audit_transactions AFTER INSERT OR UPDATE OR DELETE ON transactions FOR EACH ROW EXECUTE FUNCTION fn_log_table_activity();

DROP TRIGGER IF EXISTS trg_audit_services ON services;
CREATE TRIGGER trg_audit_services AFTER INSERT OR UPDATE OR DELETE ON services FOR EACH ROW EXECUTE FUNCTION fn_log_table_activity();

DROP TRIGGER IF EXISTS trg_audit_appointments ON appointments;
CREATE TRIGGER trg_audit_appointments AFTER INSERT OR UPDATE OR DELETE ON appointments FOR EACH ROW EXECUTE FUNCTION fn_log_table_activity();

DROP TRIGGER IF EXISTS trg_audit_customers ON customers;
CREATE TRIGGER trg_audit_customers AFTER INSERT OR UPDATE OR DELETE ON customers FOR EACH ROW EXECUTE FUNCTION fn_log_table_activity();

-- Storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'transaction-receipts',
    'transaction-receipts',
    FALSE,
    153600,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = 153600,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Owner and Kasir can read transaction receipts" ON storage.objects;
CREATE POLICY "Owner and Kasir can read transaction receipts"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'transaction-receipts'
    AND get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk')
);

DROP POLICY IF EXISTS "Kasir can upload transaction receipts" ON storage.objects;
CREATE POLICY "Kasir can upload transaction receipts"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'transaction-receipts'
    AND get_current_user_role() = 'Kasir/Front Desk'
);

-- Seed default discounts & system users
INSERT INTO discounts (id, nama, tipe, nilai, is_active)
VALUES
    ('d0000000-0000-0000-0000-000000000010'::uuid, 'Platinum Member 10%', 'percentage', 10.00, TRUE),
    ('d0000000-0000-0000-0000-000000000005'::uuid, 'Gold Member 5%', 'percentage', 5.00, TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO users (id, email, nama_lengkap, role, is_active)
VALUES
    ('d0000000-0000-0000-0000-000000000001', 'kasir.fenina@gmail.com', 'Fenina Front Desk', 'Kasir/Front Desk', TRUE),
    ('d0000000-0000-0000-0000-000000000002', 'owner.manager@gmail.com', 'Fenina Owner Manager', 'Owner/Manager', TRUE),
    ('d0000000-0000-0000-0000-000000000003', 'terapis.siti@gmail.com', 'Fenina Terapis Siti', 'Kasir/Front Desk', TRUE)
ON CONFLICT (email) DO UPDATE
SET id = EXCLUDED.id,
    nama_lengkap = EXCLUDED.nama_lengkap,
    role = EXCLUDED.role,
    is_active = EXCLUDED.is_active;
