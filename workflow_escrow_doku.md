# Workflow Implementasi Per Modul — Escrow, Dompet Mitra & Persiapan DOKU

**Acuan Rencana:** `rencana_escrow_dompet_mitra.md`  
**Target Branch:** `main`  
**Prinsip Arsitektur:** Setup fondasi **Escrow + Dompet Mitra + Payment Provider Adapter (DOKU-Ready)** terlebih dahulu agar sistem langsung jalan dengan QRIS Manual, lalu tinggal aktifkan **DOKU** lewat `.env` begitu kredensial siap tanpa bongkar ulang kode.  
**Aturan Sesi:** Kerjakan **1 modul = 1 sesi chat baru** agar konteks tetap bersih. Setelah tiap modul selesai dan lolos verifikasi, salin prompt di akhir modul untuk lanjut ke sesi berikutnya.

---

## Ringkasan 4 Modul

| Modul | Fokus | Status DOKU |
| :--- | :--- | :--- |
| **Modul 1** | Migration DB (`013_escrow_and_gateway.sql`), Env Config & Payment Provider Adapter (`ManualQris` + kerangka `DokuProvider` + Webhook) | Persiapan (belum butuh akun DOKU) |
| **Modul 2** | Logika Escrow Hold/Release, Konfirmasi Selesai + Auto-Complete 24 Jam, API Dompet Mitra & Payout Admin | Jalan dengan `PAYMENT_PROVIDER=manual` |
| **Modul 3** | UI Dompet & Tarik Saldo Mitra (Duit-First, Flat, Minim Ikon), Rekening Bank di Pengaturan Bengkel & Menu Payout Admin | Jalan dengan `PAYMENT_PROVIDER=manual` |
| **Modul 4** | Aktivasi DOKU Checkout (Sandbox → Production), Tombol Bayar DOKU di Frontend & Uji Webhook End-to-End | Butuh `DOKU_CLIENT_ID` & `DOKU_SECRET_KEY` |

---

## Modul 1 — Database, Config & Payment Provider Adapter (DOKU-Ready)

### Scope Pekerjaan
1. **Migration (`backend/src/db/migrations/013_escrow_and_gateway.sql`):**
   - Tambah kolom gateway di `transactions`: `provider` (`VARCHAR(20)` default `'MANUAL_QRIS'`), `provider_ref` (`VARCHAR(100)`), `payment_url` (`TEXT`), `payment_channel` (`VARCHAR(40)`), `expired_at` (`TIMESTAMPTZ`), `webhook_payload` (`JSONB`).
   - Tambah kolom rekening pencairan di `workshops`: `bank_name` (`VARCHAR(60)`), `bank_account_number` (`VARCHAR(40)`), `bank_account_holder` (`VARCHAR(100)`).
   - Buat tabel `workshop_wallet_transactions`: `id`, `workshop_id`, `order_id` (nullable), `payout_id` (nullable), `type` (`ESCROW_HOLD`, `ESCROW_RELEASE`, `PLATFORM_FEE`, `PAYOUT_REQUEST`, `PAYOUT_PAID`, `PAYOUT_REFUND`, `ORDER_REFUND`), `amount` (`NUMERIC(12,2)`), `note`, `created_at`.
   - Buat tabel `workshop_payouts`: `id`, `workshop_id`, `amount`, `bank_name`, `bank_account_number`, `bank_account_holder`, `status` (`PENDING`, `PAID`, `REJECTED`), `proof_path`, `note`, `processed_by`, `processed_at`, `created_at`.
2. **Environment Config (`backend/src/config/env.ts` & `backend/.env.example`):**
   - Tambah variabel: `PAYMENT_PROVIDER` (`'manual' | 'doku'`, default `'manual'`), `DOKU_ENV` (`'sandbox' | 'production'`), `DOKU_CLIENT_ID`, `DOKU_SECRET_KEY`, `PLATFORM_FEE_PERCENT` (default `0`).
