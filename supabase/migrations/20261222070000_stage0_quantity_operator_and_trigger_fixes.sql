-- Migration: 20261222070000_stage0_quantity_operator_and_trigger_fixes
-- Reconciles Stage 0 foundation fixes that were applied prior to Stage 1/2 features:
-- 1. Ensure pgcrypto extension exists in extensions schema (used by Void PIN/OTP bcrypt & random bytes)
-- 2. Add transaction_items.quantity (required by total recalculation & retail stock triggers)
-- 3. Add cash_shifts.operator_name
-- 4. Update fn_recalculate_and_validate_transaction_total() to multiply price * quantity
-- 5. Update fn_log_table_activity() to map terminal JWT email -> public.users.id with FK guard

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. transaction_items.quantity
ALTER TABLE public.transaction_items
  ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.transaction_items'::regclass
      AND conname = 'transaction_items_quantity_check'
  ) THEN
    ALTER TABLE public.transaction_items
      ADD CONSTRAINT transaction_items_quantity_check CHECK (quantity > 0);
  END IF;
END $$;

-- 2. cash_shifts.operator_name
ALTER TABLE public.cash_shifts
  ADD COLUMN IF NOT EXISTS operator_name TEXT;

-- 3. Recalculate transaction total using price * quantity
CREATE OR REPLACE FUNCTION public.fn_recalculate_and_validate_transaction_total()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_items_subtotal NUMERIC(12,2);
    v_discount_val NUMERIC(12,2) := 0.00;
    v_discount_type VARCHAR(20) := 'percentage';
    v_discount_amount NUMERIC(12,2) := 0.00;
    v_has_items BOOLEAN;
BEGIN
    IF NEW.status = 'Done' THEN
        SELECT EXISTS (
            SELECT 1 FROM public.transaction_items WHERE transaction_id = NEW.id
        ) INTO v_has_items;

        IF v_has_items THEN
            SELECT COALESCE(SUM(COALESCE(ti.price_at_sale, s.harga_jual) * COALESCE(ti.quantity, 1)), 0.00)
            INTO v_items_subtotal
            FROM public.transaction_items ti
            JOIN public.services s ON ti.service_id = s.id
            WHERE ti.transaction_id = NEW.id;

            IF NEW.discount_id IS NOT NULL THEN
                SELECT nilai, tipe INTO v_discount_val, v_discount_type
                FROM public.discounts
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
            NEW.total_amount := GREATEST(0, ROUND(v_items_subtotal - v_discount_amount));
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- 4. Audit trigger with terminal JWT email -> public.users.id mapping and FK guard
CREATE OR REPLACE FUNCTION public.fn_log_table_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_jwt_email TEXT;
BEGIN
    IF TG_TABLE_NAME = 'transactions' THEN
        v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.processed_by ELSE NEW.processed_by END;
    ELSIF TG_TABLE_NAME = 'cash_shifts' THEN
        v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.cashier_id ELSE NEW.cashier_id END;
    ELSE
        BEGIN
            v_user_id := NULLIF(current_setting('app.current_operator_id', true), '')::UUID;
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

        -- Terminal auth accounts have different UUIDs in auth.users vs public.users; map by JWT email
        IF v_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_user_id) THEN
            BEGIN
                v_jwt_email := current_setting('request.jwt.claims', true)::json->>'email';
                SELECT id INTO v_user_id
                FROM public.users
                WHERE email = v_jwt_email
                LIMIT 1;
            EXCEPTION WHEN OTHERS THEN
                v_user_id := NULL;
            END;
        END IF;
    END IF;

    -- Final FK guard so audit logging never crashes valid business writes
    IF v_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_user_id) THEN
        v_user_id := NULL;
    END IF;

    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_logs (table_name, record_id, action, new_value, performed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', row_to_json(NEW)::JSONB, v_user_id);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO public.audit_logs (table_name, record_id, action, old_value, new_value, performed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', row_to_json(OLD)::JSONB, row_to_json(NEW)::JSONB, v_user_id);
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_logs (table_name, record_id, action, old_value, performed_by)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', row_to_json(OLD)::JSONB, v_user_id);
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;
