-- Migration: 20261229020554_fix_barbershop_membership_progression_and_discounts
-- Rules:
--   - Walk-in Customer/Guest (00000000-0000-0000-0000-000000000000) is excluded
--     from loyalty ledger and always stays Silver with discount_id = NULL.
--   - Gold (5% discount)     : total_kunjungan >= 5  OR total_omset >= 250000
--   - Platinum (10% discount): total_kunjungan >= 15 OR total_omset >= 750000
--   - Voided transactions remove their ledger entry and recalculate tier/discount.

-- 1. Exclude Walk-in Customer/Guest from customer_loyalty_ledger
CREATE OR REPLACE FUNCTION public.fn_sync_transaction_to_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guest_id CONSTANT UUID := '00000000-0000-0000-0000-000000000000';
BEGIN
  IF NEW.status = 'Done'
     AND NEW.customer_id IS NOT NULL
     AND NEW.customer_id <> v_guest_id THEN
    INSERT INTO public.customer_loyalty_ledger (transaction_id, customer_id, amount, visits_count)
    VALUES (NEW.id, NEW.customer_id, NEW.total_amount, 1)
    ON CONFLICT (transaction_id) DO UPDATE SET
      customer_id = EXCLUDED.customer_id,
      amount = EXCLUDED.amount;
  ELSIF NEW.status = 'Voided' OR NEW.customer_id IS NULL OR NEW.customer_id = v_guest_id THEN
    DELETE FROM public.customer_loyalty_ledger WHERE transaction_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Recalculate tier (OR rule) AND automatically assign matching discount_id
CREATE OR REPLACE FUNCTION public.fn_recalculate_customer_loyalty()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guest_id CONSTANT UUID := '00000000-0000-0000-0000-000000000000';
  v_omset NUMERIC(12,2);
  v_kunjungan INT;
  v_new_tier VARCHAR(20);
  v_discount_id UUID := NULL;
  v_cust_id UUID;
  v_exists BOOLEAN;
BEGIN
  v_cust_id := COALESCE(NEW.customer_id, OLD.customer_id);
  IF v_cust_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Never upgrade Walk-in Customer/Guest
  IF v_cust_id = v_guest_id THEN
    UPDATE public.customers
    SET total_omset = 0.00,
        total_kunjungan = 0,
        membership_tier = 'Silver',
        discount_id = NULL
    WHERE id = v_guest_id;
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.customers WHERE id = v_cust_id) INTO v_exists;
  IF NOT v_exists THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(amount), 0.00), COALESCE(SUM(visits_count), 0)
  INTO v_omset, v_kunjungan
  FROM public.customer_loyalty_ledger
  WHERE customer_id = v_cust_id;

  IF v_kunjungan >= 15 OR v_omset >= 750000.00 THEN
    v_new_tier := 'Platinum';
    SELECT id INTO v_discount_id
    FROM public.discounts
    WHERE is_active = TRUE
      AND (id = 'd0000000-0000-0000-0000-000000000010' OR nama ILIKE '%platinum%')
    ORDER BY (id = 'd0000000-0000-0000-0000-000000000010') DESC, created_at ASC
    LIMIT 1;
  ELSIF v_kunjungan >= 5 OR v_omset >= 250000.00 THEN
    v_new_tier := 'Gold';
    SELECT id INTO v_discount_id
    FROM public.discounts
    WHERE is_active = TRUE
      AND (id = 'd0000000-0000-0000-0000-000000000005' OR nama ILIKE '%gold%')
    ORDER BY (id = 'd0000000-0000-0000-0000-000000000005') DESC, created_at ASC
    LIMIT 1;
  ELSE
    v_new_tier := 'Silver';
    v_discount_id := NULL;
  END IF;

  UPDATE public.customers
  SET total_omset = v_omset,
      total_kunjungan = v_kunjungan,
      membership_tier = v_new_tier,
      discount_id = v_discount_id
  WHERE id = v_cust_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.fn_sync_transaction_to_ledger() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_recalculate_customer_loyalty() FROM PUBLIC, anon, authenticated;

-- 3. Clean existing Walk-in Guest ledger rows & reset Guest back to Silver
DELETE FROM public.customer_loyalty_ledger
WHERE customer_id = '00000000-0000-0000-0000-000000000000';

UPDATE public.customers
SET total_omset = 0.00,
    total_kunjungan = 0,
    membership_tier = 'Silver',
    discount_id = NULL
WHERE id = '00000000-0000-0000-0000-000000000000';

-- 4. Recalculate all existing registered members using the new Barbershop OR thresholds
DO $$
DECLARE
  v_rec RECORD;
  v_omset NUMERIC(12,2);
  v_kunjungan INT;
  v_tier VARCHAR(20);
  v_disc UUID;
  v_gold_disc UUID;
  v_plat_disc UUID;
BEGIN
  SELECT id INTO v_gold_disc FROM public.discounts
  WHERE is_active = TRUE AND (id = 'd0000000-0000-0000-0000-000000000005' OR nama ILIKE '%gold%')
  ORDER BY (id = 'd0000000-0000-0000-0000-000000000005') DESC LIMIT 1;

  SELECT id INTO v_plat_disc FROM public.discounts
  WHERE is_active = TRUE AND (id = 'd0000000-0000-0000-0000-000000000010' OR nama ILIKE '%platinum%')
  ORDER BY (id = 'd0000000-0000-0000-0000-000000000010') DESC LIMIT 1;

  FOR v_rec IN
    SELECT id FROM public.customers
    WHERE id <> '00000000-0000-0000-0000-000000000000'
  LOOP
    SELECT COALESCE(SUM(amount), 0.00), COALESCE(SUM(visits_count), 0)
    INTO v_omset, v_kunjungan
    FROM public.customer_loyalty_ledger
    WHERE customer_id = v_rec.id;

    IF v_kunjungan >= 15 OR v_omset >= 750000.00 THEN
      v_tier := 'Platinum';
      v_disc := v_plat_disc;
    ELSIF v_kunjungan >= 5 OR v_omset >= 250000.00 THEN
      v_tier := 'Gold';
      v_disc := v_gold_disc;
    ELSE
      v_tier := 'Silver';
      v_disc := NULL;
    END IF;

    UPDATE public.customers
    SET total_omset = v_omset,
        total_kunjungan = v_kunjungan,
        membership_tier = v_tier,
        discount_id = v_disc
    WHERE id = v_rec.id;
  END LOOP;
END $$;