3. **Payment Provider Adapter (`backend/src/features/payment/providers/`):**
   - `types.ts`: interface `PaymentProvider` (`createInvoice`, `verifyWebhookSignature`, `parseWebhook`).
   - `manual.provider.ts`: driver default (QRIS manual, menjaga seluruh alur eksisting tetap berjalan normal).
   - `doku.provider.ts`: kerangka standar **DOKU Jokul / Checkout** lengkap dengan fungsi verifikasi signature **HMAC-SHA256** (`Client-Id`, `Request-Id`, `Request-Timestamp`, `Digest`, `Signature`).
   - `index.ts`: factory memilih provider berdasarkan `env.PAYMENT_PROVIDER`.
4. **Webhook Endpoint (`backend/src/features/payment/payment.routes.ts`):**
   - Tambah route `POST /api/v1/payments/webhooks/doku` (verifikasi signature → log payload → idempotent update status transaksi).
5. **Verifikasi:**
   - Jalankan `npm.cmd run migrate --prefix backend`, `npm.cmd run typecheck --prefix backend`, dan unit test signature HMAC-SHA256 DOKU.

### Checklist Selesai Modul 1
- [x] Migration `013_escrow_and_gateway.sql` sukses berjalan.
- [x] Variabel env DOKU-ready tercatat di `env.ts` & `.env.example`.
- [x] `PaymentProvider` adapter (`manual` + `doku`) dan route webhook terpasang.
- [x] Unit test signature DOKU & `tsc --noEmit` backend lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 1
```text
Kita mulai Modul 1 dari workflow_escrow_doku.md (Database, Config & Payment Provider Adapter DOKU-Ready).
Baca workflow_escrow_doku.md bagian Modul 1, lalu cek backend/src/features/payment dan backend/src/config/env.ts agar mengikuti pola kode yang ada.
Buat migration 013_escrow_and_gateway.sql, update env.ts & .env.example, buat PaymentProvider adapter (manual.provider.ts + doku.provider.ts dengan verifikasi signature HMAC-SHA256) serta endpoint POST /api/v1/payments/webhooks/doku, lalu jalankan migrasi, unit test signature, dan typecheck backend.
```

---

## Modul 2 — Logika Escrow, Auto-Complete 24 Jam & API Dompet/Payout

### Scope Pekerjaan
1. **Escrow Hold & Release (`backend/src/features/wallet/` & hook di `payment`/`order`):**
   - Saat pembayaran berubah ke `VERIFIED` (baik lewat verifikasi manual maupun webhook DOKU) → otomatis catat `ESCROW_HOLD` ke `workshop_wallet_transactions` (idempotent per `order_id`).
   - Tambah endpoint pelanggan `POST /api/v1/orders/:id/confirm-complete` untuk mengonfirmasi servis sudah selesai dengan baik → langsung memicu `ESCROW_RELEASE` (dan `PLATFORM_FEE` bila `PLATFORM_FEE_PERCENT > 0`).
   - Tambah job cron di `backend/src/jobs/` untuk auto-release escrow bagi order `COMPLETED` yang sudah lewat 24 jam tanpa komplain.
2. **API Dompet & Tarik Saldo Mitra (`WORKSHOP_OWNER`):**
   - `GET /api/v1/workshops/me/wallet`: mengembalikan `escrow_balance` (uang tertahan), `available_balance` (saldo siap tarik), `pending_payout_balance`, `total_withdrawn`, dan riwayat `transactions`.
   - `PUT /api/v1/workshops/me/bank-account`: simpan/ubah rekening bank pencairan bengkel.
   - `GET /api/v1/workshops/me/payouts` & `POST /api/v1/workshops/me/payouts`: ajukan tarik saldo (validasi saldo mencukupi + rekening sudah diisi, catat `PAYOUT_REQUEST`).
