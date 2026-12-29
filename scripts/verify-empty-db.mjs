import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT_DIR, 'supabase', 'migrations');
const SEED_FILE = path.join(ROOT_DIR, 'supabase', 'seed.sql');
const PORT = process.env.PG_TEST_PORT || '55432';
const IS_WIN = process.platform === 'win32';
const EXE = IS_WIN ? '.exe' : '';

function resolvePgBinDir() {
  if (process.env.PG_BIN && fs.existsSync(path.join(process.env.PG_BIN, `psql${EXE}`))) {
    return process.env.PG_BIN;
  }

  // Check PATH first
  const pathDirs = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    if (
      fs.existsSync(path.join(dir, `initdb${EXE}`)) &&
      fs.existsSync(path.join(dir, `pg_ctl${EXE}`)) &&
      fs.existsSync(path.join(dir, `psql${EXE}`))
    ) {
      return dir;
    }
  }

  // Fallback: scan standard PostgreSQL installation directories
  const candidateRoots = IS_WIN
    ? ['C:/Program Files/PostgreSQL', 'C:/Program Files (x86)/PostgreSQL']
    : ['/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt'];

  for (const root of candidateRoots) {
    if (!fs.existsSync(root)) continue;
    const entries = fs
      .readdirSync(root)
      .filter((name) => IS_WIN ? /^\d+$/.test(name) : /^(\d+|postgresql(@\d+)?)$/.test(name))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

    for (const entry of entries) {
      const binDir = path.join(root, entry, 'bin');
      if (
        fs.existsSync(path.join(binDir, `initdb${EXE}`)) &&
        fs.existsSync(path.join(binDir, `pg_ctl${EXE}`)) &&
        fs.existsSync(path.join(binDir, `psql${EXE}`))
      ) {
        return binDir;
      }
    }
  }

  throw new Error(
    'PostgreSQL binaries (initdb, pg_ctl, psql) tidak ditemukan di PATH maupun folder instalasi standar. ' +
    'Install PostgreSQL atau set environment variable PG_BIN ke folder bin PostgreSQL.'
  );
}

const PG_BIN = resolvePgBinDir();
const INITDB = path.join(PG_BIN, `initdb${EXE}`);
const PG_CTL = path.join(PG_BIN, `pg_ctl${EXE}`);
const PSQL = path.join(PG_BIN, `psql${EXE}`);

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'barberdesk-empty-db-'));
const PG_DATA = path.join(TMP_ROOT, 'data');
const PG_LOG = path.join(TMP_ROOT, 'postgres.log');

