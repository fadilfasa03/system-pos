# 5. Rangkuman Error, Bug & Kekurangan Utama (`system-pos` → POS Barbershop Tablet Android)

Dokumen ini merangkum seluruh **error/bug**, **celah keamanan**, dan **kekurangan utama** dari aplikasi `lan090/system-pos` (saat ini masih bertema *Fenina Salon & Reflexology*) jika ingin digunakan sebagai **POS Barbershop di tablet Android**.

Disusun berdasarkan hasil kajian 4 dokumen acuan sebelumnya dan verifikasi langsung pada kode sumber:
- `01-business-process-flow.md`
- `02-function-list.md`
- `03-gap-analysis.md`
- `04-recommendation-improvement.md`

---

## 1. Daftar Error, Bug & Celah Kritis

### A. Error Hitungan & Integritas Data
1. **Rumus total belanja di server salah:** Rumus otomatis di server menjumlahkan harga layanan **tanpa dikalikan jumlah (`quantity`)**. Jika pelanggan membeli lebih dari 1 item layanan yang sama dalam 1 baris, total hitungan di server berisiko meleset.
2. **Hitungan kas shift tidak akurat & inkonsisten antar layar:** Transaksi saat *checkout* tidak menyertakan nomor shift (`shift_id`), sehingga:
   - Tutup shift dari **Terminal POS** hanya menghitung **saldo awal** (penjualan tunai tidak ditambahkan).
   - Tutup shift dari **Dashboard Owner** menjumlahkan seluruh penjualan tunai online hari itu **tanpa filter per shift** (shift sebelumnya di hari yang sama ikut tercampur) serta mengabaikan transaksi tunai yang masih ada di antrean *offline*.
3. **Query ke tabel `discounts` yang sudah dihapus:** Tabel dan kolom diskon sudah di-drop pada migrasi database, tetapi `src/App.tsx` (`fetchDiscounts`) masih memanggil `.from('discounts')`. Dampaknya daftar diskon gagal dimuat/kosong dan berisiko error saat proses simpan transaksi.
4. **Potensi nota *Draft* menggantung di server:** Jika koneksi terputus di tengah proses *checkout* online (header transaksi sudah tersimpan di server, rincian layanan belum), sistem melemparnya ke antrean *offline* sehingga berisiko meninggalkan nota kosong (*Draft*) di server.
5. **Data karantina memblokir antrean lain:** Data *offline* yang gagal terkirim ≥ 5 kali atau ditolak server masuk ke **Karantina** dan ikut menahan data lain yang bergantung padanya (transaksi lanjutan atau tutup shift) hingga dibereskan manual.
6. **Jadwal bentrok saat *offline*:** Jika dua tablet menerima *booking* di jam dan pekerja yang sama saat *offline*, bentrok baru terdeteksi saat internet pulih dan salah satunya berisiko masuk karantina.

