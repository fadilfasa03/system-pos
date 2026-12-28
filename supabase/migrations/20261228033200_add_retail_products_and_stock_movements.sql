-- Migration: 20261228033200_add_retail_products_and_stock_movements

-- =============================================================================
-- Migration: Add Retail Products, Stock Tracking & Stock Movements Ledger
-- =============================================================================

-- 1. Extend public.services to support both barber services & retail products
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS item_type TEXT NOT NULL DEFAULT 'service',
  ADD COLUMN IF NOT EXISTS stock_qty INTEGER,
  ADD COLUMN IF NOT EXISTS min_stock_alert INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS sku TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.services'::regclass
      AND conname = 'services_item_type_check'
  ) THEN
    ALTER TABLE public.services
      ADD CONSTRAINT services_item_type_check CHECK (item_type IN ('service', 'retail'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.services'::regclass
      AND conname = 'services_stock_qty_check'
  ) THEN
    ALTER TABLE public.services
      ADD CONSTRAINT services_stock_qty_check CHECK (stock_qty IS NULL OR stock_qty >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.services'::regclass
      AND conname = 'services_min_stock_alert_check'
  ) THEN
    ALTER TABLE public.services
      ADD CONSTRAINT services_min_stock_alert_check CHECK (min_stock_alert >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_services_item_type_active
  ON public.services (item_type, is_active);

-- 2. Create public.stock_movements ledger table
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  change_qty INTEGER NOT NULL,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('initial', 'sale', 'void_restore', 'restock', 'adjustment')),
  reference_tx_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  reference_item_id UUID,
  note TEXT,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_service_created
  ON public.stock_movements (service_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_tx
  ON public.stock_movements (reference_tx_id)
  WHERE reference_tx_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_movements_item_sale_unique
  ON public.stock_movements (reference_item_id)
  WHERE reason = 'sale' AND reference_item_id IS NOT NULL;

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff can read stock movements" ON public.stock_movements;
CREATE POLICY "Staff can read stock movements"
  ON public.stock_movements
  FOR SELECT
  TO authenticated
  USING (public.get_current_user_role() IN ('Owner/Manager', 'Kasir/Front Desk'));

-- No direct INSERT/UPDATE/DELETE policies on stock_movements:
-- all stock changes flow through SECURITY DEFINER triggers & adjust_service_stock RPC.

-- 3. Trigger: Log initial stock when a new retail product is inserted
CREATE OR REPLACE FUNCTION public.fn_log_initial_retail_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_email TEXT;
  v_actor_id UUID;
BEGIN
  IF NEW.item_type = 'retail' AND COALESCE(NEW.stock_qty, 0) > 0 THEN
    v_jwt_email := current_setting('request.jwt.claims', true)::json->>'email';
    SELECT id INTO v_actor_id FROM public.users WHERE email = v_jwt_email LIMIT 1;

    INSERT INTO public.stock_movements (
      service_id,
      change_qty,
      stock_before,
      stock_after,
      reason,
      note,
      created_by
    ) VALUES (
      NEW.id,
      NEW.stock_qty,
      0,
      NEW.stock_qty,
      'initial',
      'Stok awal produk ritel baru',
      v_actor_id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_initial_retail_stock ON public.services;
CREATE TRIGGER trg_log_initial_retail_stock
  AFTER INSERT ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_log_initial_retail_stock();

-- 4. Trigger: Automatically deduct retail stock on transaction_items insert (idempotent)
CREATE OR REPLACE FUNCTION public.fn_deduct_retail_stock_on_sale()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item_type TEXT;
  v_before INTEGER;
  v_after INTEGER;
  v_processed_by UUID;
  v_note TEXT;
BEGIN
  SELECT item_type, COALESCE(stock_qty, 0)
  INTO v_item_type, v_before
  FROM public.services
  WHERE id = NEW.service_id
  FOR UPDATE;

  IF NOT FOUND OR v_item_type <> 'retail' THEN
    RETURN NEW;
  END IF;

  -- Idempotency check
  IF EXISTS (
    SELECT 1 FROM public.stock_movements
    WHERE reason = 'sale' AND reference_item_id = NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT processed_by INTO v_processed_by
  FROM public.transactions
  WHERE id = NEW.transaction_id;

  v_after := GREATEST(0, v_before - NEW.quantity);
  IF v_before < NEW.quantity THEN
    v_note := format('Penjualan POS (terjual %s, stok sebelum %s — selisih sinkronisasi offline)', NEW.quantity, v_before);
  ELSE
    v_note := format('Penjualan POS (%s pcs)', NEW.quantity);
  END IF;

  UPDATE public.services
  SET stock_qty = v_after,
      updated_at = NOW()
  WHERE id = NEW.service_id;

  INSERT INTO public.stock_movements (
    service_id,
    change_qty,
    stock_before,
    stock_after,
    reason,
    reference_tx_id,
    reference_item_id,
    note,
    created_by
  ) VALUES (
    NEW.service_id,
    v_after - v_before,
    v_before,
    v_after,
    'sale',
    NEW.transaction_id,
    NEW.id,
    v_note,
    v_processed_by
  )
  ON CONFLICT (reference_item_id) WHERE (reason = 'sale' AND reference_item_id IS NOT NULL) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_deduct_retail_stock_on_sale ON public.transaction_items;
CREATE TRIGGER trg_deduct_retail_stock_on_sale
  AFTER INSERT ON public.transaction_items
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_deduct_retail_stock_on_sale();

-- 5. Trigger: Automatically restore retail stock when a Done transaction is Voided
CREATE OR REPLACE FUNCTION public.fn_restore_retail_stock_on_void()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rec RECORD;
  v_before INTEGER;
  v_after INTEGER;
  v_actor UUID;
BEGIN
  IF OLD.status = 'Done' AND NEW.status = 'Voided' THEN
    v_actor := COALESCE(NEW.voided_by, NEW.processed_by);

    FOR v_rec IN
      SELECT ti.id AS item_id, ti.service_id, ti.quantity, s.item_type
      FROM public.transaction_items ti
      JOIN public.services s ON s.id = ti.service_id
      WHERE ti.transaction_id = NEW.id
        AND s.item_type = 'retail'
    LOOP
      -- Idempotency check per transaction item
      IF EXISTS (
        SELECT 1 FROM public.stock_movements
        WHERE reason = 'void_restore'
          AND reference_tx_id = NEW.id
          AND reference_item_id = v_rec.item_id
      ) THEN
        CONTINUE;
      END IF;

      SELECT COALESCE(stock_qty, 0) INTO v_before
      FROM public.services
      WHERE id = v_rec.service_id
      FOR UPDATE;

      v_after := v_before + v_rec.quantity;

      UPDATE public.services
      SET stock_qty = v_after,
          updated_at = NOW()
      WHERE id = v_rec.service_id;

      INSERT INTO public.stock_movements (
        service_id,
        change_qty,
        stock_before,
        stock_after,
        reason,
        reference_tx_id,
        reference_item_id,
        note,
        created_by
      ) VALUES (
        v_rec.service_id,
        v_rec.quantity,
        v_before,
        v_after,
        'void_restore',
        NEW.id,
        v_rec.item_id,
        'Stok dikembalikan otomatis dari void: ' || COALESCE(NULLIF(trim(NEW.void_reason), ''), '-'),
        v_actor
      );
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_restore_retail_stock_on_void ON public.transactions;
CREATE TRIGGER trg_restore_retail_stock_on_void
  AFTER UPDATE OF status ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_restore_retail_stock_on_void();

-- 6. Owner-only RPC for atomic restock & manual stock adjustment
CREATE OR REPLACE FUNCTION public.adjust_service_stock(
  p_service_id UUID,
  p_change_qty INTEGER,
  p_reason TEXT,
  p_note TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS TABLE(success BOOLEAN, message TEXT, new_stock_qty INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_jwt_email TEXT;
  v_actor_id UUID;
  v_item_type TEXT;
  v_before INTEGER;
  v_after INTEGER;
BEGIN
  v_role := public.get_current_user_role();
  IF v_role <> 'Owner/Manager' THEN
    RETURN QUERY SELECT FALSE, 'Hanya Owner/Manager yang dapat mengubah stok barang.'::TEXT, NULL::INTEGER;
    RETURN;
  END IF;

  IF p_reason NOT IN ('restock', 'adjustment') THEN
    RETURN QUERY SELECT FALSE, 'Alasan mutasi stok harus restock atau adjustment.'::TEXT, NULL::INTEGER;
    RETURN;
  END IF;

  IF p_change_qty IS NULL OR p_change_qty = 0 THEN
    RETURN QUERY SELECT FALSE, 'Jumlah perubahan stok tidak boleh nol.'::TEXT, NULL::INTEGER;
    RETURN;
  END IF;

  SELECT item_type, COALESCE(stock_qty, 0)
  INTO v_item_type, v_before
  FROM public.services
  WHERE id = p_service_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'Produk tidak ditemukan.'::TEXT, NULL::INTEGER;
    RETURN;
  END IF;

  IF v_item_type <> 'retail' THEN
    RETURN QUERY SELECT FALSE, 'Item ini adalah jasa layanan, bukan produk ritel.'::TEXT, NULL::INTEGER;
    RETURN;
  END IF;

  v_after := v_before + p_change_qty;
  IF v_after < 0 THEN
    RETURN QUERY SELECT FALSE, format('Stok akhir tidak boleh negatif (stok saat ini: %s).', v_before)::TEXT, v_before;
    RETURN;
  END IF;

  IF p_actor_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.users WHERE id = p_actor_id) THEN
    v_actor_id := p_actor_id;
  ELSE
    v_jwt_email := current_setting('request.jwt.claims', true)::json->>'email';
    SELECT id INTO v_actor_id FROM public.users WHERE email = v_jwt_email LIMIT 1;
  END IF;

  UPDATE public.services
  SET stock_qty = v_after,
      updated_at = NOW()
  WHERE id = p_service_id;

  INSERT INTO public.stock_movements (
    service_id,
    change_qty,
    stock_before,
    stock_after,
    reason,
    note,
    created_by
  ) VALUES (
    p_service_id,
    p_change_qty,
    v_before,
    v_after,
    p_reason,
    NULLIF(trim(COALESCE(p_note, '')), ''),
    v_actor_id
  );

  RETURN QUERY SELECT TRUE, 'Stok berhasil diperbarui.'::TEXT, v_after;
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_service_stock(UUID, INTEGER, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_service_stock(UUID, INTEGER, TEXT, TEXT, UUID) TO authenticated;
