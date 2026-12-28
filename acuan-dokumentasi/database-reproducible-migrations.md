# Reproducible Database Migrations (`supabase/migrations`)

---

## 1. Latar Belakang & Akar Masalah Sebelumnya

Fitur baru (`walkin_queue`, `void_transaction_with_pin`, `stock_movements`, `adjust_service_stock`, dan komisi kapster) sudah berjalan di Supabase Cloud, namun belum bisa dibangun ulang dari repo karena:

1. **46 file legacy di `supabase/migrations/` gagal dari DB kosong:** tidak membuat tabel dasar (terpisah di `schema.sql`), ada 6 file `.sql.applied` yang dilewati CLI, dan 2 file tanpa prefix timestamp.
2. **14 migrasi aktif di Supabase Cloud belum tersimpan di repo.**
3. **Tambalan Tahap 0 masih manual (di luar migrasi):** `pgcrypto`, `transaction_items.quantity`, `cash_shifts.operator_name`, serta update trigger hitung total & audit log belum tercatat sehingga migrasi stok/komisi gagal jika dijalankan dari nol.
4. **Konfigurasi lokal & `seed.sql` belum siap:** belum ada `supabase/config.toml`, dan `seed.sql` masih memakai data lama (belum lengkap untuk login, transaksi ritel, dan void).

---

## 2. Pengarsipan File Legacy (Tanpa Penghapusan)

Untuk menjaga histori repo tetap utuh tanpa mengganggu urutan eksekusi migrasi baru:
- Seluruh **46 file legacy** dipindahkan ke folder arsip:
  ```text
  supabase/migrations_backup/legacy_202605_06/
  ```
- Folder `supabase/migrations/` kini **bersih** dan hanya memuat rangkaian migrasi resmi yang berurutan secara kronologis dan sinkron dengan skema produksi.

---

## 3. Daftar Lengkap 15 File Migrasi (`supabase/migrations/`)