### B. Bug UI, Runtime & Kesiapan Lokal
7. **Pelanggaran React Rules of Hooks di Modal Struk:** Di `src/components/pos/ReceiptModal.tsx` (baris 52–55), `React.useState` dipanggil **setelah** `if (!isOpen) return null;`. Ini melanggar aturan Hooks React dan berisiko memicu *runtime crash* (*Rendered more hooks than during the previous render*) saat modal dibuka/ditutup.
8. **Tombol bayar rawan *double-checkout*:** Tombol *checkout* belum dikunci saat proses *loading*, sehingga ketukan ganda di tablet Android yang agak *lag* bisa memicu dua transaksi berbeda.
9. **Ketidaklengkapan fungsi keranjang & tamu:** Fitur bayar cepat tamu (`CHECKOUT_V2_ENABLED`) masih dinonaktifkan, daftar pilihan pelanggan sulit digulir jika datanya ratusan, dan di dalam keranjang tidak ada tombol `+` (hanya kurang/hapus).
10. **Pengaturan lokal belum terdokumentasi lengkap di `README.md`:** Selain `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (wajib format JWT 3-bagian, bukan `sb_publishable_...`), aplikasi juga mewajibkan `VITE_AUTH_SESSION_SECRET` di `.env.local` (dibaca di `src/hooks/useAuth.ts`) untuk enkripsi sesi login.

### C. Celah Keamanan & Hak Akses
11. **Batal nota (*Void*) bocor ke Kasir:** Aturan bisnis menyebutkan hanya Owner yang boleh membatalkan nota, tetapi tombol *Void* tetap tampil untuk Kasir di `ReceiptModal.tsx` dan aturan database masih membolehkan Kasir melakukan *void* sendiri tanpa PIN Owner (rawan *fraud*).
12. **1 akun login bersama untuk semua kasir:** Di belakang layar seluruh kasir masuk menggunakan 1 akun bersama (`cashier-terminal@fenina.com`), sehingga pelacakan operator di level database kurang akurat.
13. **Audit log belum *immutable*:** Catatan riwayat perubahan data (`audit_logs`) masih secara teknis bisa diubah atau dihapus oleh Owner, belum terkunci *append-only*.
14. **Ketidaksesuaian peran dengan `README.md`:** `README.md` mengklaim ada 3 peran aktif (*Owner*, *Kasir*, *Terapis*), padahal peran *Terapis* sudah dihapus dari database login dan hanya menyisakan kode lama di tampilan.

---

## 2. Daftar Kekurangan Utama (Salon → POS Barbershop Tablet Android)

### Prioritas Critical (Wajib untuk Operasional Inti / MVP)
| ID | Aspek | Kondisi Saat Ini | Kebutuhan Barbershop |
| :--- | :--- | :--- | :--- |
| **G-02** | **Antrean *Walk-in* & Status Kursi** | Hanya tersedia kalender *booking* berbasis jam. | Papan antrean datang langsung (*walk-in* 70–85% trafik), nomor urut, pilihan kapster/siapa saja yang kosong, status kursi (*Tersedia / Sedang Cukur / Istirahat*), dan tombol 1 ketuk ke kasir. |
| **G-03** | **Pilih Kapster & Komisi Otomatis** | Nama pekerja tidak tersimpan di item keranjang maupun transaksi. | Wajib bisa pilih kapster per item layanan, konfigurasi komisi (% atau nominal), dan rekap komisi siap bayar. |
| **G-06** | **Akurasi Total & Kas Shift** | Total tanpa `quantity`; `shift_id` tidak terkirim saat bayar. | Rumus `harga x quantity`, setiap nota terikat `shift_id`, serta perhitungan kas ekspektasi shift konsisten (online + offline dikurangi *void*). |
| **G-08** | **Riwayat Nota, Cetak Ulang & *Void* PIN** | Tombol *void* hanya muncul sesaat di modal struk terakhir, wajib online, tanpa riwayat transaksi. | Halaman **Riwayat Transaksi** (cari nota lama & cetak ulang), *void* wajib **PIN Owner**, serta pemisahan jelas antara *Void* (hari sama) dan *Refund* (lintas hari). |
| **G-09** | **Printer Thermal Bluetooth/USB & Struk WA** | Terkunci cetak 58mm lewat `window.print()` browser yang lambat di Android. | Cetak langsung ke printer thermal Bluetooth/USB (58mm & 80mm) tanpa dialog print browser + tombol **Kirim Nota WhatsApp**. |
| **G-11** | **Keamanan & Anti-Kecurangan** | 1 akun kasir bersama, *void* tanpa otorisasi Owner, *audit log* bisa diubah. | PIN cepat per kasir, *void*/hapus wajib PIN Owner, dan kunci `audit_logs` agar *append-only*. |

### Prioritas High (Kenyamanan Kasir, Pelanggan & Owner)
| ID | Aspek | Kondisi Saat Ini | Kebutuhan Barbershop |
| :--- | :--- | :--- | :--- |
| **G-01** | **Tema & Istilah Barbershop** | Masih *Fenina Salon & Reflexology*, warna pink, logo bunga, istilah *Terapis/Pasien/Treatment*. | Tema netral/maskulin khas barbershop, profil toko & nota bisa diatur sendiri, istilah *Kapster/Kursi/Pelanggan/Layanan*. |
| **G-04 & F-17** | **Produk Ritel, Stok, Tip & Edit Layanan** | Hanya jasa (*treatment*), belum ada stok barang, belum ada input tip, dan belum ada tombol **Edit layanan**. | Pisahkan jasa & produk fisik (pomade, tonik, minuman) dengan stok otomatis + peringatan stok menipis, catatan tip kapster terpisah dari omset, serta fitur Edit layanan. |
| **G-07** | **Pembayaran Fleksibel** | Hanya 1 metode bayar per nota, tabel diskon terhapus, belum ada *open bill*. | Dukungan *split payment* (misal Tunai + QRIS), diskon manual/voucher, dan tahan nota (*open bill*). |
| **G-10** | **Responsivitas Tablet Android** | Di posisi *portrait* (768–820px), sidebar kiri (260px) & keranjang kanan (380px) terbuka bersamaan; tombol bayar 40px. | Sidebar lipat/sembunyi di *portrait* dengan *sticky bar* bawah, tombol sentuh minimal **48px**, dan tombol nominal/uang pas langsung di panel bayar. |
| **G-12** | **Laporan Bisnis Owner** | Dashboard belum punya filter tanggal global, komisi, riwayat shift, kas keluar, jam sibuk, dan ekspor data. | Filter tanggal global, laporan komisi kapster, riwayat selisih shift, *petty cash* (kas keluar), analitik jam sibuk, dan ekspor CSV/Excel/PDF. |

### Prioritas Medium (Skalabilitas & Kerapian Kode)
| ID | Aspek | Kondisi Saat Ini | Kebutuhan Barbershop |
| :--- | :--- | :--- | :--- |
| **G-05** | **Kesiapan Multi-Cabang** | Skema database hanya mendukung 1 toko. | Siapkan penanda cabang (`outlet_id`) di struktur database untuk ekspansi masa depan. |
| **G-13** | **Over-Engineering & Kode Gemuk** | `src/App.tsx` terlalu besar (~1.893 baris); layar diagnostik/inspeksi antrean teknis muncul di menu Pengaturan kasir. | Pecah `App.tsx` menjadi modul lebih rapi, hapus menu inspeksi teknis dari layar kasir, dan sederhanakan status sinkronisasi (*Tersinkron / Menunggu / Gagal*). |

---

## 3. Rekomendasi Arah Pengembangan

Strategi yang direkomendasikan adalah **Modifikasi Terarah (*Selective Fork*)** — bukan membangun dari nol (hemat ± 3–4 minggu):
- **Pertahankan:** Stack React + Vite + Tailwind + Supabase, fondasi PWA, dan mekanisme login/antrean *offline*.
- **Tahap 1 (MVP Wajib):**
  1. Perbaikan bug kritis (rumus total `qty`, `shift_id` & kas shift, hapus/perbaiki query `discounts`, fix Rules of Hooks `ReceiptModal.tsx`, kunci tombol *checkout*).
  2. Rebranding tema, profil, dan istilah Barbershop.
  3. Pilih kapster per layanan + laporan komisi dasar.
  4. Papan antrean *walk-in* & status kursi.
  5. Riwayat transaksi hari ini + *void* wajib PIN Owner.
  6. Cetak struk Bluetooth (58mm/80mm) & kirim struk via WhatsApp.
  7. Tata letak ramah tablet Android (*landscape* & *portrait*, tombol min. 48px).
- **Tahap 2 (Pelengkap Penting):** Produk ritel & stok, tombol Edit layanan, *split payment* + diskon manual + *open bill*, tip kapster & *petty cash*, ekspor laporan CSV/Excel, kunci layar PIN/ganti kasir cepat, dan *refund* lintas hari.
- **Tahap 3 (Lanjutan):** Multi-cabang (*multi-outlet*), analitik jam sibuk & pelanggan balik lagi, serta QRIS dinamis otomatis.
