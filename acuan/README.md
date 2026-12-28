# Log Perbaikan & Progres (`system-pos` → POS Barbershop)

---

## Tahap 0 — Perbaikan Fondasi & Sinkronisasi Supabase Cloud *(Selesai)*

Fokus: memastikan aplikasi jalan normal di lokal, login terautentikasi, simpan shift & transaksi langsung ke Cloud, serta bebas error console.

### Kode Frontend
| File | Perbaikan |
| :--- | :--- |
| `src/hooks/useAuth.ts` | Panggil `supabase.auth.setSession()` saat login & reload sesi (fix `401` karena sebelumnya kirim `anon`), simpan `refresh_token`, daftarkan operator audit. |
| `src/App.tsx` | Tunda fetch data & integrity check sampai `isLoggedIn === true`; bersihkan pelanggan lama di `LOCAL_CUSTOMER_CACHE` (fix FK `409`). |
| `src/components/POSTerminalView.tsx` | Kirim `shift_id` saat checkout, auto-upsert `activeShift`, reset `selectedCustomerId` tidak valid, dan fallback otomatis ke *Walk-in Guest* bila kena FK `23503`. |
| `src/components/pos/ReceiptModal.tsx` | Pindahkan `useState` ke atas `if (!isOpen) return null;` (fix React Rules of Hooks). |
| `src/types.ts` | Tambah field opsional `shift_id` pada `OfflineTransaction`. |
| `src/utils/syncEngine.js` | Kirim `quantity` pada `transaction_items` + auto-recovery FK `23503` saat sync transaksi. |
| `src/sw.js` | Tambah handler `CREATE_CASH_SHIFT` & `CLOSE_CASH_SHIFT`, lengkapi payload transaksi (`shift_id`, `quantity`, `session_id`), + auto-recovery FK `23503`. |
| `src/utils/storageEngine.js` | Ubah `detectClockDrift()` dari `GET /rest/v1/` (tanpa token → spam `401`) ke `HEAD /rest/v1/services?select=id&limit=1` dengan `Bearer` token. |

### Database Supabase Cloud (`xvrfpxmcovjbbkqlgbuo`)
| Target | Perbaikan |
| :--- | :--- |
| `public.transaction_items` | Tambah kolom `quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0)`. |
| `public.cash_shifts` | Tambah kolom `operator_name TEXT`. |
| `fn_recalculate_and_validate_transaction_total()` | Perbaiki rumus total menjadi `harga * quantity`. |
| `fn_log_table_activity()` | Petakan JWT `email` ke `public.users.id` + FK guard (fix `audit_logs_performed_by_fkey` saat tambah layanan/pelanggan/jadwal/terapis). |
| `public.customers` & `public.services` | Seed `Walk-in Customer/Guest` (`00000000-0000-0000-0000-000000000000`), 3 layanan awal, dan reload schema PostgREST. |

---

## Tahap 1 — Pengembangan Fitur POS Barbershop 

