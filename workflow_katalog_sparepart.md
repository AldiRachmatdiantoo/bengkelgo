# Workflow Implementasi Per Modul — Katalog Spare Part RodaSiaga (Opsi 1)

**Acuan Desain:** `lofi_katalog_sparepart.html` (Opsi 1: Katalog *Sekalian Pasang di Bengkel*, status `Tersedia / Habis`, tanpa kurir/ongkir)  
**Target Branch:** `main`  
**Aturan Sesi:** Kerjakan **1 modul = 1 sesi chat baru** agar konteks tetap bersih dan terfokus. Setelah setiap modul selesai dan lolos verifikasi, **centang checklist modul tersebut di file ini dan langsung berikan prompt siap-salin untuk modul berikutnya secara otomatis di akhir balasan**.

---

## Ringkasan 4 Modul

| Modul | Fokus | Estimasi Sesi |
| :--- | :--- | :--- |
| **Modul 1** | Database Migration, Seed Demo & Backend API (Public, Owner, Booking Add-on) | Sesi 1 |
| **Modul 2** | Halaman Katalog Spare Part Publik (`/katalog`) + Navbar | Sesi 2 |
| **Modul 3** | Add-on Spare Part di Detail Booking (`/workshops/:id`) & Tampilan di Tiket Pesanan | Sesi 3 |
| **Modul 4** | Kelola Katalog Mitra Bengkel (`/owner/spareparts`, Anti-Gaptek) + Template Admin | Sesi 4 |

---

## Modul 1 — Database & Backend API Katalog Spare Part

### Scope Pekerjaan
1. **Migration (`backend/src/db/migrations/012_spare_parts.sql`):**
   - `spare_part_templates`: `id`, `name`, `category` (`OLI`, `AKI`, `BAN`, `REM`, `BUSI`, `FILTER`, `LAINNYA`), `vehicle_type` (`MOTOR`, `MOBIL`, `BOTH`), `suggested_price`, `description`, `created_at`.
   - `workshop_spare_parts`: `id`, `workshop_id`, `template_id` (nullable), `name`, `category`, `vehicle_type`, `price`, `is_available` (boolean, default `true`), `created_at`, `updated_at`.
   - `booking_spare_parts`: `id`, `order_id`, `workshop_spare_part_id` (nullable), `name`, `price` (snapshot agar riwayat pesanan tidak berubah jika harga diubah nanti).
2. **Seed Demo (`backend/src/db/demo.ts` / script seed):**
   - Isi 10–15 template barang umum populer (Oli MPX2, Yamalube, Shell Helix, Aki GS Astra, Ban IRC, Kampas Rem, Busi NGK, Filter Udara).
   - Isi 4–6 spare part awal untuk bengkel demo agar langsung ada data saat pengujian.
3. **Backend Feature (`backend/src/features/spare-part/`):**
   - **Public:**
     - `GET /api/v1/spare-parts` (query: `search`, `category`, `vehicle_type`, `workshop_id`, `available_only`, opsional `latitude`/`longitude` untuk jarak).
     - `GET /api/v1/workshops/:id` ikut mengembalikan array `spare_parts` yang `is_available = true`.
   - **Owner (Auth `WORKSHOP_OWNER`):**
     - `GET /api/v1/spare-parts/templates` (daftar template umum dari admin).
     - `GET /api/v1/workshops/me/spare-parts`
     - `POST /api/v1/workshops/me/spare-parts` (tambah manual atau dari `template_id`)
     - `PATCH /api/v1/workshops/me/spare-parts/:id` (ubah harga / nama / toggle `is_available`)
     - `DELETE /api/v1/workshops/me/spare-parts/:id`
   - **Booking Add-on (`backend/src/features/booking/`):**
     - `POST /api/v1/bookings` menerima opsional `spare_part_ids?: string[]`.
     - Validasi semua `spare_part_ids` milik `workshop_id` tersebut & `is_available = true`, simpan snapshot ke `booking_spare_parts`, dan tambahkan ke `total_amount` order.
     - `GET /api/v1/orders/:id` ikut mengembalikan `spare_parts` yang dipesan.
4. **Verifikasi:**
   - Jalankan `npm.cmd run migrate --prefix backend`, `npm.cmd run typecheck --prefix backend`, dan test unit/integrasi terkait.