Ringkasan kategori dari 15 file migrasi:
- **Konsolidasi skema awal (6 file — #1 s/d #6):** perapihan skema bawaan (`schema.sql` + 46 file legacy) agar bisa dijalankan bersih dari DB kosong.
- **Penyesuaian tabel/fungsi/view eksisting (7 file — #7–10, #12, #14–15):** menambah kolom, constraint, trigger, view, atau RPC pada tabel yang sudah ada (**tanpa membuat tabel baru**).
- **Tabel baru dari nol (2 file — #11 & #13):** hanya menambah tabel `public.walkin_queue` dan `public.stock_movements`.

| No | File Migrasi | Kategori | Ringkasan Perubahan Database |
| :-: | :--- | :--- | :--- |
| 1 | `20261222040151_base_schema.sql` | Konsolidasi Awal | Ekstensi `uuid-ossp`, tabel dasar (`users`, `therapists`, `discounts`, `customers`, `services`, `appointments`, `cash_shifts`, `transactions`, `transaction_items`, `audit_logs`), indeks dasar, constraint, dan trigger awal. |
| 2 | `20261222040221_idempotency_telemetry_nullable_customer_integrity.sql` | Konsolidasi Awal | Dukungan idempotensi (`session_id`), tabel `telemetry_logs`, `customer_id` nullable pada transaksi, dan fungsi RPC integrity checker. |
| 3 | `20261222040343_crm_ledger_revenue_view_and_auth.sql` | Konsolidasi Awal | Tabel `customer_loyalty_ledger`, view `v_daily_revenue` (`security_invoker`), kolom auth (`username`, `password_hash`, `password_salt`, `updated_at`), serta seed user dasar. |
| 4 | `20261222040442_rls_security_hardening.sql` | Konsolidasi Awal | Fungsi `get_current_user_role()`, RPC `get_user_salt()` & `verify_user_credentials()`, serta seluruh kebijakan RLS berbasis role (`Owner/Manager`, `Kasir/Front Desk`). |
| 5 | `20261222040515_fix_function_search_paths_and_anon_revokes.sql` | Konsolidasi Awal | Pengamanan `SET search_path` pada fungsi-fungsi DB dan pencabutan hak eksekusi berlebih dari `anon`. |
| 6 | `20261222062225_grant_data_api_table_privileges.sql` | Konsolidasi Awal | `GRANT` skema `public`, tabel, sequence, dan `ALTER DEFAULT PRIVILEGES` untuk `authenticated` & `service_role`. |
| 7 | `20261222070000_stage0_quantity_operator_and_trigger_fixes.sql` | Penyesuaian Eksisting | **Rekonsiliasi Tahap 0 (idempoten):** memastikan skema `extensions` + ekstensi `pgcrypto`, menambah `transaction_items.quantity` (`CHECK > 0`) & `cash_shifts.operator_name`, memperbarui `fn_recalculate_and_validate_transaction_total()` (`harga * quantity`) dan `fn_log_table_activity()` (mapping JWT email terminal + FK guard). |
| 8 | `20261223084147_add_therapist_id_to_transactions.sql` | Penyesuaian Eksisting | Tambah `transactions.therapist_id` (FK ke `therapists.id`) + indeks untuk pencatatan kapster per transaksi. |
| 9 | `20261223090206_add_commission_rate_to_therapists.sql` | Penyesuaian Eksisting | Tambah kolom `therapists.commission_rate`. |
| 10 | `20261223090847_update_therapists_commission_rate_percentage.sql` | Penyesuaian Eksisting | Penyesuaian `commission_rate` ke persentase (`0–100%`) dan pembuatan view `v_kapster_commission_summary`. |
| 11 | `20261224024834_create_walkin_queue_table.sql` | **Tabel Baru** | Pembuatan tabel baru **`walkin_queue`** (antrean walk-in & status kursi), indeks unik nomor antrean harian, indeks status/kursi, dan RLS. |
| 12 | `20261228025727_add_void_pin_and_otp_authorization.sql` | Penyesuaian Eksisting | **Tanpa tabel baru:** kolom `void_pin_hash`, `void_otp_hash`, `void_otp_expires_at`, `void_pin_failed_attempts`, `void_pin_locked_until` pada `users`; `transactions.void_approved_by`; pembatasan hak akses kolom `authenticated`; trigger anti-bypass `trg_guard_transaction_void`; serta 4 RPC (`set_owner_void_pin`, `generate_void_otp`, `get_owner_void_pin_status`, `void_transaction_with_pin`). |
| 13 | `20261228033200_add_retail_products_and_stock_movements.sql` | **Tabel Baru** + Penyesuaian | Kolom produk ritel pada `services` (`item_type`, `stock_qty`, `min_stock_alert`, `sku`, `updated_at`), tabel ledger baru **`stock_movements`** (+ RLS & indeks idempoten), 3 trigger otomatis (`trg_log_initial_retail_stock`, `trg_deduct_retail_stock_on_sale`, `trg_restore_retail_stock_on_void`), dan RPC Owner-only `adjust_service_stock()`. |
| 14 | `20261228033830_allow_zero_duration_for_retail_services.sql` | Penyesuaian Eksisting | Pembaruan constraint `chk_positive_duration` agar produk ritel boleh memiliki `duration_minutes = 0` sementara layanan jasa tetap wajib `> 0`. |
| 15 | `20261228034017_harden_stock_triggers_and_update_commission_view.sql` | Penyesuaian Eksisting | Pencabutan `EXECUTE` langsung pada 3 fungsi trigger stok dari `PUBLIC, anon, authenticated`, serta pembaruan `v_kapster_commission_summary` agar komisi kapster **khusus menghitung item jasa** (`item_type <> 'retail'`). |

---

## 4. Konfigurasi Lokal & Master Seed

### A. `supabase/config.toml`
Menyediakan konfigurasi standar Supabase CLI lokal:
- Port API `54321`, Postgres `54322`, Studio `54323`, PostgreSQL major version `15`.
- `[db.migrations] enabled = true` dan `[db.seed] enabled = true` menunjuk ke `./seed.sql`.
- `[api] extra_search_path = ["public", "extensions"]`.

### B. `supabase/seed.sql` (Idempoten)
Seluruh statement menggunakan `ON CONFLICT DO NOTHING` atau pengecekan eksistensi sehingga aman dijalankan berulang kali:

| Data Master | Isi Seed | Kegunaan |
| :--- | :--- | :--- |
| **Akun Aplikasi (`public.users`)** | `owner / ownerpassword` (Owner/Manager), `kasir / kasirpassword` (Kasir/Front Desk), serta akun cermin terminal `owner-terminal@fenina.com` & `cashier-terminal@fenina.com`. | Login aplikasi langsung bekerja + audit log & rate-limit void kasir terhubung valid. |
| **PIN Void Dev Owner** | Default `123456` (di-hash `bcrypt` pada `Owner Utama`, hanya diisi jika `void_pin_hash IS NULL`). | Void oleh kasir bisa langsung diuji dari database kosong tanpa setup manual. |
| **Akun Terminal (`auth.users` & `auth.identities`)** | `owner-terminal@fenina.com` & `cashier-terminal@fenina.com` dengan password lokal `TerminalLocal123!` dan `raw_user_meta_data.role` sesuai peran. | Dibutuhkan oleh Edge Function `supabase/functions/authenticate` saat login lokal. |
| **Pelanggan Default (`public.customers`)** | `Walk-in Customer/Guest` (`00000000-0000-0000-0000-000000000000`). | Fallback FK wajib untuk transaksi tamu walk-in. |
| **Diskon (`public.discounts`)** | Platinum Member 10%, Gold Member 5%. | Perhitungan diskon otomatis berdasarkan tier member. |
| **Kapster (`public.therapists`)** | `Dimas` (komisi 40%) dan `Raka` (komisi 35%). | Pilihan kapster aktif di POS, Booking, Antrean Walk-in, dan Komisi. |
| **Katalog (`public.services`)** | 6 layanan barbershop (`service`) + 2 produk ritel (`retail`: *Waterbased Pomade Strong Hold 100g* stok `15`, *Matte Hair Clay 80g* stok `12`). | Langsung siap checkout jasa & ritel, sekaligus memicu pencatatan `'initial'` di `stock_movements`. |

---

## 5. Cara Membangun Database dari Nol

### Opsi 1 — Menggunakan Supabase CLI + Docker (Local Full Stack)
1. Pastikan **Docker Desktop** sedang berjalan.
2. Jalankan stack lokal dan terapkan semua migrasi + seed otomatis:
   ```powershell
   npx supabase start
   npx supabase db reset
   ```
3. Jalankan Edge Function `authenticate` secara lokal dengan secret `TERMINAL_PASSWORD` (sesuai akun terminal di `seed.sql`):
   ```powershell
   # Buat file supabase/.env.local berisi:
   # TERMINAL_PASSWORD=*********
   npx supabase functions serve authenticate --env-file supabase/.env.local
   ```
4. Arahkan `.env.local` frontend ke URL & anon key lokal dari output `npx supabase start`, lalu jalankan aplikasi:
   ```env
   VITE_SUPABASE_URL=http://127.0.0.1:54321
   VITE_SUPABASE_ANON_KEY=<anon_key_lokal_dari_supabase_start>
   ```
   ```powershell
   npm run dev
   ```

### Opsi 2 — Push ke Project Supabase Baru (Cloud / Staging)
```powershell
npx supabase link --project-ref <PROJECT_REF_BARU>
npx supabase db push
```
Lalu jalankan `supabase/seed.sql` di SQL Editor (atau via `psql`), deploy Edge Function `authenticate`, dan set secret `TERMINAL_PASSWORD` di project tersebut.

---

## 6. Hasil Verifikasi Nyata dari Database Kosong

Pengujian otomatis dapat dijalankan ulang kapan saja langsung dari repo lewat perintah:
```powershell
npm run test:db
```
*(Menjalankan [scripts/verify-empty-db.mjs](./scripts/verify-empty-db.mjs) pada instance PostgreSQL sementara yang benar-benar kosong via `initdb` → 15 migrasi berurutan → 2× `seed.sql` → uji E2E, lalu membersihkan folder sementara secara otomatis.)*

---

## 7. Penggunaan AI

AI digunakan sebagai asisten teknis untuk membantu mengecek perbedaan skema antara Supabase Cloud dan `supabase/migrations/`, merapikan urutan file migrasi beserta `supabase/seed.sql` dan `supabase/config.toml`, serta membuat skrip uji otomatis untuk memverifikasi migrasi dari database kosong hingga alur login, transaksi, stok, dan void berjalan normal.