function runPsqlFile(filePath, label) {
  try {
    const out = execFileSync(
      PSQL,
      ['-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-f', filePath],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    console.log(`[PASS] ${label}`);
    return out;
  } catch (err) {
    console.error(`[FAIL] ${label}`);
    console.error(err.stderr || err.stdout || err.message);
    throw err;
  }
}

function runPsqlSql(sql, label) {
  const tmpSql = path.join(TMP_ROOT, '_query.sql');
  fs.writeFileSync(tmpSql, sql, 'utf8');
  try {
    return runPsqlFile(tmpSql, label);
  } finally {
    try { fs.unlinkSync(tmpSql); } catch { /* ignore */ }
  }
}

let started = false;

try {
  console.log(`Using PostgreSQL binaries from: ${PG_BIN}`);
  console.log('1) Initializing brand-new empty PostgreSQL cluster...');
  execFileSync(INITDB, ['-D', PG_DATA, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8', '--locale=C'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });

  console.log(`2) Starting disposable PostgreSQL instance on 127.0.0.1:${PORT}...`);
  execFileSync(PG_CTL, ['-D', PG_DATA, '-l', PG_LOG, '-o', `-p ${PORT} -h 127.0.0.1`, 'start'], {
    stdio: 'ignore'
  });
  started = true;

  // Bootstrap minimal Supabase platform roles & schemas (provided by Supabase Cloud/Local before migrations)
  runPsqlSql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF;
    END $$;

    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;
    GRANT USAGE ON SCHEMA extensions TO postgres, anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA auth TO postgres, anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA storage TO postgres, anon, authenticated, service_role;

    CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid;
    $$;
    CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT COALESCE(current_setting('request.jwt.claims', true)::json->>'role', 'anon');
    $$;
    CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
    $$;

    CREATE TABLE IF NOT EXISTS auth.users (
      instance_id uuid,
      id uuid PRIMARY KEY,
      aud varchar(255),
      role varchar(255),
      email varchar(255) UNIQUE,
      encrypted_password varchar(255),
      email_confirmed_at timestamptz,
      raw_app_meta_data jsonb,
      raw_user_meta_data jsonb,
      created_at timestamptz,
      updated_at timestamptz,
      confirmation_token varchar(255),
      email_change varchar(255),
      email_change_token_new varchar(255),
      recovery_token varchar(255)
    );

    CREATE TABLE IF NOT EXISTS auth.identities (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      provider_id text NOT NULL,
      identity_data jsonb NOT NULL,
      provider text NOT NULL,
      last_sign_in_at timestamptz,
      created_at timestamptz,
      updated_at timestamptz
    );

    CREATE TABLE IF NOT EXISTS storage.buckets (
      id text PRIMARY KEY,
      name text NOT NULL,
      public boolean DEFAULT false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );

    CREATE TABLE IF NOT EXISTS storage.objects (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text REFERENCES storage.buckets(id),
      name text,
      owner uuid,
      created_at timestamptz DEFAULT now()
    );
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

    ALTER DATABASE postgres SET search_path TO public, extensions;
  `, 'Supabase platform stub bootstrap');

  const migrationFiles = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  console.log(`\n3) Running ${migrationFiles.length} migrations in strict order...`);
  for (const file of migrationFiles) {
    runPsqlFile(path.join(MIGRATIONS_DIR, file), `migration: ${file}`);
  }

  console.log('\n4) Running seed.sql (pass 1 & pass 2 idempotency)...');
  runPsqlFile(SEED_FILE, 'seed.sql (pass 1)');
  runPsqlFile(SEED_FILE, 'seed.sql (pass 2 - idempotency)');

  console.log('\n5) Running End-to-End Verification (Login, Shift, Checkout, Stock, Commission, Walkin & Void)...');
  runPsqlSql(`
    DO $$
    DECLARE
      v_salt TEXT;
      v_user RECORD;
      v_shift_id UUID := gen_random_uuid();
      v_tx_id UUID := gen_random_uuid();
      v_tx2_id UUID := gen_random_uuid();
      v_owner_id UUID := 'e0000000-0000-0000-0000-000000000001';
      v_kasir_id UUID := 'e0000000-0000-0000-0000-000000000000';
      v_kapster_id UUID := '511f0ba3-fa08-4829-b7ee-edb5efde6e87';
      v_service_id UUID := '11111111-1111-1111-1111-111111111111';
      v_retail_id UUID := '77777777-7777-7777-7777-777777777771';
      v_stock INTEGER;
      v_otp RECORD;
      v_void RECORD;
      v_adj RECORD;
      v_comm RECORD;
      v_tx_total NUMERIC;
    BEGIN
      -- A. Login verification (anon role)
      SET LOCAL ROLE anon;
      SELECT salt INTO v_salt FROM public.get_user_salt('owner');
      IF v_salt <> '5c91a32b8e0f1d7a' THEN RAISE EXCEPTION 'FAIL: owner salt mismatch'; END IF;

      SELECT * INTO v_user FROM public.verify_user_credentials('owner', '75e2c1fb2e2554f62b188ae39a1469e573d6c3744e550048cff47f4584a701b5');
      IF v_user.role <> 'Owner/Manager' THEN RAISE EXCEPTION 'FAIL: owner credential verify failed'; END IF;

      SELECT * INTO v_user FROM public.verify_user_credentials('kasir', '315a8c4f14ed9b2bf09fb48af8be56a0aead98230f273a5a7cce2538a278856d');
      IF v_user.role <> 'Kasir/Front Desk' THEN RAISE EXCEPTION 'FAIL: kasir credential verify failed'; END IF;
      RESET ROLE;

      IF (SELECT count(*) FROM auth.users WHERE email IN ('owner-terminal@fenina.com', 'cashier-terminal@fenina.com')) <> 2 THEN
        RAISE EXCEPTION 'FAIL: terminal auth.users missing';
      END IF;

      -- B. Kasir session: open shift + mixed checkout (Service 50k + Retail 85k x 2 = 220k)
      SET LOCAL ROLE authenticated;
      PERFORM set_config('request.jwt.claims', '{"sub":"6fca7dc8-89f5-4051-a140-749ab40be683","email":"cashier-terminal@fenina.com","role":"authenticated","user_metadata":{"role":"Kasir/Front Desk"}}', true);

      BEGIN
        PERFORM void_pin_hash FROM public.users LIMIT 1;
        RAISE EXCEPTION 'FAIL: Kasir could read void_pin_hash';
      EXCEPTION WHEN insufficient_privilege THEN
        NULL;
      END;

      INSERT INTO public.cash_shifts (id, cashier_id, operator_name, starting_cash, expected_cash, status)
      VALUES (v_shift_id, v_kasir_id, 'Kasir Barbershop', 200000, 200000, 'Open');

      INSERT INTO public.transactions (id, customer_id, processed_by, shift_id, therapist_id, payment_method, status, total_amount, discount_amount, tip_amount)
      VALUES (v_tx_id, '00000000-0000-0000-0000-000000000000', v_kasir_id, v_shift_id, v_kapster_id, 'Cash', 'Draft', 220000, 0, 15000);

      INSERT INTO public.transaction_items (transaction_id, service_id, price_at_sale, quantity)
      VALUES
        (v_tx_id, v_service_id, 50000, 1),
        (v_tx_id, v_retail_id, 85000, 2);

      UPDATE public.transactions SET status = 'Done' WHERE id = v_tx_id;

      SELECT total_amount INTO v_tx_total FROM public.transactions WHERE id = v_tx_id;
      IF v_tx_total <> 220000 THEN RAISE EXCEPTION 'FAIL: expected recalculated total 220000, got %', v_tx_total; END IF;

      SELECT stock_qty INTO v_stock FROM public.services WHERE id = v_retail_id;
      IF v_stock <> 13 THEN RAISE EXCEPTION 'FAIL: expected retail stock 13, got %', v_stock; END IF;

      SELECT * INTO v_comm FROM public.v_kapster_commission_summary WHERE therapist_id = v_kapster_id;
      IF v_comm.total_subtotal_before_discount <> 50000 OR v_comm.total_commission <> 20000 OR v_comm.total_tip <> 15000 OR v_comm.total_payout <> 35000 THEN
        RAISE EXCEPTION 'FAIL: commission/tip mismatch! subtotal=%, comm=%, tip=%, payout=%', v_comm.total_subtotal_before_discount, v_comm.total_commission, v_comm.total_tip, v_comm.total_payout;
      END IF;

      -- C. Anti-bypass check: direct void update must fail
      BEGIN
        UPDATE public.transactions SET status = 'Voided' WHERE id = v_tx_id;
        RAISE EXCEPTION 'FAIL: Direct void bypass was NOT blocked';
      EXCEPTION WHEN insufficient_privilege THEN
        NULL;
      END;

      -- D. Wrong PIN rejected, valid default Owner PIN (123456) succeeds & restores retail stock
      SELECT * INTO v_void FROM public.void_transaction_with_pin(v_tx_id, 'Salah input', '999999', v_kasir_id);
      IF v_void.success THEN RAISE EXCEPTION 'FAIL: Wrong PIN accepted'; END IF;

      SELECT * INTO v_void FROM public.void_transaction_with_pin(v_tx_id, 'Pelanggan batal', '123456', v_kasir_id);
      IF NOT v_void.success OR v_void.auth_method <> 'owner_pin' THEN
        RAISE EXCEPTION 'FAIL: Valid Owner PIN void failed: %', v_void.message;
      END IF;

      SELECT stock_qty INTO v_stock FROM public.services WHERE id = v_retail_id;
      IF v_stock <> 15 THEN RAISE EXCEPTION 'FAIL: expected stock restored to 15, got %', v_stock; END IF;

      SELECT * INTO v_comm FROM public.v_kapster_commission_summary WHERE therapist_id = v_kapster_id;
      IF v_comm.total_tip <> 0 OR v_comm.total_payout <> 0 THEN
        RAISE EXCEPTION 'FAIL: voided tx tip was not rolled back! tip=%, payout=%', v_comm.total_tip, v_comm.total_payout;
      END IF;

      -- E. Owner generates 1x OTP, restocks +5, inserts walk-in queue
      PERFORM set_config('request.jwt.claims', '{"sub":"0e553900-993e-44f7-8503-195b0c7a537b","email":"owner-terminal@fenina.com","role":"authenticated","user_metadata":{"role":"Owner/Manager"}}', true);

      SELECT * INTO v_otp FROM public.generate_void_otp(v_owner_id);
      IF v_otp.otp_code !~ '^\\d{6}$' THEN RAISE EXCEPTION 'FAIL: OTP generation failed'; END IF;

      SELECT * INTO v_adj FROM public.adjust_service_stock(v_retail_id, 5, 'restock', 'Restock uji', v_owner_id);
      IF NOT v_adj.success OR v_adj.new_stock_qty <> 20 THEN RAISE EXCEPTION 'FAIL: Owner restock failed'; END IF;

      INSERT INTO public.walkin_queue (queue_number, guest_name, preferred_therapist_id, service_id, status)
      VALUES (1, 'Tamu Uji', v_kapster_id, v_service_id, 'Waiting');

      -- F. Kasir voids second tx using 1x OTP & is denied restock
      PERFORM set_config('request.jwt.claims', '{"sub":"6fca7dc8-89f5-4051-a140-749ab40be683","email":"cashier-terminal@fenina.com","role":"authenticated","user_metadata":{"role":"Kasir/Front Desk"}}', true);
      INSERT INTO public.transactions (id, customer_id, processed_by, shift_id, therapist_id, payment_method, status, total_amount, discount_amount)
      VALUES (v_tx2_id, '00000000-0000-0000-0000-000000000000', v_kasir_id, v_shift_id, v_kapster_id, 'QRIS', 'Done', 50000, 0);

      SELECT * INTO v_void FROM public.void_transaction_with_pin(v_tx2_id, 'Void pakai OTP', v_otp.otp_code, v_kasir_id);
      IF NOT v_void.success OR v_void.auth_method <> 'owner_otp' THEN
        RAISE EXCEPTION 'FAIL: OTP void failed: %', v_void.message;
      END IF;

      SELECT * INTO v_adj FROM public.adjust_service_stock(v_retail_id, 5, 'restock', 'Ilegal', v_kasir_id);
      IF v_adj.success THEN RAISE EXCEPTION 'FAIL: Kasir was allowed to restock'; END IF;

      -- Close shift with closing_notes and verify persistence
      UPDATE public.cash_shifts
      SET end_time = NOW(), actual_cash = 195000, expected_cash = 200000, closing_notes = 'Kurang Rp 5.000 beli galon', status = 'Closed'
      WHERE id = v_shift_id;

      IF NOT EXISTS (
        SELECT 1 FROM public.cash_shifts
        WHERE id = v_shift_id AND status = 'Closed' AND closing_notes = 'Kurang Rp 5.000 beli galon' AND (actual_cash - expected_cash) = -5000
      ) THEN
        RAISE EXCEPTION 'FAIL: Shift close with closing_notes failed';
      END IF;

      RESET ROLE;

      IF EXISTS (SELECT 1 FROM public.users WHERE id = v_owner_id AND void_otp_hash IS NOT NULL) THEN
        RAISE EXCEPTION 'FAIL: OTP was not burned after single use';
      END IF;

      IF (SELECT count(*) FROM public.stock_movements WHERE service_id = v_retail_id) <> 4 THEN
        RAISE EXCEPTION 'FAIL: expected 4 stock_movements rows (initial, sale, void_restore, restock)';
      END IF;

      -- G. Barbershop Membership Progression (OR rule) + Auto Tier Discount + Guest Exclusion + Void Rollback
      DECLARE
        v_member_id UUID := gen_random_uuid();
        v_mtx1 UUID := gen_random_uuid();
        v_mtx2 UUID := gen_random_uuid();
        v_mtx3 UUID := gen_random_uuid();
        v_guest RECORD;
        v_mem RECORD;
      BEGIN
        -- Walk-in Guest must remain Silver with 0 visits & NULL discount_id despite guest transactions
        SELECT membership_tier, total_kunjungan, discount_id INTO v_guest
        FROM public.customers WHERE id = '00000000-0000-0000-0000-000000000000';
        IF v_guest.membership_tier <> 'Silver' OR v_guest.total_kunjungan <> 0 OR v_guest.discount_id IS NOT NULL THEN
          RAISE EXCEPTION 'FAIL: Walk-in Guest was polluted: tier=%, visits=%, disc=%', v_guest.membership_tier, v_guest.total_kunjungan, v_guest.discount_id;
        END IF;

        -- Register new Silver member
        INSERT INTO public.customers (id, nama_lengkap, nomor_telepon, membership_tier)
        VALUES (v_member_id, 'Member Uji Barbershop', '081299998888', 'Silver');

        -- Tx 1: Rp 250.000 -> triggers OR rule immediately -> Gold + Gold 5% discount_id
        INSERT INTO public.transactions (id, customer_id, processed_by, shift_id, therapist_id, payment_method, status, total_amount, discount_amount)
        VALUES (v_mtx1, v_member_id, v_kasir_id, v_shift_id, v_kapster_id, 'Cash', 'Done', 250000, 0);

        SELECT membership_tier, discount_id, total_omset, total_kunjungan INTO v_mem
        FROM public.customers WHERE id = v_member_id;
        IF v_mem.membership_tier <> 'Gold' OR v_mem.discount_id <> 'd0000000-0000-0000-0000-000000000005' THEN
          RAISE EXCEPTION 'FAIL: Member did not upgrade to Gold (5%%): tier=%, disc=%', v_mem.membership_tier, v_mem.discount_id;
        END IF;

        -- Tx 2: Rp 450.000 -> total Rp 700.000 (still Gold)
        INSERT INTO public.transactions (id, customer_id, processed_by, shift_id, therapist_id, payment_method, status, total_amount, discount_amount)
        VALUES (v_mtx2, v_member_id, v_kasir_id, v_shift_id, v_kapster_id, 'QRIS', 'Done', 450000, 0);

        -- Tx 3: Rp 100.000 -> total Rp 800.000 (>= 750.000) -> Platinum + Platinum 10% discount_id
        INSERT INTO public.transactions (id, customer_id, processed_by, shift_id, therapist_id, payment_method, status, total_amount, discount_amount)
        VALUES (v_mtx3, v_member_id, v_kasir_id, v_shift_id, v_kapster_id, 'QRIS', 'Done', 100000, 0);

        SELECT membership_tier, discount_id INTO v_mem FROM public.customers WHERE id = v_member_id;
        IF v_mem.membership_tier <> 'Platinum' OR v_mem.discount_id <> 'd0000000-0000-0000-0000-000000000010' THEN
          RAISE EXCEPTION 'FAIL: Member did not upgrade to Platinum (10%%): tier=%, disc=%', v_mem.membership_tier, v_mem.discount_id;
        END IF;

        -- Void Tx 3 as Owner -> total drops back to Rp 700.000 -> reverts cleanly to Gold (5%)
        SET LOCAL ROLE authenticated;
        PERFORM set_config('request.jwt.claims', '{"sub":"0e553900-993e-44f7-8503-195b0c7a537b","email":"owner-terminal@fenina.com","role":"authenticated","user_metadata":{"role":"Owner/Manager"}}', true);
        SELECT * INTO v_void FROM public.void_transaction_with_pin(v_mtx3, 'Uji rollback tier', NULL, v_owner_id);
        IF NOT v_void.success THEN RAISE EXCEPTION 'FAIL: void tx3 failed: %', v_void.message; END IF;
        RESET ROLE;

        SELECT membership_tier, discount_id INTO v_mem FROM public.customers WHERE id = v_member_id;
        IF v_mem.membership_tier <> 'Gold' OR v_mem.discount_id <> 'd0000000-0000-0000-0000-000000000005' THEN
          RAISE EXCEPTION 'FAIL: Member did not revert to Gold after void: tier=%, disc=%', v_mem.membership_tier, v_mem.discount_id;
        END IF;
      END;
    END $$;
  `, 'End-to-End Login, Transaction, Stock, Commission, Walkin & Void Verification');

  console.log('\n=== SUCCESS: EMPTY DB MIGRATIONS + SEED + E2E ALL PASSED ===');
} finally {
  if (started) {
    try {
      execFileSync(PG_CTL, ['-D', PG_DATA, '-m', 'fast', 'stop'], { stdio: 'ignore' });
    } catch { /* ignore */ }
  }
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch { /* ignore */ }
}