### Checklist Selesai Modul 1
- [x] Migration `012_spare_parts.sql` sukses berjalan.
- [x] Data template & demo spare part terisi.
- [x] Endpoint public, owner, dan booking add-on berfungsi normal.
- [x] `npm.cmd run typecheck --prefix backend` lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 1
```text
Kita mulai Modul 1 dari workflow_katalog_sparepart.md (Database & Backend API Katalog Spare Part).
Baca workflow_katalog_sparepart.md bagian Modul 1, lalu cek struktur folder backend/src/db/migrations dan backend/src/features agar mengikuti pola kode yang sudah ada.
Buat migration 012_spare_parts.sql, seed template & data demo spare part, endpoint public/owner/booking add-on, lalu jalankan migrasi dan verifikasi typecheck & test backend.
```

---

## Modul 2 — Halaman Katalog Spare Part Publik (`/katalog`)

### Scope Pekerjaan
1. **API Client Frontend:**
   - Tambahkan tipe `SparePart`, `SparePartTemplate`, `SparePartCategory` di `frontend/src/services/api/types.ts`.
   - Tambahkan `sparePartApi` (`list`, `templates`, `mine`, `create`, `update`, `remove`) di `frontend/src/services/api/endpoints.ts`.
2. **Halaman Katalog Publik (`frontend/src/pages/public/SparePartsCatalogPage.tsx`):**
   - Route `/katalog` di `frontend/src/App.tsx`.
   - Search bar (`Cari oli, aki, ban, kampas rem…`), filter kendaraan (`Semua`, `Motor`, `Mobil`), filter kategori (`Oli`, `Aki`, `Ban`, `Kampas Rem`, `Busi`, `Filter`), dan tombol opsional `Urutkan terdekat` (GPS).
   - Grid kartu spare part bergaya dark-mode modern (konsisten dengan `WorkshopFeatureCard`):
     - Badge frosted `● Tersedia` / `○ Habis`, kategori + jenis kendaraan, nama barang, nama bengkel + jarak (jika GPS aktif), harga (`Rp…`).
     - Tombol **`Pasang di bengkel →`** mengarah ke `/workshops/:workshopId?part=:sparePartId`.
   - Skeleton loading & empty state yang rapi.
3. **Navigasi (`frontend/src/components/layout/AppLayout.tsx`):**
   - Tambahkan menu **Katalog** di navbar pelanggan (desktop & mobile).
4. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Cek live di `http://localhost:5173/katalog` (filter, pencarian, dan klik menuju halaman bengkel).

### Checklist Selesai Modul 2
- [x] Tipe & `sparePartApi` tersedia di frontend.
- [x] Halaman `/katalog` tampil rapi di desktop & mobile.
- [x] Filter kategori, kendaraan, dan pencarian bekerja.
- [x] `npm.cmd run typecheck --prefix frontend` lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 2
```text
Modul 1 (Backend Katalog Spare Part) sudah selesai. Sekarang kita lanjut Modul 2 dari workflow_katalog_sparepart.md (Halaman Katalog Spare Part Publik /katalog).
Baca workflow_katalog_sparepart.md bagian Modul 2, cek endpoint backend yang sudah dibuat di Modul 1, lalu tambahkan tipe & API client frontend, buat halaman /katalog dengan desain dark-mode konsisten dengan WorkshopFeatureCard, tambahkan menu Katalog di navbar, dan verifikasi dengan tsc --noEmit.
```

---

## Modul 3 — Add-on Spare Part di Detail Booking & Tiket Pesanan

### Scope Pekerjaan
1. **Update Detail Booking (`frontend/src/pages/public/WorkshopDetailPage.tsx`):**
   - Baca query param `?part=:sparePartId` agar jika pelanggan datang dari halaman `/katalog`, spare part tersebut otomatis tercentang.
   - Tambahkan seksi opsional **Tambah Spare Part Sekalian Pasang (Opsional)** di bawah *Step 1: Pilih kategori servis* (menampilkan spare part bengkel yang `is_available = true` dan cocok dengan jenis kendaraan layanan).
   - Update **Sticky Summary Card** (desktop) dan **BottomBar** (mobile):
     - Tampilkan daftar add-on spare part yang dicentang + harganya masing-masing.
     - **Total estimasi** otomatis menjumlahkan `harga servis + total add-on spare part`.
   - Kirim `spare_part_ids` saat memanggil `bookingApi.create(...)`, serta simpan di `sessionStorage` draft jika pelanggan diminta login dulu.
2. **Update Tampilan Detail Pesanan (`frontend/src/components/orders/OrderComponents.tsx`):**
   - Jika order memiliki `spare_parts`, tampilkan daftar spare part tambahan + rincian harganya di kartu rincian pesanan (terlihat baik oleh pelanggan maupun mitra bengkel).
3. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Uji alur lengkap: pilih barang di `/katalog` → klik `Pasang di bengkel` → centang add-on → cek total di Summary Card → konfirmasi booking → cek rincian di halaman order.

### Checklist Selesai Modul 3
- [x] Add-on spare part tampil & bisa dicentang di Detail Booking.
- [x] Query `?part=` otomatis mencentang barang terkait.
- [x] Sticky Summary Card & BottomBar menghitung total dengan benar.
- [x] Daftar spare part tampil di halaman detail pesanan.
- [x] `npm.cmd run typecheck --prefix frontend` lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 3
```text
Modul 2 (Halaman Katalog Publik) sudah selesai. Sekarang kita lanjut Modul 3 dari workflow_katalog_sparepart.md (Add-on Spare Part di Detail Booking & Tiket Pesanan).
Baca workflow_katalog_sparepart.md bagian Modul 3, lalu update WorkshopDetailPage.tsx untuk menambahkan pilihan add-on spare part (termasuk auto-select dari query ?part= dan kalkulasi live di Sticky Summary Card), kirim spare_part_ids saat submit booking, tampilkan rincian spare part di halaman detail order (OrderComponents.tsx), dan verifikasi dengan tsc --noEmit.
Setelah selesai, centang checklist Modul 3 di workflow_katalog_sparepart.md dan langsung berikan prompt untuk Modul 4.
```

---

## Modul 4 — Kelola Katalog Mitra Bengkel (Anti-Gaptek) & Template Admin

### Scope Pekerjaan
1. **Sidebar & Route Mitra (`AppLayout.tsx`, `App.tsx`):**
   - Tambahkan menu **Katalog Barang** di `OWNER_NAV` → route `/owner/spareparts`.
2. **Halaman Kelola Katalog Mitra (`frontend/src/pages/owner/OwnerPages.tsx` atau file baru `OwnerSparePartsPage.tsx`):**
   - Desain super sederhana & bahasa harian (anti-gaptek, tanpa angka stok):
     - Tombol utama **`+ Ambil dari Daftar Umum`** → membuka daftar template barang populer dari Admin, cukup 1 klik `+ Tambah` (bisa langsung sesuaikan harga).
     - Tombol **`+ Tulis Barang Sendiri`** → modal simpel (Nama barang, Kategori, Motor/Mobil, Harga) dengan validasi border merah saat submit.
     - Daftar barang milik bengkel: nama, kategori, harga (bisa ubah harga cepat), tombol hapus, dan **toggle besar `● Tersedia` / `○ Habis`** (1 klik langsung tersimpan dengan toast konfirmasi).
3. **Template Admin (Opsional Ringan di Portal Admin):**
   - Tambah panel/tab sederhana di Admin untuk menambah/menghapus **Master Template Spare Part** jika diperlukan.
4. **Verifikasi Akhir End-to-End:**
   - `npm.cmd run typecheck --prefix frontend` & `npm.cmd run typecheck --prefix backend` lolos tanpa error.
   - Uji skenario penuh: Mitra tambah barang dari template → toggle Habis/Tersedia → cek langsung berubah di `/katalog` dan Detail Booking.

### Checklist Selesai Modul 4
- [x] Menu **Katalog Barang** tampil di sidebar Mitra.
- [x] Mitra bisa tambah dari template Admin, tulis sendiri, ubah harga, dan toggle `Tersedia / Habis`.
- [x] Perubahan di Mitra langsung tercermin di halaman publik & Detail Booking.
- [x] Typecheck frontend & backend lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 4
```text
Modul 3 (Add-on di Detail Booking & Order) sudah selesai. Sekarang kita kerjakan Modul 4 terakhir dari workflow_katalog_sparepart.md (Kelola Katalog Mitra Bengkel Anti-Gaptek).
Baca workflow_katalog_sparepart.md bagian Modul 4, tambahkan menu "Katalog Barang" di sidebar Mitra (/owner/spareparts), buat tampilan kelola spare part yang super simpel (tombol "+ Ambil dari Daftar Umum", "+ Tulis Barang Sendiri", ubah harga cepat, dan toggle 1-klik Tersedia/Habis tanpa stok angka), lalu verifikasi typecheck dan alur end-to-end.
Setelah selesai, centang checklist Modul 4 di workflow_katalog_sparepart.md dan berikan ringkasan akhir seluruh modul.
```