### Sudah Dikerjakan
| Fitur | File | Ringkasan |
| :--- | :--- | :--- |
| **Pilihan Ukuran Struk 58mm / 80mm** | `src/components/pos/ReceiptModal.tsx`, `src/components/POSTerminalView.tsx`, `src/index.css` | Tambah toggle kertas **58mm / 80mm** (tersimpan di `localStorage`), penyesuaian lebar preview & `@page`, serta fix selector `@media print` (`#thermal-receipt-area`). |
| **Cegah Double-Submit Checkout** | `src/components/POSTerminalView.tsx`, `src/components/pos/CartPanel.tsx` | Kunci sinkron via `useRef` + state `isCheckingOut`, tombol checkout disabled + spinner *"Memproses Transaksi..."*, dan kunci ubah keranjang/pelanggan saat proses kirim berlangsung. |
| **Rebranding Tema Barbershop** | `src/index.css`, `index.html`, `vite.config.ts`, `metadata.json`, `public/favicon.svg`, `public/pwa-*.png`, `src/components/*`, `src/utils/typography.ts`, `src/utils/dashboardSelectors.ts`, `public.services` | Rebranding penuh ke **BarberDesk / Gentlemen's Barbershop** tanpa ubah layout: latar utama krem hangat (`#F2E7D8`) + kartu gading (`#FCF9F4`), aksen/tombol utama cokelat (`#6F4E37`), sidebar & footer hitam matte (`#141414`), istilah *terapis → kapster*, aset visual & favicon barbershop, serta 6 layanan barbershop di Supabase Cloud. |
| **Perbaikan Uang Laci per Shift & Reset Uang Diterima** | `src/utils/dashboardSelectors.ts`, `src/hooks/useDashboardData.ts`, `src/utils/storageEngine.js`, `src/App.tsx`, `src/components/POSTerminalView.tsx`, `src/components/DashboardView.tsx`, `src/components/pos/ReceiptModal.tsx` | Hitung `expected_cash` uang laci khusus berdasarkan `shift_id` aktif (online + offline Cash tanpa duplikasi & tidak tercampur shift lain), sinkron saat checkout/void/tutup shift dari POS & Dashboard, serta auto-reset input `Jumlah Uang Diterima` setiap modal struk dibuka/ditutup. |
| **Perbaikan Reservasi Booking Kapster** | `src/components/AppointmentsView.tsx`, `src/App.tsx` | Auto-pilih kapster pertama saat drawer dibuka, default pelanggan ke `Walk-in Customer/Guest`, tampilkan indikator field wajib yang belum diisi, abaikan jadwal `Cancelled`/`Done` saat cek bentrok, perbaiki zona waktu `appointment_ts` ke WIB (`+07:00`), dan simpan langsung ke Supabase saat online (fallback antrean saat offline). |
| **Pencatatan Kapster per Transaksi (Opsi A — Siap Komisi)** | `public.transactions` (`therapist_id` + index), `src/types.ts`, `src/App.tsx`, `src/components/POSTerminalView.tsx`, `src/components/pos/CartPanel.tsx`, `src/components/pos/ReceiptModal.tsx`, `src/utils/syncEngine.js`, `src/sw.js`, `src/utils/storageEngine.js` | Tambah pilihan **Kapster** di Terminal POS (wajib pilih sebelum checkout, otomatis terisi jika berasal dari Booking), simpan `therapist_id` di transaksi online & offline, dan tampilkan nama kapster pada struk thermal. |
| **Komisi Kapster Persentase (%) Sebelum Diskon** | `public.therapists` (`commission_rate` 0–100%), `public.v_kapster_commission_summary`, `src/types.ts`, `src/App.tsx`, `src/components/UserManagementView.tsx`, `src/utils/syncEngine.js`, `src/sw.js` | Kolom `commission_rate` (0–100%) + view `v_kapster_commission_summary` (komisi dihitung dari subtotal layanan sebelum diskon: `total_amount + discount_amount`), tampilkan kolom **Komisi (%)** & input persentase pada daftar kapster, sinkron online/offline. |
| **Halaman Laporan Komisi Kapster** | `src/components/KapsterCommissionView.tsx`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/utils/storageEngine.js` | Halaman khusus **Komisi Kapster** (Owner/Manager) dengan filter periode (Hari Ini, 7 Hari, Bulan Ini, Semua, Custom Tanggal), tabel komisi per kapster (online + antrean offline tanpa duplikasi), drawer rincian transaksi per kapster, dan Export CSV. |
| **Papan Antrean Walk-in & Status Kursi** | `public.walkin_queue` (+ RLS & index), `src/components/WalkinQueueView.tsx`, `src/types.ts`, `src/components/Sidebar.tsx`, `src/App.tsx`, `src/components/POSTerminalView.tsx` | Menu baru **Antrean & Kursi** dengan status kursi kapster live (*Tersedia / Sedang Cukur Walk-in / Sedang Cukur Booking / Istirahat*), pengingat booking berikutnya, antrean walk-in (`#A01`, kapster pilihan atau *Bebas*), check-in booking hari ini, serta tombol *Selesai & Bayar POS* yang otomatis mengisi POS dan membebaskan kursi saat lunas. |
| **Riwayat Transaksi di Terminal POS** | `src/components/pos/TransactionHistoryTab.tsx`, `src/components/POSTerminalView.tsx`, `src/App.tsx` | Tambah sub-tab **Kasir POS \| Riwayat Transaksi** di Terminal POS (tanpa tambah menu Sidebar & tanpa ubah DB): filter periode (Kasir: *Hari Ini / Shift Aktif*; Owner: + *7 Hari / Bulan Ini / Semua / Custom*), pencarian & filter metode/status, gabung data online + antrean offline, modal detail & **Cetak Ulang Struk 58mm/80mm**, **Void Transaksi** dengan koreksi otomatis `expected_cash` shift aktif, dan Export CSV (Owner). |
| **Optimasi Tampilan Tablet & Sidebar Adaptif** | `src/App.tsx`, `src/components/Sidebar.tsx`, `src/index.css`, `src/utils/typography.ts`, `src/components/*`, `src/components/pos/*` | Optimasi responsif khusus tablet potret (`768x1024`, `820x1180`) & lanskap (`1024x768`, `1180x820`) tanpa merusak HP/laptop: tombol toggle sidebar aksesibel (`aria-expanded`, `44x44px`), drawer overlay di potret (default tersembunyi, tutup via luar/tombol/menu/`Esc`), collapsible sidebar di lanskap (default tampil, konten melebar via `@container`, pilihan tersimpan di `sessionStorage`, aman saat rotasi layar), grid 2 kolom potret / 3 kolom lanskap, teks isi & input minimal `16px`, target sentuh `~44x44px`, bebas fitur bergantung hover (tombol hapus katalog selalu tampil, grafik Dashboard mendukung tap), dan bebas scroll horizontal. |
| **Otorisasi Void Hybrid (PIN Tetap + Kode 1× Pakai 5 Menit)** | `public.users` (+5 kolom hash/OTP/lockout), `public.transactions` (`void_approved_by` + trigger anti-bypass `trg_guard_transaction_void`), 4 RPC (`set_owner_void_pin`, `generate_void_otp`, `get_owner_void_pin_status`, `void_transaction_with_pin`), `src/components/VoidAuthCard.tsx`, `src/App.tsx`, `src/components/POSTerminalView.tsx`, `src/components/pos/ReceiptModal.tsx`, `src/components/pos/TransactionHistoryTab.tsx` | **0 tabel baru & 0 tab Sidebar baru**: kartu pengaturan PIN tetap 6 digit (bcrypt) dan tombol *Buat Kode Void 1× Pakai (5 menit)* ditempatkan langsung di tab **Pengaturan** khusus Owner/Manager. Kasir wajib memasukkan PIN Owner atau Kode 1× Pakai (langsung hangus setelah dipakai, anti brute-force 5× salah → kunci 5 menit) saat void di modal struk maupun tab Riwayat Transaksi; Owner langsung disetujui; trigger DB memblokir bypass `UPDATE status='Voided'` di luar RPC. |

