-- Migration: 20261228025727_add_void_pin_and_otp_authorization

-- =========================================================================
-- Hybrid Void Authorization (Static Owner PIN + 5-Minute Single-Use OTP)
-- Zero new tables: uses columns on public.users & public.transactions
-- =========================================================================

-- 1. Columns on public.users (PIN hash, 5-min OTP hash, brute-force lockout)
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS void_pin_hash TEXT,
  ADD COLUMN IF NOT EXISTS void_otp_hash TEXT,
  ADD COLUMN IF NOT EXISTS void_otp_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS void_pin_failed_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS void_pin_locked_until TIMESTAMPTZ;

-- 2. Approver audit column on public.transactions + partial FK index
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS void_approved_by UUID REFERENCES public.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_void_approved_by
  ON public.transactions (void_approved_by)
  WHERE void_approved_by IS NOT NULL;

-- 3. Column-level privilege hardening: prevent direct SELECT/UPDATE of PIN/OTP/lockout columns
REVOKE SELECT ON public.users FROM authenticated;
GRANT SELECT (id, email, nama_lengkap, is_active, role, created_at, username, password_hash, password_salt, updated_at)
  ON public.users TO authenticated;

REVOKE UPDATE ON public.users FROM authenticated;
GRANT UPDATE (email, nama_lengkap, is_active, role, username, password_hash, password_salt, updated_at)
  ON public.users TO authenticated;

-- 4. Anti-bypass trigger: block direct UPDATE transactions SET status = 'Voided' outside RPC
CREATE OR REPLACE FUNCTION public.fn_guard_transaction_void()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'Voided' AND COALESCE(OLD.status, '') <> 'Voided' THEN
    IF current_setting('app.void_authorized', true) IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'Void transaksi hanya dapat dilakukan melalui otorisasi PIN/Kode Owner.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_transaction_void ON public.transactions;
CREATE TRIGGER trg_guard_transaction_void
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_transaction_void();

-- 5. RPC: Owner sets or updates 6-digit permanent Void PIN
CREATE OR REPLACE FUNCTION public.set_owner_void_pin(
  p_owner_id UUID,
  p_new_pin TEXT
)
RETURNS TABLE (success BOOLEAN, message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_jwt_role TEXT;
  v_owner_exists BOOLEAN;
BEGIN
  v_jwt_role := public.get_current_user_role();
  IF v_jwt_role <> 'Owner/Manager' THEN
    RETURN QUERY SELECT FALSE, 'Akses ditolak: hanya Owner/Manager yang dapat mengatur PIN Void.'::TEXT;
    RETURN;
  END IF;

  IF p_new_pin IS NULL OR p_new_pin !~ '^\d{6}$' THEN
    RETURN QUERY SELECT FALSE, 'PIN Void harus terdiri dari tepat 6 digit angka.'::TEXT;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = p_owner_id AND role = 'Owner/Manager' AND is_active = TRUE
  ) INTO v_owner_exists;

  IF NOT v_owner_exists THEN
    RETURN QUERY SELECT FALSE, 'Akun Owner/Manager tidak ditemukan atau tidak aktif.'::TEXT;
    RETURN;
  END IF;

  UPDATE public.users
  SET void_pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf')),
      void_pin_failed_attempts = 0,
      void_pin_locked_until = NULL,
      updated_at = NOW()
  WHERE id = p_owner_id;

  RETURN QUERY SELECT TRUE, 'PIN Void Owner berhasil disimpan.'::TEXT;
END;
$$;

-- 6. RPC: Owner generates a single-use 6-digit OTP valid for 5 minutes
CREATE OR REPLACE FUNCTION public.generate_void_otp(
  p_owner_id UUID
)
RETURNS TABLE (success BOOLEAN, message TEXT, otp_code TEXT, expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_jwt_role TEXT;
  v_owner_exists BOOLEAN;
  v_bytes BYTEA;
  v_rand_num BIGINT;
  v_otp TEXT;
  v_exp TIMESTAMPTZ;
BEGIN
  v_jwt_role := public.get_current_user_role();
  IF v_jwt_role <> 'Owner/Manager' THEN
    RETURN QUERY SELECT FALSE, 'Akses ditolak: hanya Owner/Manager yang dapat membuat kode void.'::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = p_owner_id AND role = 'Owner/Manager' AND is_active = TRUE
  ) INTO v_owner_exists;

  IF NOT v_owner_exists THEN
    RETURN QUERY SELECT FALSE, 'Akun Owner/Manager tidak ditemukan atau tidak aktif.'::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_bytes := extensions.gen_random_bytes(4);
  v_rand_num := (
    (get_byte(v_bytes, 0)::BIGINT << 24) |
    (get_byte(v_bytes, 1)::BIGINT << 16) |
    (get_byte(v_bytes, 2)::BIGINT << 8)  |
    get_byte(v_bytes, 3)::BIGINT
  ) % 1000000;
  v_otp := lpad(v_rand_num::TEXT, 6, '0');
  v_exp := NOW() + INTERVAL '5 minutes';

  UPDATE public.users
  SET void_otp_hash = extensions.crypt(v_otp, extensions.gen_salt('bf')),
      void_otp_expires_at = v_exp,
      updated_at = NOW()
  WHERE id = p_owner_id;

  RETURN QUERY SELECT TRUE, 'Kode void 1x pakai berhasil dibuat (berlaku 5 menit).'::TEXT, v_otp, v_exp;
