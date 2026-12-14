# Panduan deploy production: impor saldo, pembatalan, dana koperasi

Server: `/home/bkd/prajamakmur-deploy`. Semua perintah `docker compose` memakai
`-f docker-compose.production.yml --env-file .env.production`.
Migrasi baru: `20261208090000_void_requests` dan `20261214090000_dana_expense_categories`. Keduanya hanya menambah.

## 1. Sebelum deploy (di laptop)
1. Pastikan `npm test` hijau dan `npx next build` berhasil.
2. Buat PR `feature/loan-installment-tracking` ke `main`, lalu merge setelah dicek.

## 2. Backup (di server, WAJIB)
```
cd /home/bkd/prajamakmur-deploy
./deploy/backup.sh
./deploy/restore-test.sh
```
Lanjut hanya jika restore-test sukses. Catat nama file backup (`db-<stempel>.sql.gz`).

## 3. Rilis kode
```
git pull origin main
docker compose -f docker-compose.production.yml --env-file .env.production up -d --build
docker logs -f prajamakmur-app
```
Saat start, container otomatis menjalankan `prisma migrate deploy` lalu seed buku besar. Cari baris:
`ledger seed ok: 33 accounts (defaults 33), 19 posting rules (defaults 19)`.
Jika seed gagal, container sengaja tidak naik. Baca lognya, jangan lanjut.

Cek cepat: buka aplikasi, login, menu **Transaksi > Pembatalan** dan **Simpanan > Impor Saldo 2025** harus muncul untuk SUPER_ADMIN.

## 4. Petakan rekening kas
Pengaturan > Akuntansi: `KAS_UMUM_TUNAI` ke 1101 dan `KAS_UMUM_BANK` ke 1102 (biasanya otomatis).
Rekening kas dana (Cadangan, Pendidikan, Sosial, Kesejahteraan, Pembangunan) boleh tetap belum dipetakan,
tapi **jangan dipakai** sebagai sumber kas. Pakai Kas Bank atau Kas Tunai.

## 5. Impor saldo simpanan 2025 (SEBELUM Saldo Awal)
1. Simpanan > **Impor Saldo 2025**, unggah `simpanan_2025_dengan_NIP.xlsx`, klik **Pratinjau**.
2. Periksa: 137 baris; baris "CEK" (selisih negatif) dan NIP tidak ditemukan harus 0 atau dipahami.
3. Klik **Simpan selisih**. Mengulang file yang sama tidak menambah apa pun.

## 6. Buku besar: simulasi, Saldo Awal, tulis
Ikuti `docs/ledger-backfill.md` langkah 3 sampai 6. Ringkas:
1. `docker exec -it prajamakmur-app npx tsx scripts/backfill-ledger.ts --detail` (simulasi). `unmappedCash` harus kosong.
2. Pengaturan > Akuntansi > **Saldo Awal**: isi saldo kas bank, kas tunai, dan dana-dana.
   **Isi dana dengan angka SEBELUM dipotong belanja**:
   Cadangan (3104) 172.433.346; Pendidikan 26.189.933; Sosial 17.142.543; Kesejahteraan Pegawai 4.220.080;
   Manajer 16.230.080; Pembangunan 16.230.080.
   Simpanan dan piutang terisi otomatis. Posting, lalu ulangi simulasi.
3. Saat aplikasi sepi: `docker exec -it prajamakmur-app npx tsx scripts/backfill-ledger.ts --tulis`.
4. Ulangi `--tulis` (harus menulis 0) dan cocokkan Rekonsiliasi kas di Neraca dengan saldo bank dan tunai asli.

## 7. Catat belanja dari dana
Belanja Operasional, pilih grup "Pakai dana koperasi", sumber kas Bank atau Tunai:
HP Rp2.000.000 (Dana Manajer), papan nama Rp1.920.000 (Dana Pembangunan),
lomba Rp10.000.000 dan Rp2.893.000 (Dana Pendidikan).
Hasil akhir dana: 14.230.080, 14.310.080, 13.296.933.

## 8. Uji pembatalan (setelah langkah 6)
Pembatalan simpanan atau belanja yang ber-kas ditolak sebelum backfill selesai (belum ada jurnal). Setelah selesai:
catat satu transaksi kecil, ajukan pembatalan, setujui sebagai SUPER_ADMIN atau KETUA_KOPERASI, lalu pastikan saldo kembali.

## 9. Rollback
Hentikan app, pulihkan database dari backup langkah 2 (perintah ada di `docs/ledger-backfill.md`, bagian "Pembatalan").
Kode lama bisa dikembalikan dengan `git checkout <commit lama>` lalu build ulang, tetapi database harus dipulihkan dulu
karena kolom dan nilai enum baru tidak dikenal kode lama.

## Cek akhir
- Neraca seimbang, Rekonsiliasi kas 0.
- Saldo tiap dana sesuai Excel.
- Hasil Usaha tidak memuat belanja dari dana.
- Login SUPER_ADMIN dan KETUA_KOPERASI bisa membuka `/pembatalan`.