---

## Tahap 2 — Produk Ritel, Inventori & Pengelolaan Katalog

| Fitur | File | Ringkasan |
| :--- | :--- | :--- |
| **Produk Ritel, Stok Barang & Pemisahan Komisi Jasa** | `public.services` (`item_type`, `stock_qty`, `min_stock_alert`, `sku`, `updated_at`, `chk_positive_duration`), `public.v_kapster_commission_summary`, trigger `trg_deduct_retail_stock_on_sale` & `trg_restore_retail_stock_on_void`, `src/types.ts`, `src/App.tsx`, `src/utils/syncEngine.js`, `src/components/pos/ProductCatalog.tsx`, `src/components/pos/CartPanel.tsx`, `src/components/POSTerminalView.tsx`, `src/components/pos/TransactionHistoryTab.tsx`, `src/components/AppointmentsView.tsx`, `src/components/WalkinQueueView.tsx`, `src/components/KapsterCommissionView.tsx` | Tambah dukungan **Produk Ritel** di `services` dengan pengurangan stok otomatis saat checkout dan pengembalian stok otomatis saat void. Terminal POS dilengkapi filter *Semua / Jasa Cukur / Produk Ritel*, badge sisa stok & batas keranjang sesuai stok tersedia, pilihan Kapster otomatis opsional untuk transaksi khusus ritel, serta filter jenis item (*Semua Item / Layanan Jasa / Produk Ritel*, default semua) + badge ritel di **Riwayat Transaksi**. Dropdown Booking & Walk-in difilter hanya menampilkan jasa, dan **Komisi Kapster** dihitung **khusus dari item jasa saja** (produk ritel dikecualikan). |
| **Kartu Mutasi Stok & Tombol Edit Katalog** | `public.stock_movements` (+ RLS, indeks idempoten & trigger `trg_log_initial_retail_stock`), RPC `adjust_service_stock`, `src/App.tsx`, `src/utils/syncEngine.js`, `src/sw.js`, `src/components/ServiceCatalogView.tsx` | Tambah tombol **Edit** pada setiap kartu layanan/produk di Katalog (sinkron online & antrean offline `UPDATE_SERVICE` + simpan `duration_minutes` penuh termasuk di Service Worker), filter tipe & indikator stok menipis/habis, serta modal **Kartu Stok** berisi form **Restock / Koreksi Opname** khusus Owner dan riwayat lengkap mutasi keluar-masuk barang (`Stok Awal`, `Penjualan POS`, `Kembali (Void)`, `Restock`, `Koreksi`). |
| **Perbaikan Kalender Dinamis & Agenda Minggu Jadwal Kapster** | `src/components/AppointmentsView.tsx`, `src/App.tsx` | Ganti tanggal hardcoded (`24 Okt 2023`) menjadi tanggal live WIB (`Asia/Jakarta`), aktifkan tombol `<` / `>`, klik tanggal (date picker), dan tombol cepat **Hari Ini**, filter booking & deteksi bentrok per tanggal yang dipilih, tambah field **Tanggal Booking** di form reservasi (tersimpan akurat ke `appointment_ts`), serta aktifkan tampilan **Agenda Minggu** 7 hari (Senin–Minggu). |
