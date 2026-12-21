# Workflow Implementasi Per Modul — Revisi Alur SOS (Pilih Kendaraan di Awal, Tanpa Tanya Ulang)

**Tujuan:** Menyamakan pengalaman alur **SOS (Bantuan Darurat)** dengan alur **Booking Servis** yang sudah direvisi:
1. Saat user menekan tombol SOS di mana saja, muncul **pop-up pilih kendaraan dulu** (**SOS Motor** atau **SOS Mobil**).
2. Setelah memilih (mis. **SOS Mobil**), seluruh alur SOS terkunci ke **Mobil**—**tidak akan ditanya lagi** *"Jenis kendaraan: Motor / Mobil"* di tengah jalan, bahkan saat halaman di-refresh.

**Target Branch:** `main`  
**Aturan Sesi:** Kerjakan **1 modul = 1 sesi chat baru** agar konteks tetap bersih dan terfokus. Setelah setiap modul selesai dan lolos verifikasi, salin prompt di akhir modul untuk memulai sesi berikutnya.

---

## Ringkasan 3 Modul

| Modul | Fokus | Estimasi Sesi |
| :--- | :--- | :--- |
| **Modul 1** | Pop-up Pilih Kendaraan SOS (`Motor` / `Mobil`) di Semua Titik Masuk + URL Query `?vehicle=` | Sesi 1 |
| **Modul 2** | Kunci Kendaraan di `EmergencyPage.tsx` (Hapus Tanya Ulang), Judul Spesifik & Animasi Scan Bengkel Siaga | Sesi 2 |
| **Modul 3** | Poles Layout Desktop `EmergencyPage.tsx` (Konsisten dengan Home Service), Validasi & Verifikasi E2E | Sesi 3 |

---

## Modul 1 — Pop-up Pilih Kendaraan SOS di Semua Titik Masuk

### Scope Pekerjaan
1. **Komponen Modal Reusable (`frontend/src/components/layout/SosVehicleModal.tsx` atau di `WelcomePrompts.tsx`):**
   - Modal bersih (menggunakan `Modal` dari `@/components/ui` dengan aksen warna SOS emas/amber `--color-emergency`):
     - Judul: *"Kendaraan apa yang sedang mogok?"* / *"Pilih layanan Bantuan Darurat (SOS)"*
     - 2 kartu pilihan besar:
       - **SOS Motor** → navigasi ke `/emergency?vehicle=MOTOR` (dengan `state: { fromChoice: true }`)
       - **SOS Mobil** → navigasi ke `/emergency?vehicle=MOBIL` (dengan `state: { fromChoice: true }`)
2. **Sambungkan ke Semua Titik Masuk SOS:**
   - **Tombol bulat mengambang SOS** di kanan bawah (`frontend/src/components/layout/AppLayout.tsx`) → buka `SosVehicleModal` (bukan langsung link `/emergency`).
   - **Navbar / Footer / Drawer SOS** di `AppLayout.tsx` → buka `SosVehicleModal`.
   - **Beranda (`frontend/src/pages/public/HomePage.tsx`):** link *"Mogok? Kirim SOS"* di hero, tombol *"Minta bantuan darurat"*, dan CTA panduan SOS → buka `SosVehicleModal`.
   - **Welcome Prompt SOS (`frontend/src/components/layout/WelcomePrompts.tsx`):** saat user memilih *Motor* atau *Mobil* di prompt sambutan, arahkan ke `/emergency?vehicle=MOTOR` atau `/emergency?vehicle=MOBIL` (pakai query param, bukan hanya `location.state`, agar tahan refresh).
   - **Halaman Cari Bengkel (`frontend/src/pages/public/WorkshopSearchPage.tsx`):** tombol SOS ikut membuka pop-up atau meneruskan jenis kendaraan jika filter kendaraan sudah dipilih.
3. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Uji klik tombol bulat SOS & tombol SOS di beranda → muncul pop-up Motor/Mobil → klik Mobil langsung menuju `/emergency?vehicle=MOBIL`.

### Checklist Selesai Modul 1
- [ ] Komponen pop-up pilih kendaraan SOS (`Motor` / `Mobil`) tersedia.
- [ ] Semua tombol SOS utama (floating button, HomePage, WelcomePrompts, SearchPage) membuka pop-up atau meneruskan `?vehicle=`.
- [ ] `npm.cmd run typecheck --prefix frontend` lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 1
```text
Kita mulai Modul 1 dari workflow_revisi_sos.md (Pop-up Pilih Kendaraan SOS di Semua Titik Masuk).
Baca workflow_revisi_sos.md bagian Modul 1, lalu cek semua titik masuk /emergency di AppLayout.tsx, HomePage.tsx, WelcomePrompts.tsx, dan WorkshopSearchPage.tsx.
Buat modal pilih kendaraan SOS (Motor / Mobil) yang konsisten dengan pop-up Servis Mobil/Motor di HomePage, sambungkan ke tombol bulat SOS dan tombol SOS utama agar mengarah ke /emergency?vehicle=MOTOR atau /emergency?vehicle=MOBIL, lalu verifikasi dengan tsc --noEmit.
```

---

## Modul 2 — Kunci Jenis Kendaraan di `EmergencyPage.tsx` (Tanpa Tanya Ulang) & Animasi Scan