3. **API Pencairan Admin (`ADMIN`):**
   - `GET /api/v1/admin/payouts`: daftar pengajuan tarik saldo semua mitra + rekap total dana escrow vs siap cair.
   - `POST /api/v1/admin/payouts/:id/approve` (opsional unggah bukti transfer) → ubah status `PAID`, catat `PAYOUT_PAID`, kirim notifikasi ke mitra.
   - `POST /api/v1/admin/payouts/:id/reject` (dengan alasan) → ubah status `REJECTED`, kembalikan saldo via `PAYOUT_REFUND`, kirim notifikasi ke mitra.
4. **Verifikasi:**
   - `npm.cmd run typecheck --prefix backend` + integration test alur penuh (`ESCROW_HOLD` → `ESCROW_RELEASE` → `PAYOUT_REQUEST` → `PAYOUT_PAID`).

### Checklist Selesai Modul 2
- [x] Pembayaran lunas otomatis tercatat sebagai `ESCROW_HOLD`.
- [x] Konfirmasi selesai & cron 24 jam otomatis melepaskan dana ke saldo siap tarik.
- [x] Endpoint dompet mitra, rekening bank, dan payout admin bekerja penuh.
- [x] Typecheck & integration test backend lolos.

### Prompt untuk Mulai Sesi Modul 2
```text
Modul 1 (Database & Payment Provider Adapter) sudah selesai. Sekarang kita lanjut Modul 2 dari workflow_escrow_doku.md (Logika Escrow, Auto-Complete 24 Jam & API Dompet/Payout).
Baca workflow_escrow_doku.md bagian Modul 2, implementasikan fitur wallet/escrow (hold saat bayar lunas, release saat pelanggan konfirmasi selesai atau auto-complete 24 jam via cron), endpoint dompet & tarik saldo mitra, serta endpoint approval payout admin, lalu verifikasi dengan typecheck dan integration test backend.
```

---

## Modul 3 — UI Dompet Mitra (Duit-First), Rekening Bank & Menu Payout Admin

### Scope Pekerjaan
1. **API Client Frontend (`frontend/src/services/api/types.ts` & `endpoints.ts`):**
   - Tambah tipe `WorkshopWallet`, `WalletTransaction`, `WorkshopPayout` dan `walletApi` / `adminApi.payouts`.
2. **Portal Mitra (Gaya Flat, Bersih, Minim Ikon):**
   - **Dashboard Mitra (`OwnerPages.tsx`):** Tampilkan **Saldo Siap Tarik** (dengan tombol langsung **Tarik Saldo**), **Uang Aman / Escrow** (menunggu servis selesai), dan riwayat mutasi uang.
   - **Pengaturan Bengkel (`/owner/profile`):** Tambah seksi **Rekening Pencairan** (Nama bank / e-wallet, Nomor rekening, Nama pemilik rekening) dengan validasi border merah saat submit.
   - **Modal/Halaman Tarik Saldo:** Form simpel nominal + tujuan rekening tersimpan + riwayat pengajuan pencairan.
3. **Portal Admin (Gaya Flat, Minim Ikon, Zoomed-Out):**
   - Tambah menu **Pencairan Mitra** (`/admin/payouts`) di sidebar Admin (`ADMIN_NAV` di `AppLayout.tsx`).
   - Tampilkan rekap dana platform (Total Escrow Tertahan, Menunggu Dicairkan, Sudah Dicairkan) + tabel pengajuan pencairan dengan aksi **Tandai Ditransfer** (bisa unggah bukti transfer) atau **Tolak**.
4. **Halaman Detail Pesanan Pelanggan (`OrderComponents.tsx`):**
   - Tampilkan tombol **Konfirmasi Servis Selesai** saat status `COMPLETED` (dan belum dikonfirmasi) agar dana escrow bisa langsung cair ke bengkel lebih cepat.
5. **Verifikasi:**
   - `npm.cmd run typecheck --prefix frontend` lolos tanpa error, cek live di browser (Mitra, Admin, dan Pelanggan).

