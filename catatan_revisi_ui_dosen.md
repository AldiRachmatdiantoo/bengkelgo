# Catatan Revisi UI & Pengembangan (`v90s garage`)

**Tanggal:** 30 November 2026

---

## Ringkasan Revisi dari Dosen

1. **Perubahan nama platform:** dari `BengkelGo` menjadi **`v90s garage`**.
2. **Penyederhanaan halaman `/workshops` (Booking Servis / Cari Bengkel):** menghapus form filter bertumpuk & jadwal duplikat sehingga tampilan jauh lebih ringkas dan rata.
3. **Alur khusus `Servis motor` & `Servis mobil` dari Hero Beranda:**
   - Menekan **Servis motor** / **Servis mobil** langsung mengarah ke halaman khusus kendaraan pilihan (`/servis/motor` atau `/servis/mobil`) tanpa dialihkan ke halaman filter `/workshops` dan tanpa menampilkan opsi kendaraan lain.
   - Di dalam halaman khusus kendaraan tersedia 2 pilihan utama: **Booking** (datang ke bengkel) dan **Home service** (mekanik datang ke lokasi).

---

## Detail Perubahan per Bagian

### 1. Rebranding `BengkelGo` → `v90s garage`
Seluruh teks tampilan pengguna di frontend diperbarui menjadi **`v90s garage`**:
- `frontend/index.html`: `<title>v90s garage · Servis & Bantuan Darurat</title>`
- `frontend/src/components/layout/AppLayout.tsx`: komponen `Brand` (`v90s garage`), `aria-label`, loading label, footer copyright, dan tautan footer.
- `frontend/src/components/ui/screen.tsx`: header mobile pada `ScreenTopBar`.
- `frontend/src/components/layout/WelcomePrompts.tsx`: judul pemberitahuan cookie.
- `frontend/src/components/orders/OrderComponents.tsx`: `PRODID`, `UID`, `SUMMARY`, dan judul share pesanan kalender `.ics`.
- `frontend/src/hooks/useGeolocation.tsx`: judul modal izin lokasi & pesan in-app browser.
- `frontend/src/services/api/errorMessages.ts`: pesan `ACCOUNT_DISABLED` dan `ACCOUNT_DELETE_NOT_ALLOWED`.
- `frontend/src/pages/auth/AuthPages.tsx`: brand sidebar `AuthShell`, judul halaman masuk, dan pesan lupa password.
- `frontend/src/pages/public/HomePage.tsx`: section `Kenapa v90s garage`, `Cara pakai v90s garage`, dan `aria-label` statistik.
- `frontend/src/pages/public/PrivacyPage.tsx`: judul dan deskripsi Kebijakan Privasi.
- `frontend/src/pages/public/RouteErrorPage.tsx`: pesan pembaruan aplikasi.
- `frontend/src/pages/shared/AccountPage.tsx`: toast setelah hapus akun.
- `frontend/src/pages/admin/AdminPages.tsx`: nama file CSV dan judul laporan PDF.
- `frontend/e2e/geolocation.spec.ts`: penyesuaian teks assertion modal izin lokasi.

---

### 2. Penyederhanaan Halaman `/workshops` (Booking & Cari Bengkel)
- **`frontend/src/pages/public/WorkshopSearchPage.tsx`**
  - Menghapus tab bertumpuk (`Booking | Terdekat | Darurat`), bagian `Lokasi` terpisah, blok `Kendaraan` besar, serta blok `Jadwal servis` (kalender 7 hari, label bulan, *pasaran*, dan dropdown jam) yang sebelumnya duplikat dengan halaman detail bengkel. *(Parameter `?tab=sos` tetap dipertahankan untuk tautan langsung.)*
  - Menghapus tombol header `Khusus Motor` / `Khusus Mobil`, tombol filter `Semua`, dan deretan tombol sortir (`Rating tertinggi`, `Terdekat`, `Rekomendasi`).
  - Menyisakan **2 baris ringkas**:
    - Baris 1: Input `Cari nama bengkel…`, `PlaceSearch` (`Lokasi…`), dan tombol `GPS`.
    - Baris 2: Toggle pill `Motor` dan `Mobil` (klik kembali untuk menonaktifkan filter) + indikator radius aktif saat lokasi/GPS dipilih.
  - Urutan otomatis menggunakan `rating` saat lokasi belum dipilih dan `distance` saat lokasi/GPS aktif.
