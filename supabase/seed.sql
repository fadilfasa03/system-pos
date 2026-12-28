-- =============================================================================
-- BarberDesk POS — Master Data Seed Script (Idempotent)
-- Enables immediate Login, Shift, Checkout (Service & Retail), and Void from
-- a brand-new empty database without manual SQL edits.
--
-- Default Dev Credentials:
--   Owner : owner / ownerpassword   (Default Void PIN: 123456 — change in Settings)
--   Kasir : kasir / kasirpassword
--   Local Terminal Auth Password (for local Supabase Auth): TerminalLocal123!
-- =============================================================================

-- 1. Core Application Users (Owner, Kasir & Terminal Mirror Accounts)
INSERT INTO public.users (id, email, username, nama_lengkap, role, password_salt, password_hash, is_active)
VALUES
  (
    'e0000000-0000-0000-0000-000000000001',
    'owner@fenina.com',
    'owner',
    'Owner Utama',
    'Owner/Manager',
    '5c91a32b8e0f1d7a',
    '75e2c1fb2e2554f62b188ae39a1469e573d6c3744e550048cff47f4584a701b5',
    TRUE
  ),
  (
    'e0000000-0000-0000-0000-000000000000',
    'kasir@fenina.com',
    'kasir',
    'Kasir Barbershop',
    'Kasir/Front Desk',
    '9f72b64d1f2e4a8b',
    '315a8c4f14ed9b2bf09fb48af8be56a0aead98230f273a5a7cce2538a278856d',
    TRUE
  ),
  (
    'e0000000-0000-0000-0000-000000000003',
    'owner-terminal@fenina.com',
    'owner_terminal',
    'Terminal Owner',
    'Owner/Manager',
    'dummy_salt',
    'dummy_hash',
    TRUE
  ),
  (
    'e0000000-0000-0000-0000-000000000002',
    'cashier-terminal@fenina.com',
    'cashier_terminal',
    'Terminal Kasir',
    'Kasir/Front Desk',
    'dummy_salt',
    'dummy_hash',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- Set default dev Void PIN (123456) on Owner Utama ONLY if not yet configured
UPDATE public.users
SET void_pin_hash = extensions.crypt('123456', extensions.gen_salt('bf', 10))
WHERE id = 'e0000000-0000-0000-0000-000000000001'
  AND void_pin_hash IS NULL;

-- 2. Default Walk-in Customer / Guest (Required FK fallback for Guest Checkout)
INSERT INTO public.customers (id, nama_lengkap, nomor_telepon, membership_tier, total_omset, total_kunjungan)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  'Walk-in Customer/Guest',
  '000000000000',
  'Silver',
  0.00,
  0
)
ON CONFLICT (id) DO NOTHING;

