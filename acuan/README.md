# Log Perbaikan & Acuan (`system-pos` → POS Barbershop)

## 1. Perbaikan Kode Frontend (8 File)

| File | Perbaikan |
| :--- | :--- |
| `src/hooks/useAuth.ts` | Panggil `supabase.auth.setSession()` saat login & reload sesi (sebelumnya selalu kirim `anon` → `401`). Simpan `refresh_token` & daftarkan ulang operator audit. |
| `src/App.tsx` | Tunda fetch data & integrity check sampai `isLoggedIn === true`; bersihkan pelanggan hantu lama di `LOCAL_CUSTOMER_CACHE` agar tidak picu FK `409`. |
| `src/components/POSTerminalView.tsx` | Kirim `shift_id` saat checkout, auto-upsert `activeShift`, reset `selectedCustomerId` yang tidak ada di Cloud, dan fallback otomatis ke *Walk-in Guest* bila kena FK `23503`. |
| `src/components/pos/ReceiptModal.tsx` | Pindahkan `useState` ke atas `if (!isOpen) return null;` (fix React Rules of Hooks). |
| `src/types.ts` | Tambah field opsional `shift_id` pada `OfflineTransaction`. |
| `src/utils/syncEngine.js` | Kirim `quantity` pada `transaction_items` + auto-recovery FK `23503` (*Walk-in Guest*) saat sync transaksi. |
| `src/sw.js` | Tambah handler `CREATE_CASH_SHIFT` & `CLOSE_CASH_SHIFT`, lengkapi payload transaksi (`shift_id`, `quantity`, `session_id`), + auto-recovery FK `23503`. |
| `src/utils/storageEngine.js` | Ubah `detectClockDrift()` dari `GET /rest/v1/` (tanpa token → spam `401`) ke `HEAD /rest/v1/services?select=id&limit=1` dengan `Bearer` token. |

---

## 2. Perbaikan Database Supabase Cloud (`xvrfpxmcovjbbkqlgbuo`)

| Target | Perbaikan |
| :--- | :--- |
| `public.transaction_items` | Tambah kolom `quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0)`. |
| `public.cash_shifts` | Tambah kolom `operator_name TEXT`. |
| `fn_recalculate_and_validate_transaction_total()` | Perbaiki rumus total menjadi `harga * quantity` (sebelumnya tanpa `quantity`). |
| `fn_log_table_activity()` | Petakan JWT `email` ke `public.users.id` + FK guard agar insert/update `services`, `customers`, `appointments`, `therapists` tidak error `audit_logs_performed_by_fkey`. |
| `public.customers` & `public.services` | Seed `Walk-in Customer/Guest` (`00000000-0000-0000-0000-000000000000`), 3 layanan awal, dan reload schema PostgREST. |

---