### Checklist Selesai Modul 3
- [x] Mitra bisa melihat Saldo Siap Tarik, Saldo Escrow, isi rekening bank, dan ajukan Tarik Saldo.
- [x] Admin bisa melihat dan memproses pencairan di `/admin/payouts`.
- [x] Pelanggan bisa klik Konfirmasi Servis Selesai di halaman detail pesanan.
- [x] Tampilan konsisten flat & minim ikon, `tsc --noEmit` lolos.

### Prompt untuk Mulai Sesi Modul 3
```text
Modul 2 (Backend Escrow & Payout API) sudah selesai. Sekarang kita lanjut Modul 3 dari workflow_escrow_doku.md (UI Dompet Mitra, Rekening Bank & Menu Payout Admin).
Baca workflow_escrow_doku.md bagian Modul 3. Tambahkan tipe & API client frontend, tampilkan Saldo Siap Tarik + Escrow + tombol Tarik Saldo di Portal Mitra, tambahkan form Rekening Pencairan di Pengaturan Bengkel, buat halaman Pencairan Mitra (/admin/payouts) di Portal Admin, serta tombol Konfirmasi Selesai di halaman order pelanggan. Jaga gaya visual flat, bersih, minim ikon, dan validasi border merah saat submit. Verifikasi dengan tsc --noEmit.
```

---

## Modul 4 — Aktivasi DOKU Checkout (Sandbox → Production)

### Scope Pekerjaan
1. **Konfigurasi Kredensial DOKU:**
   - Masukkan `DOKU_CLIENT_ID`, `DOKU_SECRET_KEY`, `DOKU_ENV=sandbox`, dan `PAYMENT_PROVIDER=doku` di `backend/.env`.
2. **Lengkapi `DokuProvider.createInvoice()` (`backend/src/features/payment/providers/doku.provider.ts`):**
   - Kirim request `POST /checkout/v1/payment` ke DOKU Sandbox/Production dengan header `Client-Id`, `Request-Id`, `Request-Timestamp`, dan `Signature`.
   - Simpan `payment_url`, `provider_ref`, dan `expired_at` ke tabel `transactions`.
3. **Halaman Pembayaran Pelanggan (`OrderComponents.tsx` / `OrderPages.tsx`):**
   - Jika `payment.provider === 'DOKU'` dan `payment.payment_url` tersedia, tampilkan tombol utama **Bayar Sekarang (QRIS / VA / E-Wallet)** menuju DOKU Checkout (tetap menjaga fallback manual bila `PAYMENT_PROVIDER=manual`).
4. **Uji End-to-End Sandbox:**
   - Simulasikan pembayaran sukses di DOKU Sandbox → webhook `POST /api/v1/payments/webhooks/doku` diterima & diverifikasi signature-nya → status order otomatis **Lunas** → dana masuk `ESCROW_HOLD` → konfirmasi selesai → dana masuk **Saldo Siap Tarik** mitra.

### Checklist Selesai Modul 4
- [x] Checkout DOKU Sandbox menghasilkan `payment_url` valid.
- [x] Webhook DOKU terverifikasi signature-nya dan otomatis menandai pembayaran Lunas + `ESCROW_HOLD`.
- [x] Alur end-to-end hingga Saldo Siap Tarik mitra berjalan mulus.
- [x] Typecheck backend & frontend lolos tanpa error.

### Prompt untuk Mulai Sesi Modul 4
```text
Modul 3 (UI Dompet Mitra & Payout Admin) sudah selesai dan kredensial DOKU Sandbox sudah siap. Sekarang kita kerjakan Modul 4 terakhir dari workflow_escrow_doku.md (Aktivasi DOKU Checkout).
Baca workflow_escrow_doku.md bagian Modul 4, lengkapi DokuProvider.createInvoice() untuk DOKU Checkout API, tambahkan tombol Bayar Sekarang di halaman pembayaran pelanggan saat mode DOKU aktif, dan uji alur webhook hingga saldo masuk ke Escrow dan Dompet Mitra.
```