END;
$$;

-- 7. RPC: Owner checks PIN / active OTP status without ever exposing hashes
CREATE OR REPLACE FUNCTION public.get_owner_void_pin_status(
  p_owner_id UUID
)
RETURNS TABLE (has_pin BOOLEAN, has_active_otp BOOLEAN, otp_expires_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role TEXT;
BEGIN
  v_jwt_role := public.get_current_user_role();
  IF v_jwt_role <> 'Owner/Manager' THEN
    RETURN QUERY SELECT FALSE, FALSE, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    (u.void_pin_hash IS NOT NULL),
    (u.void_otp_hash IS NOT NULL AND u.void_otp_expires_at IS NOT NULL AND u.void_otp_expires_at > NOW()),
    CASE
      WHEN u.void_otp_hash IS NOT NULL AND u.void_otp_expires_at IS NOT NULL AND u.void_otp_expires_at > NOW()
        THEN u.void_otp_expires_at
      ELSE NULL
    END
  FROM public.users u
  WHERE u.id = p_owner_id AND u.role = 'Owner/Manager' AND u.is_active = TRUE
  LIMIT 1;
END;
$$;

-- 8. RPC: Execute transaction void (Owner direct, or Kasir with valid Owner PIN or 5-min single-use OTP)
CREATE OR REPLACE FUNCTION public.void_transaction_with_pin(
  p_tx_id UUID,
  p_reason TEXT,
  p_pin TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS TABLE (
  success BOOLEAN,
  message TEXT,
  approved_by UUID,
  approved_by_name TEXT,
  auth_method TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_jwt_role TEXT;
  v_jwt_email TEXT;
  v_rate_limit_user_id UUID;
  v_actor_id UUID;
  v_tx_status TEXT;
  v_failed_attempts INTEGER;
  v_locked_until TIMESTAMPTZ;
  v_matched_owner_id UUID;
  v_matched_owner_name TEXT;
  v_auth_method TEXT;
  v_any_owner_configured BOOLEAN;
  v_remaining_secs INTEGER;
BEGIN
  v_jwt_role := public.get_current_user_role();
  IF v_jwt_role NOT IN ('Owner/Manager', 'Kasir/Front Desk') THEN
    RETURN QUERY SELECT FALSE, 'Sesi autentikasi tidak valid.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 2 THEN
    RETURN QUERY SELECT FALSE, 'Alasan void transaksi wajib diisi (minimal 2 karakter).'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  -- Lock target transaction row
  SELECT status INTO v_tx_status
  FROM public.transactions
  WHERE id = p_tx_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 'Transaksi tidak ditemukan.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_tx_status <> 'Done' THEN
    RETURN QUERY SELECT FALSE, format('Transaksi berstatus "%s" tidak dapat di-void.', v_tx_status)::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  -- Resolve JWT user row (cannot be spoofed by client) for brute-force lockout tracking
  v_jwt_email := current_setting('request.jwt.claims', true)::json->>'email';
  SELECT id INTO v_rate_limit_user_id
  FROM public.users
  WHERE email = v_jwt_email
  LIMIT 1;

  -- Resolve actor UUID for voided_by audit trail
  IF p_actor_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.users WHERE id = p_actor_id) THEN
    v_actor_id := p_actor_id;
  ELSE
    v_actor_id := v_rate_limit_user_id;
  END IF;

  IF v_jwt_role = 'Owner/Manager' THEN
    -- Direct Owner session approval (no PIN required)
    v_matched_owner_id := v_actor_id;
    SELECT nama_lengkap INTO v_matched_owner_name FROM public.users WHERE id = v_matched_owner_id;
    v_auth_method := 'owner_session';
  ELSE
    -- Kasir/Front Desk: requires valid 6-digit Owner OTP (single-use) OR permanent Owner PIN
    IF v_rate_limit_user_id IS NOT NULL THEN
      SELECT void_pin_failed_attempts, void_pin_locked_until
      INTO v_failed_attempts, v_locked_until
      FROM public.users
      WHERE id = v_rate_limit_user_id
      FOR UPDATE;

      IF v_locked_until IS NOT NULL AND v_locked_until > NOW() THEN
        v_remaining_secs := CEIL(EXTRACT(EPOCH FROM (v_locked_until - NOW())));
        RETURN QUERY SELECT
          FALSE,
          format('Terlalu banyak percobaan salah. Coba lagi dalam %s detik.', v_remaining_secs)::TEXT,
          NULL::UUID, NULL::TEXT, NULL::TEXT;
        RETURN;
      END IF;
    END IF;

    IF p_pin IS NULL OR p_pin !~ '^\d{6}$' THEN
      RETURN QUERY SELECT FALSE, 'Masukkan PIN atau Kode Void 6 digit dari Owner.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
      RETURN;
    END IF;

    -- 1) Check active single-use OTP first (burns immediately on match!)
    SELECT u.id, u.nama_lengkap
    INTO v_matched_owner_id, v_matched_owner_name
    FROM public.users u
    WHERE u.role = 'Owner/Manager'
      AND u.is_active = TRUE
      AND u.void_otp_hash IS NOT NULL
      AND u.void_otp_expires_at IS NOT NULL
      AND u.void_otp_expires_at > NOW()
      AND u.void_otp_hash = extensions.crypt(p_pin, u.void_otp_hash)
    LIMIT 1
    FOR UPDATE;

    IF v_matched_owner_id IS NOT NULL THEN
      UPDATE public.users
      SET void_otp_hash = NULL,
          void_otp_expires_at = NULL
      WHERE id = v_matched_owner_id;
      v_auth_method := 'owner_otp';
    ELSE
      -- 2) Check permanent Owner PIN
      SELECT u.id, u.nama_lengkap
      INTO v_matched_owner_id, v_matched_owner_name
      FROM public.users u
      WHERE u.role = 'Owner/Manager'
        AND u.is_active = TRUE
        AND u.void_pin_hash IS NOT NULL
        AND u.void_pin_hash = extensions.crypt(p_pin, u.void_pin_hash)
      LIMIT 1;

      IF v_matched_owner_id IS NOT NULL THEN
        v_auth_method := 'owner_pin';
      END IF;
    END IF;

    -- Handle mismatch
    IF v_matched_owner_id IS NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.role = 'Owner/Manager'
          AND u.is_active = TRUE
          AND (
            u.void_pin_hash IS NOT NULL
            OR (u.void_otp_hash IS NOT NULL AND u.void_otp_expires_at > NOW())
          )
      ) INTO v_any_owner_configured;

      IF NOT v_any_owner_configured THEN
        RETURN QUERY SELECT
          FALSE,
          'Owner belum mengatur PIN Void atau membuat Kode 1x Pakai di menu Pengaturan.'::TEXT,
          NULL::UUID, NULL::TEXT, NULL::TEXT;
        RETURN;
      END IF;

      IF v_rate_limit_user_id IS NOT NULL THEN
        v_failed_attempts := COALESCE(v_failed_attempts, 0) + 1;
        IF v_failed_attempts >= 5 THEN
          UPDATE public.users
          SET void_pin_failed_attempts = 0,
              void_pin_locked_until = NOW() + INTERVAL '5 minutes'
          WHERE id = v_rate_limit_user_id;
          RETURN QUERY SELECT
            FALSE,
            'PIN atau Kode Void salah 5x berturut-turut. Otorisasi dikunci sementara selama 5 menit.'::TEXT,
            NULL::UUID, NULL::TEXT, NULL::TEXT;
          RETURN;
        ELSE
          UPDATE public.users
          SET void_pin_failed_attempts = v_failed_attempts
          WHERE id = v_rate_limit_user_id;
          RETURN QUERY SELECT
            FALSE,
            format('PIN atau Kode Void Owner salah atau sudah kedaluwarsa. Sisa percobaan: %s.', 5 - v_failed_attempts)::TEXT,
            NULL::UUID, NULL::TEXT, NULL::TEXT;
          RETURN;
        END IF;
      END IF;

      RETURN QUERY SELECT FALSE, 'PIN atau Kode Void Owner salah atau sudah kedaluwarsa.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TEXT;
      RETURN;
    END IF;

    -- Reset failed attempts counter on successful Kasir verification
    IF v_rate_limit_user_id IS NOT NULL THEN
      UPDATE public.users
      SET void_pin_failed_attempts = 0,
          void_pin_locked_until = NULL
      WHERE id = v_rate_limit_user_id;
    END IF;
  END IF;

  -- Authorize transaction-local void guard & perform atomic update
  PERFORM set_config('app.void_authorized', 'true', true);

  UPDATE public.transactions
  SET status = 'Voided',
      voided_by = v_actor_id,
      void_approved_by = v_matched_owner_id,
      voided_at = NOW(),
      void_reason = trim(p_reason)
  WHERE id = p_tx_id;

  RETURN QUERY SELECT
    TRUE,
    'Transaksi berhasil di-void.'::TEXT,
    v_matched_owner_id,
    COALESCE(v_matched_owner_name, 'Owner')::TEXT,
    v_auth_method;
END;
$$;

-- 9. Restrict RPC execution to authenticated users only (revoke PUBLIC & anon)
REVOKE ALL ON FUNCTION public.set_owner_void_pin(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_owner_void_pin(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.generate_void_otp(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_void_otp(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_owner_void_pin_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_void_pin_status(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.void_transaction_with_pin(UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_transaction_with_pin(UUID, TEXT, TEXT, UUID) TO authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