### Scope Pekerjaan
1. **Baca & Kunci `?vehicle=MOTOR|MOBIL` di `frontend/src/pages/customer/EmergencyPage.tsx`:**
   - Gunakan `useSearchParams()` untuk membaca `vehicle` (`MOTOR` | `MOBIL`) sebagai sumber utama (fallback dari `location.state.vehicle` bila ada, lalu sinkronkan ke URL).
   - Jika user membuka `/emergency` langsung tanpa `?vehicle=`, tampilkan pop-up/layar pilih **SOS Motor** vs **SOS Mobil** dulu sebelum menampilkan langkah 1 (lalu set `?vehicle=...` di URL).
   - **Hapus switcher `Jenis kendaraan [Motor | Mobil]`** di step `bengkel` saat kendaraan sudah dipilih! Tidak ada lagi pertanyaan ulang Motor vs Mobil di tengah alur.
   - Pastikan `useEffect` draft tidak menimpa jenis kendaraan yang sudah dikunci dari URL dengan kendaraan tersimpan tipe lain.
2. **Judul & Copywriting Spesifik Jenis Kendaraan:**
   - Header halaman langsung jelas: **`Bantuan Darurat (SOS) Mobil`** atau **`Bantuan Darurat (SOS) Motor`**.
   - Pesan scan & empty state spesifik: *"Mencarikan bengkel mobil siaga dalam radius 5 km…"* / *"Belum ada bengkel mobil siaga dalam radius 5 km dari titik ini."*
   - Filter kendaraan tersimpan (`matching`) dan preset keluhan tetap selaras dengan jenis kendaraan yang dikunci.
3. **Animasi Scanning Bengkel Siaga:**
   - Saat berpindah ke step `bengkel` (scan radius 5 km), tampilkan animasi radar/pulse emas (`--color-emergency`) yang rapi (*"Mencarikan bengkel mobil/motor siaga terdekat…"*) selaras dengan animasi pencarian di `VehicleServicePage.tsx`.
4. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Uji alur `/emergency?vehicle=MOBIL` → refresh halaman tetap terkunci Mobil → masuk step `bengkel` tidak ada lagi pilihan Motor/Mobil.

### Checklist Selesai Modul 2
- [ ] `/emergency?vehicle=MOBIL` dan `/emergency?vehicle=MOTOR` mengunci jenis kendaraan sepanjang alur (termasuk saat refresh).
- [ ] Switcher `Jenis kendaraan [Motor | Mobil]` di step `bengkel` sudah dihilangkan.
- [ ] Akses langsung `/emergency` tanpa param menampilkan pilihan Motor/Mobil di awal.
- [ ] Judul, pesan error, dan animasi scan bengkel siaga sudah spesifik Motor/Mobil.
- [ ] `npm.cmd run typecheck --prefix frontend` lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 2
```text
Modul 1 (Pop-up Pilih Kendaraan SOS) sudah selesai. Sekarang kita lanjut Modul 2 dari workflow_revisi_sos.md (Kunci Jenis Kendaraan di EmergencyPage & Animasi Scan Bengkel Siaga).
Baca workflow_revisi_sos.md bagian Modul 2, lalu update frontend/src/pages/customer/EmergencyPage.tsx agar membaca dan mengunci ?vehicle=MOTOR|MOBIL dari URL, menghapus pilihan ulang Motor/Mobil di step bengkel, menampilkan pilihan awal jika URL dibuka tanpa ?vehicle=, menyesuaikan judul & teks per jenis kendaraan, serta menambahkan animasi scan bengkel siaga. Verifikasi dengan tsc --noEmit.
```

---

## Modul 3 — Poles Layout Desktop SOS, Validasi & Verifikasi E2E

### Scope Pekerjaan
1. **Perbaikan Layout Desktop `EmergencyPage.tsx`:**
   - Rapikan proporsi tampilan desktop agar konsisten dengan halaman *Home Service* & *Detail Booking* (tidak terasa terlalu sempit di layar lebar, tetap ergonomis di mobile, dan minim ikon dekoratif).
   - Pastikan langkah `Periksa & kirim` (`kirim`) menampilkan jenis kendaraan secara jelas tanpa membingungkan.
2. **Validasi Submit-First (Border Merah):**
   - Pastikan setiap langkah SOS tidak memunculkan kotak *"Lengkapi dulu"* sebelum user klik **Lanjut / Kirim SOS**, dan field yang kurang langsung ditandai border merah + peringatan inline.
3. **Update & Verifikasi Test:**
   - Cek test di `frontend/e2e/` (`welcome-prompts.spec.ts`, `journeys.spec.ts`, `geolocation.spec.ts`, dll.) dan `frontend/src/pages/customer/priceRangeField.test.tsx` agar selaras dengan alur pop-up SOS + `?vehicle=`.
   - Jalankan `npm.cmd run typecheck --prefix frontend` dan `npm.cmd test --prefix frontend`.

### Checklist Selesai Modul 3
- [ ] Layout desktop & mobile `EmergencyPage.tsx` rapi dan minim ikon berlebih.
- [ ] Validasi tiap langkah menggunakan pola submit-first + border merah.
- [ ] Unit test (`vitest`) & `tsc --noEmit` frontend lolos tanpa error.
- [ ] Alur penuh SOS Motor & SOS Mobil diverifikasi dari awal sampai halaman tracking pesanan.

### Prompt untuk Mulai Sesi Modul 3
```text
Modul 2 (Kunci Jenis Kendaraan di EmergencyPage) sudah selesai. Sekarang kita kerjakan Modul 3 terakhir dari workflow_revisi_sos.md (Poles Layout Desktop SOS, Validasi & Verifikasi Test).
Baca workflow_revisi_sos.md bagian Modul 3, rapikan layout desktop EmergencyPage.tsx agar proporsional dan minim ikon berlebih, pastikan validasi menggunakan border merah saat submit, sesuaikan test yang terdampak (vitest/e2e), lalu verifikasi dengan tsc --noEmit dan npm test di frontend.
```
