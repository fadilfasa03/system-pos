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
| `04` / `G-04`, `G-12` | **Catatan Tip Kapster & Kas Keluar (*Petty Cash*)** | Belum ada pencatatan uang tip kapster (terpisah dari omset) dan kas keluar operasional harian di shift. |
| `04` / `G-12` | **Rekap Shift Lama, Filter Tanggal Global Dashboard & Ekspor Excel/PDF** | Ekspor CSV sudah ada di *Komisi Kapster* & *Riwayat Transaksi*, tetapi Dashboard Owner belum punya 1 filter tanggal global, tabel riwayat tutup shift & selisih kas lama, serta ekspor Excel/PDF. |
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

### 4. Klaim di `README.md` Utama yang Belum Berjalan / Belum Sesuai

Hasil verifikasi langsung antara klaim di [README.md](../README.md) dengan kode sumber dan trigger database:

| Klaim di `README.md` | Kondisi Aktual di Kode & Database |
| :--- | :--- |
| **Diskon Otomatis Tier Member** *(Silver, Gold 5%, Platinum 10%)* | **Belum berjalan otomatis:** trigger `fn_recalculate_customer_loyalty()` tidak pernah mengisi `customers.discount_id` saat tier naik, dan `fetchCustomers()` di `src/App.tsx` tidak memetakan `discount_id` ke state `Customer`. Akibatnya `activeCustomer.discount_id` di POS selalu kosong sehingga diskon Gold 5% / Platinum 10% tidak pernah terpotong saat checkout. |
| **Progres Membership Otomatis** *(Silver → Gold → Platinum)* | **Belum lengkap & ambang belum sesuai barbershop:** `fetchCustomers()` tidak memetakan `total_omset` sehingga UI tidak menampilkan progres belanja pelanggan menuju tier berikutnya; ambang batas trigger DB masih memakai angka salon (`Gold` ≥ Rp 2 juta **dan** 10 kunjungan, `Platinum` ≥ Rp 5 juta **dan** 25 kunjungan — tidak realistis untuk tarif potong rambut); serta transaksi `Walk-in Customer/Guest` ikut masuk `customer_loyalty_ledger` sehingga tamu guest justru bisa naik tier. |
