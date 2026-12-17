# Workflow Implementasi Per Modul — Redesign Landing Page RodaSiaga (Opsi B: Swiss Utility / Gojek-Style)

**Konsep Desain:** **Opsi B — Swiss Utility / Gojek-Style (Langsung Kerja)**  
**Palet Warna (Aturan 80 / 15 / 5):**
- **80% Hitam / Charcoal** (`bg-canvas`, `bg-card`, `bg-surface-low`)
- **15% Putih & Abu Bersih** (`text-ink`, `text-ink-2`, garis tipis `border-line`)
- **5% Hijau Aksen** (`bg-primary`, hanya untuk CTA utama, status aktif, & 1 blok kontras solid — **dilarang** mengulang pola judul "putih + hijau" di setiap section!)

**Aturan Anti-AI-Slop:**
- Tidak ada judul separuh putih–separuh hijau yang berulang di tiap section.
- Tidak ada floating mock card palsu di atas foto hero.
- Tidak ada deretan kotak simetris 50/50 yang monoton; gunakan ritme kontras (compact utility → grid produk nyata → strip bernomor → 1 blok hijau solid berteks hitam).
- Fokus pada **aksi langsung** (GPS-first, Booking, SOS, Katalog Spare Part).

**Target File Utama:** `frontend/src/pages/public/HomePage.tsx` (dan komponen pendukung bila perlu)  
**Aturan Sesi:** Kerjakan **1 modul = 1 sesi chat baru** agar konteks tetap bersih dan terfokus. Setelah setiap modul selesai dan lolos verifikasi, **centang checklist modul tersebut di file ini dan langsung berikan prompt siap-salin untuk modul berikutnya secara otomatis di akhir balasan**.

---

## Ringkasan 4 Modul

| Modul | Fokus | Estimasi Sesi |
| :--- | :--- | :--- |
| **Modul 1** | Hero Utility Compact (GPS-First + 3 Aksi Utama) & Strip Statistik Bersih | Sesi 1 |
| **Modul 2** | Showcase Bengkel Terdekat (GPS-Aware) & Katalog Spare Part Populer | Sesi 2 |
| **Modul 3** | Cara Kerja Ringkas (`01 / 02 / 03`), Banner SOS, & Blok Kontras Hijau Solid Mitra | Sesi 3 |
| **Modul 4** | Polish Ulasan & FAQ, Audit Anti-AI-Slop, Verifikasi Desktop & Mobile | Sesi 4 |

---

## Modul 1 — Hero Utility Compact (GPS-First + 3 Aksi Utama) & Strip Statistik

### Scope Pekerjaan
1. **Rombak Hero Section (`frontend/src/pages/public/HomePage.tsx`):**
   - Hapus hero 2 kolom lama + floating card `Contoh tiket booking` dan hapus highlight hijau pada separuh judul.
   - Ganti menjadi **Hero Compact Swiss Utility**:
     - Headline putih tegas 1 warna (mis. *"Servis kendaraan tanpa antre, bantuan darurat di jalan."*), subjudul singkat 1–2 baris.
     - **GPS-First Bar** di posisi utama (tombol **`Gunakan GPS Saya`** + input pencarian cepat bengkel/spare part). Gunakan `useGeolocation()` di `HomePage` agar posisi GPS yang diaktifkan user langsung bisa dipakai oleh section di bawahnya.
     - **3 Kartu Aksi Besar Langsung Kerja** sejajar (3 kolom di desktop, stack rapi di HP):
       1. **Booking Servis** (icon `calendar_month`, buka modal pilih Motor/Mobil atau langsung ke `/workshops?tab=booking`).
       2. **Bantuan Darurat (SOS)** (icon `e911_emergency`, aksen merah terkontrol, langsung ke `/emergency`).
       3. **Katalog Spare Part** (icon `inventory_2`, sekalian pasang di bengkel tanpa ongkir, ke `/katalog`).
2. **Rapikan `PlatformNumbers`:**
   - Tampilkan angka riil dari `statsApi.public()` dalam 1 strip horizontal bersih dengan garis tipis `border-y border-line`, tipografi `tabular-nums`, tanpa dekorasi berlebihan.
3. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Cek live di `http://localhost:5173/` (desktop `1280×800` & mobile `390×844`): pastikan hero langsung terlihat utuh *above the fold*, 3 kartu aksi jelas, dan modal Servis Motor/Mobil tetap berfungsi.

### Checklist Selesai Modul 1
- [x] Hero lama (floating card & judul separuh hijau) dihapus.
- [x] Hero compact dengan GPS-first bar & 3 kartu aksi utama (Booking, SOS, Katalog) terpasang rapi.
- [x] Strip statistik tampil bersih dan responsif.
- [x] Typecheck frontend & verifikasi visual browser lolos.

