# Rencana Alur Escrow & Dompet Mitra (Uang Terpusat di Admin)

**Status:** Catatan Brainstorm (Menunggu keputusan final client; integrasi Payment Gateway menyusul belakangan)  
**Tanggal:** 14 Desember 2026

---

## 1. Latar Belakang & Permintaan Client
- Dana pembayaran dari pelanggan (Booking servis, Home Service, maupun SOS) **dikumpulkan ke Admin/Platform terlebih dahulu** (sistem *Escrow / Rekening Bersama*).
- Setelah layanan benar-benar selesai dilakukan, dana **secara otomatis dialokasikan ke mitra bengkel**.
- **Payment Gateway** (Midtrans / Xendit / dll.) **dikerjakan belakangan** setelah alur inti & kebutuhan operasional disepakati.

---

## 2. Alur Tahap 1 (Tanpa Payment Gateway — QRIS Terpusat Admin)

```
Pelanggan bayar ke QRIS Admin
        │
        ▼
Admin verifikasi bukti bayar ──► Dana masuk "Saldo Tertahan (Escrow)"
                                 (terlihat di Dashboard Mitra agar pemilik bengkel tenang)
        │
        ▼
Servis / Home Service / SOS dikerjakan bengkel
        │
        ▼
Bengkel tandai "Selesai" + Konfirmasi Pelanggan (atau auto-selesai 1×24 jam)
        │
        ▼
Sistem OTOMATIS memindahkan dana ke "Saldo Siap Tarik (Dompet Mitra)"
(opsional: potong komisi platform 0% / X%)
        │
        ▼
Mitra klik "Tarik Saldo" ──► Masuk Antrean Pencairan (Payout) di Portal Admin
        │
        ▼
Admin transfer ke rekening bengkel (BI-FAST / m-banking) & tandai "Sudah Ditransfer"
```

### Perbedaan Waktu Bayar
- **Booking servis terjadwal:** Harga paket sudah pasti → pelanggan bayar di muka ke QRIS Admin.
- **Home Service & SOS:** Kerusakan sering baru diketahui di lokasi → mekanik cek dulu, input harga final, lalu pelanggan bayar ke QRIS Admin sebelum/sesaat setelah pengerjaan selesai.

### Mekanisme Konfirmasi Selesai
- Bengkel menandai pesanan **Selesai** (opsional: unggah foto hasil servis atau masukkan kode PIN 4 digit dari HP pelanggan).
- Pelanggan menekan **Konfirmasi Selesai** di halaman pesanan.
- Jika pelanggan lupa konfirmasi dan tidak ada komplain dalam **1×24 jam**, sistem otomatis menyelesaikan pesanan dan mencairkan dana ke **Saldo Siap Tarik** mitra (agar *cashflow* bengkel UMKM tidak tertahan).

---

## 3. Rencana Perubahan Sistem (Acuan Implementasi Nanti)

### Database & Backend
- **Pengaturan QRIS Platform:** 1 QRIS terpusat milik Admin (menggantikan keharusan QRIS per bengkel saat mode escrow aktif).
- **Rekening Pencairan Mitra:** Tambah kolom data rekening bank / e-wallet (nama bank, nomor rekening, atas nama) di profil bengkel.
- **Tabel Ledger / Dompet Mitra (`workshop_wallet_transactions`):** Mencatat setiap pergerakan dana (`ESCROW_HOLD`, `ESCROW_RELEASE`, `PLATFORM_FEE`, `PAYOUT_REQUEST`, `PAYOUT_PAID`, `REFUND`).
- **Tabel Pengajuan Tarik Saldo (`workshop_payouts`):** Status `PENDING` → `PAID` / `REJECTED` beserta bukti transfer dari Admin.
- **Cron Auto-Complete:** Job berkala untuk otomatis menyelesaikan pesanan & melepaskan dana escrow setelah 24 jam tanpa komplain.

### Tampilan (Frontend)
- **Dashboard Mitra (Bahasa Sederhana & Fokus Uang):**
  - **Saldo Siap Tarik** + tombol besar **Tarik Saldo**.
  - **Uang Aman (Menunggu Servis Selesai)** — nominal dana escrow yang sudah dibayar pelanggan.
  - **Riwayat Uang Masuk & Pencairan**.
- **Portal Admin:**
  - Menu **Verifikasi Pembayaran Masuk** (ke QRIS Admin).
  - Menu **Pencairan ke Mitra (Payout)** + upload bukti transfer & rekap total dana tertahan vs sudah dicairkan.

---

## 4. Tahap 2 — Integrasi Payment Gateway (Belakangan)
Setelah alur di Tahap 1 berjalan stabil dan kebutuhan legalitas (PT/CV jika diperlukan) siap:
1. **Otomatis Terima Bayar (QRIS Dinamis / Virtual Account):** Sambungkan ke **Midtrans / Xendit / Tripay / Duitku** agar status pembayaran otomatis menjadi *Lunas* via webhook tanpa upload bukti manual.
2. **Otomatis Transfer ke Rekening Bengkel (Auto-Disbursement / Split Payment):** Sambungkan modul *Payout* ke **Xendit XenPlatform** atau **Midtrans Iris** agar pencairan langsung masuk ke rekening bank mitra secara otomatis.

---

## 5. Poin yang Perlu Dikonfirmasi ke Client
- [ ] **Potongan / komisi platform:** apakah **0%** (100% penuh untuk bengkel UMKM) atau ada persentase komisi?
- [ ] **Batas waktu auto-selesai:** cukup **1×24 jam** atau ingin lebih cepat (mis. 6–12 jam)?
- [ ] **Bukti pengerjaan selesai:** cukup tombol konfirmasi pelanggan + timer otomatis, atau perlu **PIN 4 digit** / foto hasil servis?
- [ ] **Jadwal pencairan ke bengkel:** bebas kapan saja lewat tombol **Tarik Saldo** (dengan minimal nominal) atau dijadwalkan rutin (harian/mingguan)?