-- 3. Default Discounts
INSERT INTO public.discounts (id, nama, tipe, nilai, is_active)
VALUES
  ('d0000000-0000-0000-0000-000000000010', 'Platinum Member 10%', 'percentage', 10.00, TRUE),
  ('d0000000-0000-0000-0000-000000000005', 'Gold Member 5%', 'percentage', 5.00, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 4. Default Active Kapsters (with commission percentage)
INSERT INTO public.therapists (id, nama, commission_rate, is_active)
VALUES
  ('511f0ba3-fa08-4829-b7ee-edb5efde6e87', 'Dimas', 40.00, TRUE),
  ('00502fea-633c-4824-b0f5-b8d57609cdc4', 'Raka', 35.00, TRUE)
ON CONFLICT (id) DO NOTHING;

-- 5. Barbershop Services & Sample Retail Products
INSERT INTO public.services (
  id, nama_layanan, harga_jual, kategori, duration_minutes,
  item_type, stock_qty, min_stock_alert, sku, description, available_offline, is_active
)
VALUES
  (
    '11111111-1111-1111-1111-111111111111',
    'Potong Rambut Klasik',
    50000.00,
    'Potong Rambut',
    30,
    'service',
    NULL,
    5,
    NULL,
    'Potong rambut rapi klasik + finishing pomade & hot towel.',
    TRUE,
    TRUE
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    'Cukur Jenggot & Kumis',
    35000.00,
    'Cukur & Jenggot',
    20,
    'service',
    NULL,
    5,
    NULL,
    'Trim jenggot & kumis presisi dengan pisau cukur + aftershave.',
    TRUE,
    TRUE
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    'Keramas & Pijat Kepala',
    40000.00,
    'Keramas & Perawatan',
    25,
    'service',
    NULL,
    5,
    NULL,
    'Keramas menyegarkan dengan hair tonic & pijat relaksasi kepala.',
    TRUE,
    TRUE
  ),
  (
    '44444444-4444-4444-4444-444444444444',
    'Potong Rambut Fade & Styling',
    65000.00,
    'Potong Rambut',
    35,
    'service',
    NULL,
    5,
    NULL,
    'Skin fade / mid fade presisi oleh kapster senior + styling clay.',
    TRUE,
    TRUE
  ),
  (
    '55555555-5555-5555-5555-555555555555',
    'Paket Lengkap Cukur & Keramas',
    85000.00,
    'Potong Rambut',
    45,
    'service',
    NULL,
    5,
    NULL,
    'Potong rambut, cukur jenggot, keramas, hot towel & hair tonic.',
    TRUE,
    TRUE
  ),
  (
    '66666666-6666-6666-6666-666666666666',
    'Pewarnaan Rambut Pria',
    120000.00,
    'Pewarnaan Rambut',
    45,
    'service',
    NULL,
    5,
    NULL,
    'Pewarnaan rambut natural hitam/cokelat/fashion khusus pria.',
    TRUE,
    TRUE
  ),
  (
    '77777777-7777-7777-7777-777777777771',
    'Waterbased Pomade Strong Hold 100g',
    85000.00,
    'Pomade & Styling',
    0,
    'retail',
    15,
    5,
    'PMD-WB-100',
    'Hold kuat, kilau natural, mudah dibilas dengan air.',
    TRUE,
    TRUE
  ),
  (
    '77777777-7777-7777-7777-777777777772',
    'Matte Hair Clay 80g',
    90000.00,
    'Pomade & Styling',
    0,
    'retail',
    12,
    5,
    'CLY-MT-080',
    'Tekstur matte alami tanpa kilap untuk gaya modern & textured crop.',
    TRUE,
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- 6. Local Supabase Auth Terminal Accounts (for `supabase/functions/authenticate`)
-- Only inserts if Supabase Auth schema (`auth.users`) is present and accounts do not exist yet.
DO $$
DECLARE
  v_owner_auth_id UUID := '0e553900-993e-44f7-8503-195b0c7a537b';
  v_kasir_auth_id UUID := '6fca7dc8-89f5-4051-a140-749ab40be683';
  v_encrypted_pw TEXT;
BEGIN
  IF to_regclass('auth.users') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'encrypted_password'
     ) THEN
    v_encrypted_pw := extensions.crypt('TerminalLocal123!', extensions.gen_salt('bf'));

    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'owner-terminal@fenina.com') THEN
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
      ) VALUES (
        '00000000-0000-0000-0000-000000000000',
        v_owner_auth_id,
        'authenticated',
        'authenticated',
        'owner-terminal@fenina.com',
        v_encrypted_pw,
        NOW(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"role":"Owner/Manager"}'::jsonb,
        NOW(),
        NOW(),
        '', '', '', ''
      );

      IF to_regclass('auth.identities') IS NOT NULL THEN
        INSERT INTO auth.identities (
          id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
        ) VALUES (
          gen_random_uuid(),
          v_owner_auth_id,
          v_owner_auth_id::text,
          jsonb_build_object('sub', v_owner_auth_id::text, 'email', 'owner-terminal@fenina.com'),
          'email',
          NOW(), NOW(), NOW()
        ) ON CONFLICT DO NOTHING;
      END IF;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'cashier-terminal@fenina.com') THEN
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token
      ) VALUES (
        '00000000-0000-0000-0000-000000000000',
        v_kasir_auth_id,
        'authenticated',
        'authenticated',
        'cashier-terminal@fenina.com',
        v_encrypted_pw,
        NOW(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{"role":"Kasir/Front Desk"}'::jsonb,
        NOW(),
        NOW(),
        '', '', '', ''
      );

      IF to_regclass('auth.identities') IS NOT NULL THEN
        INSERT INTO auth.identities (
          id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
        ) VALUES (
          gen_random_uuid(),
          v_kasir_auth_id,
          v_kasir_auth_id::text,
          jsonb_build_object('sub', v_kasir_auth_id::text, 'email', 'cashier-terminal@fenina.com'),
          'email',
          NOW(), NOW(), NOW()
        ) ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;
END $$;