### Prompt untuk Mulai Sesi Modul 1
```text
Kita mulai Modul 1 dari workflow_landing_redesign.md (Hero Utility Compact GPS-First + 3 Aksi Utama & Strip Statistik).
Baca workflow_landing_redesign.md bagian Modul 1 dan frontend/src/pages/public/HomePage.tsx.
Rombak bagian Hero menjadi gaya Opsi B (Swiss Utility / Gojek-style): hapus floating card dan judul separuh hijau, pasang GPS-first bar + 3 kartu aksi utama (Booking Servis, Bantuan Darurat SOS, Katalog Spare Part), rapikan strip statistik, lalu verifikasi typecheck dan tampilan live di http://localhost:5173 (desktop & mobile).
Setelah selesai, centang checklist Modul 1 di workflow_landing_redesign.md dan langsung berikan prompt untuk Modul 2.
```

---

## Modul 2 — Showcase Bengkel Terdekat (GPS-Aware) & Katalog Spare Part Populer

### Scope Pekerjaan
1. **Upgrade Section Bengkel Terverifikasi (`HomePage.tsx`):**
   - Hubungkan dengan state `geo.position` dari Hero:
     - Jika GPS aktif: kirim `latitude`, `longitude`, `sort: 'distance'` ke `workshopApi.list(...)` sehingga judul otomatis berubah menjadi **"Bengkel terdekat dari posisi Anda"** dan kartu menampilkan jarak riil (`km`/`m`).
     - Jika GPS belum aktif: tampilkan 4 bengkel terverifikasi terbaik (1 baris 4 kolom di desktop, 2×2 di HP — lebih ringkas dari 8 kartu agar halaman tidak kepanjangan) + tombol `Lihat semua bengkel →`.
   - Judul section **putih bersih 1 warna** (tanpa span hijau).
2. **Tambah Section Baru: Katalog Spare Part Populer (`HomePage.tsx`):**
   - Ambil 4 item tersedia via `sparePartApi.list({ available_only: true, limit: 4, ...(geo.position ? { latitude, longitude, sort: 'distance' } : {}) })`.
   - Tampilkan grid 4 kartu (2×2 di HP) yang memakai **foto dummy studio** (`sparePartDummyPhoto(part.category)`), badge `● Tersedia`, nama barang, nama bengkel, harga (`rupiah`), dan klik langsung menuju `/workshops/:workshopId?part=:id`.
   - Sertakan tautan `Lihat semua katalog →` ke `/katalog`.
3. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Cek live di `http://localhost:5173/`: pastikan foto bengkel dan foto dummy spare part semua tampil normal (`HTTP 200`, nol gambar rusak) dan klik kartu mengarah ke halaman detail bengkel dengan `?part=` tercentang.

### Checklist Selesai Modul 2
- [x] Section Bengkel Terdekat terhubung dengan GPS Hero & ringkas (4 kartu desktop).
- [x] Section Katalog Spare Part Populer tampil dengan foto dummy studio & klik langsung ke detail bengkel.
- [x] Semua judul section bersih 1 warna (tanpa pola judul separuh hijau).
- [x] Typecheck frontend & verifikasi visual browser lolos.

### Prompt untuk Mulai Sesi Modul 2
```text
Modul 1 (Hero Utility Compact) sudah selesai. Sekarang kita lanjut Modul 2 dari workflow_landing_redesign.md (Showcase Bengkel Terdekat GPS-Aware & Katalog Spare Part Populer).
Baca workflow_landing_redesign.md bagian Modul 2, lalu hubungkan section bengkel di HomePage.tsx dengan GPS dari Hero (ringkas 4 kartu), tambahkan section baru Katalog Spare Part Populer memakai sparePartApi.list dan foto dummy studio sparePartDummyPhoto, pastikan judul bersih 1 warna, lalu verifikasi typecheck dan cek live di http://localhost:5173.
Setelah selesai, centang checklist Modul 2 di workflow_landing_redesign.md dan langsung berikan prompt untuk Modul 3.
```

---

## Modul 3 — Cara Kerja Ringkas (`01 / 02 / 03`), Banner SOS, & Blok Kontras Hijau Solid Mitra

### Scope Pekerjaan
1. **Ganti `GuidesStepper` menjadi Cara Kerja Ringkas 3 Langkah (`01 / 02 / 03`):**
   - Hapus scroll-jacking/stepper panjang agar pengguna tidak lelah menggulir.
   - Buat section **Cara Kerja** dengan 3 tab pill sederhana (`Booking Servis`, `Darurat SOS`, `Mitra Bengkel`) dan 3 kolom langkah bernomor besar tipis (`01`, `02`, `03`) yang dipisahkan garis halus `border-line`, dilengkapi 1 tombol CTA di kanan atas/bawah.
2. **Pecah Monoton Layout (Hapus Dua Kotak 50/50 Berurutan):**
   - **Banner Darurat SOS**: desain horizontal strip kontras gelap dengan aksen merah terkontrol (garis/ikon merah, bukan kotak foto raksasa), menampilkan 3 poin fakta inti (*Tanpa akun*, *Radius 5 km*, *Otomatis alihkan 2 menit*) + tombol tegas **`Kirim SOS Sekarang`**.
   - **Blok Kontras Hijau Solid untuk Mitra Bengkel** (teknik editorial ala Cash App / Robinhood):
     - Buat 1 section penuh berlatar **hijau solid (`bg-primary`)** dengan **teks hitam pekat (`text-on-primary` / `#06120B`)**, foto/visual bengkel rapi di sisi kanan, serta tombol hitam solid (`Daftarkan bengkel`) & tombol outline hitam (`Masuk portal mitra`).
     - Ini menjadi satu-satunya blok warna penuh di halaman untuk mematahkan kesan *dark mode AI template*.
