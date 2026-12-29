# Praja Makmur

Aplikasi manajemen koperasi simpan pinjam berbasis **Next.js 16**, **React 19**, **Prisma 7**, dan **PostgreSQL**.

## Fitur Utama

- **Portal & Berita:** Halaman profil koperasi publik, berita/kegiatan, dan pengelolaan konten.
- **Keanggotaan:** Master anggota, impor Excel, profil anggota, dan kontrol akses berbasis peran (RBAC).
- **Simpanan:** Simpanan pokok, wajib (pencatatan bulanan massal), sukarela, verifikasi penarikan, dan impor saldo awal.
- **Pinjaman & Tagihan:** Pengajuan, persetujuan, pencairan, pembayaran angsuran, serta ekspor tagihan potongan gaji (`.xlsx`).
- **Akuntansi & Buku Besar:** Arus kas, belanja operasional, hasil usaha, jurnal umum otomatis, neraca, laporan arus kas, pembatalan transaksi (void + jurnal balik), serta ekspor Excel untuk **Neraca**, **Jurnal Umum**, dan **Arus Kas Tercatat**.
- **Audit & Keamanan:** Jejak audit aktivitas, batas percobaan login, dan wajib ganti kata sandi awal.

## Struktur Direktori

```text
.
├── .github/workflows/   # CI otomatis (lint, typecheck, test, build)
├── deploy/              # Entrypoint Docker, skrip backup/restore, konfigurasi Apache
├── docs/                # Panduan deploy production, backfill buku besar, konvensi UI
├── prisma/              # Skema database, migrasi, dan seed
├── scripts/             # Skrip operasional CLI (seed buku besar, backfill, buat user)
├── src/
│   ├── app/             # Next.js App Router (rute publik & route group (app) terautentikasi)
│   ├── components/      # Komponen UI per domain (accounting, dashboard, loans, members, savings, ui, dll.)
│   └── lib/             # Logika domain, auth, format, buku besar & ekspor Excel (lib/ledger/export/)
└── tests/               # Unit test (Node test runner via tsx)
```

## Menjalankan Secara Lokal

1. **Install dependensi & siapkan environment:**
   ```bash
   npm ci
   cp .env.example .env
   ```
   Isi minimal `DATABASE_URL`, `AUTH_SECRET`, `AUTH_URL`, dan `NEXT_PUBLIC_BASE_PATH` (default `/prajamakmur`).

2. **Jalankan PostgreSQL & migrasi:**
   ```bash
   docker compose up -d
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```

3. **Jalankan server pengembangan:**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000/prajamakmur`.

## Perintah Penting

```bash
npm run dev           # Mode pengembangan
npm run lint          # Cek ESLint
npm run typecheck     # Cek TypeScript
npm test              # Jalankan seluruh unit test
npm run build         # Build production (Next.js standalone)
npm run format:check  # Cek format Prettier
```

## Deploy Production

Lihat panduan lengkap pada [docs/panduan-deploy-production.md](docs/panduan-deploy-production.md). Secara ringkas:

```bash
./deploy/backup.sh && ./deploy/restore-test.sh
git pull origin main
docker compose -f docker-compose.production.yml --env-file .env.production up -d --build
```
