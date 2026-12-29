# Rangkuman Penggunaan AI & Daftar Hal yang Belum Dikerjakan

---

## A. Rangkuman Penggunaan AI

Selama pengerjaan proyek ini, saya menggunakan AI untuk **belajar memahami kode & konsep teknis, berdiskusi memilih desain, sekaligus membantu menulis kode dan SQL migrasi**, sementara arah fitur, pemilihan opsi, review hasil, serta pengujian langsung tetap saya lakukan sendiri:

1. **Belajar Memahami Kode Lama & Konsep Teknis:**
   - Membedah alur aplikasi lama, hubungan frontend React/PWA dengan Supabase Auth, JWT session, Row Level Security (RLS), trigger Postgres, hingga cara kerja *offline sync queue*.
   - Mempelajari akar penyebab error yang muncul saat pengujian (seperti error `401`, pelanggaran *Rules of Hooks*, FK `audit_logs`.
2. **Diskusi Konsep:**
   - Membandingkan beberapa opsi arsitektur sebelum menulis kode, misalnya: cara mencatat kapster tanpa merusak alur *walk-in*, rumus komisi persentase sebelum diskon, menempatkan **Riwayat Transaksi** sebagai sub-tab agar sidebar tidak penuh, merancang **Otorisasi Void Hybrid** (PIN tetap + Kode 1× pakai 5 menit agar aman saat Owner di luar lokasi tanpa menambah tabel/menu), serta memilih skema produk ritel + `stock_movements` dengan komisi khusus jasa.
   - Membedah masukan terkait *reproducible migrations* dan memutuskan pengarsipan file legacy tanpa menghapus histori lama.
3. **Penulisan Kode, SQL Migrasi, Debugging & Verifikasi:**
   - Memanfaatkan AI untuk membantu menulis dan memodifikasi kode frontend, migrasi SQL, serta skrip uji otomatis.
   - Menindaklanjuti temuan bug dan perbaikan tampilan dari hasil pengujian langsung di browser/DevTools secara manual.

---

## B. Hal yang Belum Dikerjakan (Acuan `04`)

### 1. Sisa Tahap 1 — MVP Barbershop *(Belum / Parsial)*

| Referensi | Item | Status Saat Ini |
| :--- | :--- | :--- |
| `04` / `G-09` | **Cetak Struk Bluetooth/USB (ESC/POS)** | Pilihan kertas **58mm/80mm** dan **Kirim Struk WhatsApp (`wa.me` + Salin Teks)** sudah tersedia, tetapi cetak printer thermal masih memakai dialog `window.print()` browser (belum cetak langsung via Web Bluetooth/USB ESC/POS). |

---

### 2. Sisa Tahap 2 — Pelengkap Penting

| Referensi | Item | Keterangan |
| :--- | :--- | :--- |
| `04` / `G-07` | **Bayar Campur (*Split Payment*), Diskon Manual & *Open Bill*** | Baru mendukung 1 metode bayar per nota + diskon otomatis tier member; belum ada *split payment* (misal Tunai + QRIS), diskon manual/voucher kasir, dan tahan nota (*open bill*). |
| `04` / `G-04`, `G-12` | **Kas Keluar (*Petty Cash*)** | **Catatan Tip Kapster** sudah tersedia (`transactions.tip_amount`, terpisah dari omset & laci kas, tampil di *Komisi Kapster* + Excel); pencatatan kas keluar operasional harian (*petty cash*) di shift belum ditambahkan. |
| `04` / `G-12` | **Ekspor Laporan PDF** | Dashboard Owner sudah memiliki **1 filter tanggal global**, **Rekap Shift & Selisih Kas** (+ catatan tutup shift) sudah tersedia di sub-tab Terminal POS, dan seluruh ekspor laporan (*Dashboard, Rekap Shift, Riwayat Transaksi, Komisi Kapster*) sudah menggunakan format **Excel (`.xlsx`)**; ekspor PDF belum ditambahkan. |
| `04` / `G-11` | **Kunci Layar PIN & Ganti Kasir Cepat** | Belum ada *PIN lock screen* untuk perpindahan kasir cepat tanpa login ulang email & password. |
| `04` / `G-08` | **Pengembalian Dana (*Refund*) Lintas Hari** | Baru tersedia **Void** dengan otorisasi PIN/OTP Owner; belum dipisahkan alur khusus *Refund* untuk transaksi hari sebelumnya. |

---

### 3. Sisa Tahap 3 — Pengembangan Lanjutan

| Referensi | Item | Keterangan |
| :--- | :--- | :--- |
| `04` / `G-05` | **Multi-Cabang (*Multi-Outlet*)** | Belum ada kolom `outlet_id` dan isolasi data/RLS per cabang. |
| `04` / `G-12` | **Analitik Jam Sibuk & Pelanggan Balik Lagi (*Retention*)** | Belum ada laporan grafik jam ramai dan metrik *repeat customer*. |
| `04` | **QRIS Dinamis Otomatis** | Pembayaran QRIS masih konfirmasi manual, belum terhubung ke payment gateway QRIS dinamis. |

---

### 4. Klaim di `README.md` Utama yang Sebelumnya Belum Berjalan *(Sudah Diperbaiki)*

Hasil verifikasi antara klaim di [README.md](../README.md) dengan kode sumber & database yang sempat ditemukan belum berjalan dan **kini sudah diperbaiki**:

| Klaim di `README.md` | Status Perbaikan |
| :--- | :--- |
| **Diskon Otomatis Tier Member** *(Silver, Gold 5%, Platinum 10%)* | **Sudah diperbaiki:** trigger `fn_recalculate_customer_loyalty()` kini otomatis menetapkan `customers.discount_id` (Gold 5% / Platinum 10%), `fetchCustomers()` memetakan `discount_id`, dan POS otomatis menerapkan potongan saat member terpilih. |
| **Progres Membership Otomatis** *(Silver → Gold → Platinum)* | **Sudah diperbaiki:** menggunakan aturan **OR barbershop** (Gold ≥ 5 kunjungan *atau* Rp 250.000; Platinum ≥ 15 kunjungan *atau* Rp 750.000), *Walk-in Customer/Guest* dikecualikan agar tidak naik tier, otomatis mundur jika transaksi di-void, dan `CustomerDBView` kini menampilkan *progress bar* menuju tier berikutnya. |
