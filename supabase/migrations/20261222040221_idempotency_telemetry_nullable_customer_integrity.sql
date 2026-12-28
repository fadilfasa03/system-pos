-- Migration: 20261222040221_idempotency_telemetry_nullable_customer_integrity

-- 20260529000000_idempotency
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_transactions_updated_at ON public.transactions(updated_at);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_transaction_id') THEN
    ALTER TABLE public.transactions ADD CONSTRAINT uq_transaction_id UNIQUE (id);
  END IF;
END;
$$;

-- 20260529000100_telemetry_schema
CREATE TABLE IF NOT EXISTS public.telemetry_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT now(),
    event TEXT NOT NULL,
    queue_depth INT,
    success_count INT,
    fail_count INT,
    device_storage_pct NUMERIC(5,2),
    error_message TEXT,
    metadata JSONB
);
CREATE INDEX IF NOT EXISTS idx_telemetry_logs_created_at ON public.telemetry_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_logs_event ON public.telemetry_logs(event);
ALTER TABLE public.telemetry_logs ENABLE ROW LEVEL SECURITY;

-- 20260605000001_nullable_customer_on_transactions
ALTER TABLE public.transactions ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS session_id     UUID         DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS customer_name  VARCHAR(150) NULL,
  ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(20)  NULL,
  ADD COLUMN IF NOT EXISTS metadata       JSONB        NULL;

CREATE OR REPLACE FUNCTION fn_recalculate_loyalty_tier_and_visits()
RETURNS TRIGGER AS $$
DECLARE
    v_omset NUMERIC(12,2);
    v_kunjungan INT;
    v_new_tier VARCHAR(20);
BEGIN
    IF NEW.customer_id IS NULL THEN
        RETURN NEW;
    END IF;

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
        IF (v_omset >= 5000000.00 AND v_kunjungan >= 25) THEN v_new_tier := 'Platinum';
        ELSIF (v_omset >= 2000000.00 AND v_kunjungan >= 10) THEN v_new_tier := 'Gold';
        ELSE v_new_tier := 'Silver';
        END IF;
        UPDATE customers SET membership_tier = v_new_tier WHERE id = NEW.customer_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION upsert_transaction(p_transaction_payload JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_id UUID;
  v_customer_id UUID;
  v_updated_at TIMESTAMPTZ;
BEGIN
  v_id := (p_transaction_payload->>'id')::UUID;
  v_updated_at := COALESCE((p_transaction_payload->>'updated_at')::TIMESTAMPTZ, NOW());
  v_customer_id := NULLIF(p_transaction_payload->>'customer_id', '')::UUID;

  INSERT INTO transactions (
    id, customer_id, session_id, customer_name, customer_phone,
    processed_by, appointment_id, discount_id,
    discount_amount, payment_method, offline_sender, offline_media,
    status, total_amount, created_at, updated_at
  ) VALUES (
    v_id,
    v_customer_id,
    COALESCE((p_transaction_payload->>'session_id')::UUID, gen_random_uuid()),
    NULLIF(p_transaction_payload->>'customer_name', ''),
    NULLIF(p_transaction_payload->>'customer_phone', ''),
    (p_transaction_payload->>'processed_by')::UUID,
    NULLIF(p_transaction_payload->>'appointment_id', '')::UUID,
    NULLIF(p_transaction_payload->>'discount_id', '')::UUID,
    COALESCE((p_transaction_payload->>'discount_amount')::NUMERIC, 0),
    (p_transaction_payload->>'payment_method'),
    NULLIF(p_transaction_payload->>'offline_sender', ''),
    NULLIF(p_transaction_payload->>'offline_media', ''),
    COALESCE(p_transaction_payload->>'status', 'Done'),
    (p_transaction_payload->>'total_amount')::NUMERIC,
    COALESCE((p_transaction_payload->>'created_at')::TIMESTAMPTZ, NOW()),
    v_updated_at
  )
  ON CONFLICT (id) DO UPDATE SET
    customer_id    = EXCLUDED.customer_id,
    session_id     = EXCLUDED.session_id,
    customer_name  = EXCLUDED.customer_name,
    customer_phone = EXCLUDED.customer_phone,
    status         = EXCLUDED.status,
    total_amount   = EXCLUDED.total_amount,
    updated_at     = EXCLUDED.updated_at
  WHERE EXCLUDED.updated_at > transactions.updated_at;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_transactions_session_id ON public.transactions (session_id);

-- 20260605000002_integrity_checker_rpcs
CREATE OR REPLACE FUNCTION check_orphan_transaction_items()
RETURNS JSON LANGUAGE sql SECURITY DEFINER AS $$
  SELECT json_build_object('count', COUNT(ti.id))
  FROM transaction_items ti
  LEFT JOIN transactions t ON t.id = ti.transaction_id
  WHERE t.id IS NULL;
$$;

CREATE OR REPLACE FUNCTION check_stale_drafts()
RETURNS JSON LANGUAGE sql SECURITY DEFINER AS $$
  SELECT json_build_object('count', COUNT(id))
  FROM transactions
  WHERE status = 'Draft'
    AND created_at < NOW() - INTERVAL '1 hour';
$$;

CREATE OR REPLACE FUNCTION check_zero_amount_transactions()
RETURNS JSON LANGUAGE sql SECURITY DEFINER AS $$
  SELECT json_build_object('count', COUNT(id))
  FROM transactions
  WHERE status = 'Done'
    AND total_amount <= 0;
$$;