- **`frontend/src/components/map/PlaceSearch.tsx`**
  - Menyamakan tinggi kotak pencarian lokasi menjadi `h-12` dan sudut `rounded-md` agar sejajar rata dengan `Input` dan `Button` pada baris filter.

---

### 3. Halaman Khusus Motor & Mobil (`/servis/motor` & `/servis/mobil`)
- **`frontend/src/App.tsx`**
  - Menambahkan rute publik `/servis/motor` dan `/servis/mobil` yang merender `VehicleServicePage`.
- **`frontend/src/pages/public/HomePage.tsx`**
  - Tombol Hero **Servis motor** mengarah ke `/servis/motor` dan **Servis mobil** mengarah ke `/servis/mobil`.
- **`frontend/src/pages/public/VehicleServicePage.tsx`** *(file baru)*
  - Menampilkan halaman murni khusus kendaraan yang dipilih (**Servis Motor** atau **Servis Mobil**) tanpa tombol pindah atau penyebutan jenis kendaraan lain.
  - Menyediakan 2 mode di bawah judul:
    1. **Booking** *(Datang ke bengkel)*: input pencarian nama bengkel, tombol `Urutkan terdekat` (GPS), dan daftar bengkel khusus kendaraan tersebut. *(Saat GPS belum aktif memakai `sort: 'rating'`, saat GPS aktif memakai `sort: 'distance'` untuk menghindari error validasi backend `sort tidak valid`.)*
    2. **Home service** *(Mekanik ke lokasi)*: form 1 halaman untuk menentukan lokasi (GPS / cari alamat / peta + patokan rumah), memilih layanan/keluhan, data kendaraan (termasuk kendaraan tersimpan / plat nomor) & kontak tamu/WhatsApp, lalu memanggil `emergencyApi.request` dan langsung mengarahkan ke halaman pelacakan `/orders/:id`. *(Menggunakan alur penugasan mekanik ke lokasi pada endpoint `/emergency` yang sudah tersedia di backend.)*
- **`frontend/src/components/workshop/WorkshopComponents.tsx`**
  - Menambahkan komponen bersama `WorkshopResultsGrid` (grid kartu, skeleton, error, empty state, pagination).
  - Menambahkan prop `vehicle` pada `WorkshopCard` untuk meneruskan `?vehicle=MOTOR|MOBIL` ke halaman detail dan hanya menampilkan ikon kendaraan yang sedang difilter pada halaman khusus.
- **`frontend/src/pages/public/WorkshopDetailPage.tsx`**
  - Membaca query `?vehicle=MOTOR|MOBIL`: tombol kembali mengarah ke `/servis/motor` atau `/servis/mobil`, dan daftar layanan difilter sesuai kendaraan tersebut (dengan tombol `Lihat semua` jika bengkel melayani kedua jenis kendaraan).

---

### 4. Penyesuaian Dev Backend (Logging Email)
- **`backend/src/config/mailer.ts`**
  - Menambahkan `text: mail.text` pada `logger.info` saat `mailTransport === 'log'` agar isi email (termasuk kode OTP verifikasi 6 digit) bisa dibaca di log container Docker saat pengembangan lokal tanpa SMTP.
  - **Catatan Production:** Kembalikan baris ini atau konfigurasi `SMTP_*` / `GMAIL_*` sebelum rilis production agar OTP & link reset password tidak tercetak di log server. *(Perubahan ini baru akan aktif di container jika `docker compose up --build -d api` dijalankan.)*

---

## Catatan Status Git & Verifikasi

- **File lain di working tree:** `status_backlog_prd.md` memiliki 1 perubahan kecil sebelum sesi ini (`"Rekomendasi"` → `"asi"`), tidak disentuh pada revisi ini.
- **Verifikasi Frontend (setelah edit terakhir):**
  - `npm run build` (`tsc --noEmit && vite build`): **Lolos** (`built in 1.43s`)
  - `npm test -- --maxWorkers=1 --no-file-parallelism` (Vitest): **Lolos** (`10 test files, 44 tests passed`)
- **Belum dijalankan:** Test E2E Playwright (`npm run test:e2e`) dan update baseline visual (`e2e/visual.spec.ts`) serta `typecheck`/unit test backend (karena dijalankan via Docker).