3. **Sederhanakan Section Aturan Layanan (`ADVANTAGES`):**
   - Jadikan 4 kolom ringkas bergaris tipis (tipografi & angka tegas) atau gabungkan poin terpenting agar tidak mengulang informasi yang sudah ada di Cara Kerja.
4. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error.
   - Cek live di `http://localhost:5173/` (desktop & mobile): pastikan kontras teks hitam di atas blok hijau solid tajam dan mudah dibaca.

### Checklist Selesai Modul 3
- [x] Cara Kerja diganti menjadi 3 langkah bernomor (`01 / 02 / 03`) dengan tab ringkas.
- [x] Banner Darurat SOS tampil tegas & tidak lagi kotak 50/50 monoton.
- [x] Section Gabung Mitra menggunakan 1 blok kontras hijau solid berteks hitam pekat.
- [x] Typecheck frontend & verifikasi visual browser lolos.

### Prompt untuk Mulai Sesi Modul 3
```text
Modul 2 (Showcase Bengkel & Katalog Spare Part) sudah selesai. Sekarang kita lanjut Modul 3 dari workflow_landing_redesign.md (Cara Kerja 01/02/03, Banner SOS, & Blok Kontras Hijau Solid Mitra).
Baca workflow_landing_redesign.md bagian Modul 3, ganti GuidesStepper di HomePage.tsx menjadi 3 langkah bernomor (01/02/03) dengan tab ringkas, ubah section Darurat SOS menjadi banner horizontal yang tegas, dan ubah section Gabung Mitra menjadi 1 blok kontras hijau solid dengan teks hitam pekat. Verifikasi typecheck dan cek live di http://localhost:5173 (desktop & mobile).
Setelah selesai, centang checklist Modul 3 di workflow_landing_redesign.md dan langsung berikan prompt untuk Modul 4.
```

---

## Modul 4 — Polish Ulasan & FAQ, Audit Anti-AI-Slop, & Verifikasi Final

### Scope Pekerjaan
1. **Polish Section Ulasan & FAQ (`HomePage.tsx`):**
   - Pastikan **Ulasan Pelanggan** (data asli dari API) dan **FAQ** (`SplitAccordion`) mengikuti gaya garis tipis & jarak vertikal konsisten dengan section di atasnya.
   - Hapus import/kode yang tidak terpakai (mis. `GuidesStepper` jika sudah tidak dipakai di tempat lain — cek dulu sebelum menghapus).
2. **Audit Menyeluruh Anti-AI-Slop:**
   - Cek semua heading di `HomePage.tsx`: pastikan **nol** judul dengan pola "separuh putih, separuh hijau".
   - Cek rasio warna 80/15/5 (hijau hanya pada CTA utama, status aktif, dan 1 blok kontras Mitra).
   - Cek navigasi tautan `#cara-kerja` dari footer/header agar tetap scroll halus ke section Cara Kerja.
3. **Verifikasi Final End-to-End:**
   - `npm.cmd run typecheck --prefix frontend` & `npm.cmd run build --prefix frontend` lolos tanpa error.
   - `npm.cmd run test --prefix frontend` lolos semua test.
   - Uji live di browser pada desktop (`1280×800`) dan mobile (`390×844`): seluruh alur klik dari Hero (GPS, Servis Motor/Mobil modal, SOS, Katalog, Bengkel, Spare Part, Mitra) berfungsi tanpa console/network error.

### Checklist Selesai Modul 4
- [x] Ulasan & FAQ tampil serasi dengan gaya Swiss Utility.
- [x] Audit anti-AI-slop lulus (nol judul separuh hijau, ritme visual bervariasi, kontras tajam).
- [x] Typecheck, build, unit test frontend, dan verifikasi desktop & mobile lolos.

### Prompt untuk Mulai Sesi Modul 4
```text
Modul 3 (Cara Kerja, Banner SOS, & Blok Kontras Mitra) sudah selesai. Sekarang kita kerjakan Modul 4 terakhir dari workflow_landing_redesign.md (Polish Ulasan & FAQ, Audit Anti-AI-Slop, & Verifikasi Final).
Baca workflow_landing_redesign.md bagian Modul 4, rapikan section Ulasan & FAQ di HomePage.tsx, bersihkan kode tak terpakai, lakukan audit anti-AI-slop, lalu jalankan typecheck, build, unit test frontend, dan verifikasi live di http://localhost:5173 (desktop & mobile).
Setelah selesai, centang checklist Modul 4 di workflow_landing_redesign.md dan berikan ringkasan akhir seluruh modul.
```
