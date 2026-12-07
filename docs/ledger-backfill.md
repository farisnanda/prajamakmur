# Backfill Jurnal Buku Besar

Skrip `scripts/backfill-ledger.ts` (`npm run ledger:backfill`) membuat jurnal untuk transaksi
yang terjadi sebelum fitur akuntansi aktif (pencairan, angsuran, simpanan, belanja, kas manual).
Data hasil migrasi Excel (tanpa kas) tidak dijurnal satu per satu; ia tercakup oleh jurnal **Saldo Awal**.

## PERINGATAN KERAS

- **Jalankan hanya saat aplikasi sepi** (tidak ada yang menginput transaksi; sebaiknya mode pemeliharaan
  atau aplikasi dihentikan). Tahap perencanaan membaca tabel satu per satu, bukan dalam satu snapshot.
  Transaksi yang masuk di tengah pembacaan dapat menghasilkan rencana yang tidak konsisten.
- Item `cash` yang tidak terklasifikasi (misalnya baris batch `KAS-WAJIB-...` yang tidak cocok, atau
  baris kas format lama) **dapat memblokir `--tulis` secara permanen** sampai datanya diperiksa
  dan diselesaikan (lihat bagian "Tidak terklasifikasi"). Tidak ada opsi untuk melewatinya, secara sengaja.

## Perintah

```
npx tsx scripts/backfill-ledger.ts            # simulasi (bawaan), TIDAK menulis apa pun
npx tsx scripts/backfill-ledger.ts --detail   # simulasi + daftar lengkap tidak terklasifikasi
npx tsx scripts/backfill-ledger.ts --tulis    # menulis (batch 200 jurnal, satu transaksi per batch)
```

Kode keluar: `0` berhasil, `1` ditolak atau error. `DATABASE_URL` dibaca dari environment/`.env`
dan tidak pernah dicetak. Di produksi (container `prajamakmur-app`, tool `tsx` sudah ada di image):

```
docker exec -u node prajamakmur-app npx tsx scripts/backfill-ledger.ts --detail
docker exec -u node prajamakmur-app npx tsx scripts/backfill-ledger.ts --tulis
docker exec -u node prajamakmur-app npx tsx scripts/backfill-ledger.ts --tulis --terima /tmp/diterima.txt
```

(file `--terima` harus ada di dalam container, mis. `docker cp diterima.txt prajamakmur-app:/tmp/diterima.txt`.)

### `--terima <file>`: menerima tidak terklasifikasi secara eksplisit

Hanya dengan `--tulis`. File berisi id yang diterima persis seperti dicetak simulasi, satu per baris
(`loanPayment:<id>`, `cash:<id>`, ...; baris kosong dan komentar `#` diabaikan). Penulisan hanya
berjalan bila himpunan id tidak terklasifikasi saat ini **sama persis** dengan isi file; id berlebih
atau kurang di salah satu sisi menyebabkan penolakan dengan daftar selisih. Tidak ada opsi "terima semua".
Pemeriksaan unmappedCash, ketidakseimbangan, dan Saldo Awal tetap tidak dapat dilewati.
Sebelum menulis, skrip mencetak setiap id yang diterima beserta alasan dan nominalnya, total nominal
per jenis, dan mencatat entri Jejak Audit (aksi `LEDGER_BACKFILL`, daftar id di metadata).

Akibat pada buku besar: item yang diterima **tidak dijurnal**. Kas/bank di buku besar akan berbeda
dari saldo rekening kas (buku pembantu) sebesar nominal item tersebut. Perbedaan ini terlihat **hanya**
lewat baris/peringatan "Rekonsiliasi kas" di Neraca, Laporan Arus Kas, dan Excel Neraca ("Kas buku besar
berbeda dari saldo rekening kas sebesar ..."), yang membandingkan kas buku besar (1101/1102 + akun
terpetakan) dengan jumlah `cash_accounts.balance`. Perbedaan itu harus direkonsiliasi manual (perbaikan
data terkontrol) oleh pengurus. Neraca sendiri tetap tampak seimbang; perbedaan piutang/simpanan akibat
item yang diterima **tidak** punya peringatan sendiri.

Pengecualian penting: pinjaman tanpa baris kas `KAS-PENCAIRAN-<nomor>` (yang sudah cair/aktif/lunas)
selalu dihitung Saldo Awal sebagai piutang hasil migrasi. Menerimanya lewat `--terima` **tidak**
mengeluarkannya dari buku besar; ia tetap masuk piutang (1103) lewat Saldo Awal, jadi tidak perlu
(dan tidak benar) dianggap "di luar buku besar".

Rekonsiliasi kas hanya berlaku untuk tanggal hari ini atau setelahnya (saldo rekening kas adalah saldo
saat ini). Selisih tidak nol adalah **wajar** antara rilis dan backfill (transaksi lama belum terjurnal)
atau bila ada rekening kas belum dipetakan.

**SHU di dua tempat**: SHU pada Neraca (akun 3105) dihitung dari jurnal dan mencakup kas manual
masuk/keluar yang dibukukan ke 4201/5205; halaman Hasil Usaha menghitung dari pendapatan bunga dan
belanja operasional. Angkanya bisa berbeda; ini disengaja dan dijelaskan di kedua halaman.

Simulasi mencetak: jumlah jurnal per jenis peristiwa, total debit/kredit, saldo per akun,
`unmappedCash`, jumlah data migrasi, jumlah yang sudah punya jurnal (dilewati), status Saldo Awal,
dan transaksi tidak terklasifikasi (10 pertama, atau semua dengan `--detail`). Bagian akhir
menyebut apakah `--tulis` akan ditolak dan alasannya.

`--tulis` **menolak** (tidak menulis apa pun, kode keluar 1) bila:

1. `unmappedCash` tidak kosong (ada rekening kas belum dipetakan ke akun buku besar);
2. total debit tidak sama dengan total kredit;
3. belum ada jurnal `SALDO_AWAL` aktif;
4. ada transaksi tidak terklasifikasi.

Menjalankan `--tulis` ulang aman (idempoten, kunci `sourceType + sourceId`): hasilnya 0 jurnal baru.
Bila terputus di tengah, ulangi saja; batch yang sudah selesai tidak ditulis ulang.

## Urutan produksi

1. **Backup**: `deploy/backup.sh`, lalu pastikan dapat dipulihkan dengan `deploy/restore-test.sh`.
2. **Rilis kode** (migrasi `prisma migrate deploy`, lalu seed buku besar otomatis oleh `docker-entrypoint.sh`;
   manual: `npm run ledger:seed`). **Segera setelah rilis, petakan setiap rekening kas ke akun buku besar di
   Pengaturan > Akuntansi.** Rekening yang belum dipetakan membuat transaksi baru pada rekening itu gagal
   (`CASH_MAPPING_MISSING`); seed mencetak `WARNING` berisi daftar rekening yang belum dipetakan.
   Setelah ini transaksi baru sudah terjurnal otomatis oleh aplikasi.
3. **Simulasi**: `npx tsx scripts/backfill-ledger.ts --detail`. Pastikan `unmappedCash` kosong,
   total seimbang, dan periksa tidak terklasifikasi.
4. **Isi Saldo Awal** di Pengaturan > Akuntansi > Saldo Awal (kas/bank, aset, kewajiban lain).
   Piutang dan simpanan hasil migrasi dihitung otomatis; selisih masuk ke akun penyeimbang 3106.
   Ulangi simulasi, pastikan status "ADA jurnal SALDO_AWAL aktif".
   Bila data migrasi (pinjaman, angsuran `MIG-`, simpanan `SLD-`/`WJB-`) berubah setelah Saldo Awal diposting,
   Neraca/Arus Kas/Excel menampilkan peringatan "Saldo awal sudah tidak sesuai data migrasi"; batalkan
   Saldo Awal lalu posting ulang.
5. **Aplikasi sepi**, lalu `npx tsx scripts/backfill-ledger.ts --tulis`.
   Catatan: di antara langkah 4 dan 5 (Saldo Awal sudah diposting, `--tulis` belum jalan) Neraca belum
   lengkap; peringatan Saldo Awal dan baris Rekonsiliasi kas akan menampakkannya. Itu normal.
6. **Verifikasi**: jalankan `--tulis` lagi (harus menulis 0), jalankan simulasi (semua "dilewati",
   tidak ada penolakan), lalu pastikan selisih Rekonsiliasi kas di Neraca 0 (atau sama dengan item yang
   diterima via `--terima`) dan cocokkan saldo kas/bank dengan saldo sebenarnya.

**Seed saat start container**: `docker-entrypoint.sh` merangkai `prisma migrate deploy && tsx scripts/ensure-ledger-seed.ts && npm run start`
dengan `&&`. Bila seed gagal, container tidak naik (fail closed, disengaja) sehingga aplikasi tidak
berjalan tanpa akun/aturan posting. Ini membutuhkan `tsx` ada di image runtime (sudah ada). Rekening kas
belum dipetakan hanya memicu WARNING, tidak menggagalkan seed.

**Pembatalan**: satu-satunya cara yang didukung untuk membatalkan hasil `--tulis` yang salah adalah
memulihkan database dari backup langkah 1. Tidak ada fitur pembalikan massal di aplikasi. Hentikan aplikasi,
lalu pulihkan ke database utama (menimpa isinya; pastikan backup benar):

```
docker stop prajamakmur-app
docker exec prajamakmur-db sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE \"$POSTGRES_DB\"" -c "CREATE DATABASE \"$POSTGRES_DB\""'
gzip -dc /home/bkd/prajamakmur-backups/db-<stempel>.sql.gz | docker exec -i prajamakmur-db sh -c 'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker start prajamakmur-app
```

`deploy/restore-test.sh` memulihkan ke database sementara lalu **menghapusnya**, jadi tidak bisa dipakai
sebagai tempat gladi bersih `--tulis`. Untuk gladi, buat database uji sendiri (`CREATE DATABASE ...`,
pulihkan backup ke sana, arahkan `DATABASE_URL` ke database itu) dan hapus sesudahnya.

## Tidak terklasifikasi: arti dan penanganan

Skrip tidak pernah menebak. Transaksi yang tidak dapat dihubungkan dengan pasti ke baris kasnya
dilaporkan, dan `--tulis` ditolak sampai habis. Jenis (`kind`) dan penyebab umum:

| kind | arti |
|---|---|
| `loan` | pinjaman cair tanpa baris kas `KAS-PENCAIRAN-<no>` dan bukan data migrasi Excel |
| `loanPayment` | angsuran non-`MIG-` tanpa baris `KAS-POKOK`/`KAS-BUNGA`, atau hanya baris format lama `KAS-ANG-...` |
| `savings` | simpanan `TRX-` tanpa baris kas yang cocok (termasuk setoran wajib massal dan penarikan) |
| `cash` | baris kas yang tidak dijelaskan transaksi mana pun (format lama, rekonsiliasi, batch `KAS-WAJIB-...` tidak cocok) |
| `rule` | aturan posting atau rekening kas tidak ditemukan |

Cara memeriksa: jalankan simulasi `--detail`, lalu cari baris terkait di database, misalnya
`SELECT * FROM cash_transactions WHERE reference = '...'` atau
`SELECT * FROM loan_payments WHERE id = '...'`. Untuk item `cash` batch, cocokkan jumlah anggota dan
total pada deskripsi baris kas dengan simpanan wajib periode yang sama.

Penanganan (keputusan manusia per item, bukan otomatis):

- Data memang hasil migrasi dan **tidak punya baris kas** sama sekali: beri tanda sesuai konvensi migrasi
  (nomor bukti `MIG-`, `SLD-`, `WJB-`, atau catatan "Dicatat manual dari data Excel") supaya masuk Saldo Awal,
  lalu ulangi Saldo Awal. Jangan lakukan ini untuk record yang punya baris kas: baris kas lama (mis.
  `KAS-<nomor lama>`) akan menjadi yatim dan tetap tidak terklasifikasi.
- Baris kas/transaksi duplikat atau salah: perbaikan data terkontrol di database (selalu setelah backup;
  aplikasi tidak punya layar koreksi untuk ini), lalu simulasi ulang.
- Tidak bisa/tidak perlu diperbaiki (mis. angsuran format lama): terima eksplisit dengan `--terima` dan
  rekonsiliasi selisihnya secara manual (lihat di atas).
- Item yang sudah punya jurnal otomatis dianggap selesai pada simulasi berikutnya
  (untuk `loan`, `loanPayment`, `savings`; item `cash` tidak punya kunci jurnal sehingga harus dibersihkan di datanya).

## Catatan hasil uji lokal

Diuji 2026-12-07 pada salinan database dev (bukan dump produksi) di container PostgreSQL lokal.
`--tulis` TIDAK dijalankan pada database yang dipakai aplikasi.

- Database dev: simulasi menghasilkan 13 jurnal (total debit = kredit = Rp 62.671.232), `unmappedCash`
  = `KAS_CADANGAN`, 38 tidak terklasifikasi (8 `cash`, 2 `loan`, 23 `loanPayment`, 5 `savings`),
  belum ada Saldo Awal. `--tulis` ditolak (kode keluar 1) dengan tiga alasan tersebut; tidak ada yang ditulis
  (jumlah jurnal tetap 0). Opsi tak dikenal juga ditolak (kode keluar 1).
- Database sementara `scratch_backfill` (hasil `pg_dump | psql` dari dev, dihapus setelah uji):
  data uji 38 item tidak terklasifikasi dibersihkan khusus di salinan itu (baris kas/simpanan/angsuran/pinjaman
  terkait dihapus), `KAS_CADANGAN` dipetakan ke 1101, dan Saldo Awal diposting lewat `computeOpening`/`postOpening`.
  Hasil: simulasi 13 jurnal, seimbang; `--tulis` pertama menulis 13 (1 batch); `--tulis` kedua menulis 0
  (13 sudah ada); simulasi akhir: 13 dilewati, semua pemeriksaan lolos; total debit = kredit di `journal_details`.
- Uji multi-batch (>200 jurnal) hanya lewat uji unit pemecahan batch (`tests/ledger-backfill-cli.test.ts`),
  karena data dev hanya 13 jurnal. Uji ulang di dump produksi (`deploy/restore-test.sh` memulihkan ke database
  sementara) tetap dianjurkan sebelum rilis.

### Uji `--terima` (2026-12-07, database sementara hasil salinan dev, dihapus sesudahnya)

`--tulis` tanpa `--terima`: ditolak. `--terima` dengan file kurang 8 id: ditolak, 8 id "BELUM diterima" terdaftar.
File dengan id berlebih `loan:BOGUS`: ditolak. `--terima` tanpa `--tulis`: ditolak (kode keluar 1).
File lengkap 38 id: 38 item dicetak dengan nominal, 13 jurnal ditulis (1 batch), dua entri audit `LEDGER_BACKFILL`
tercatat; `--tulis --terima` kedua menulis 0.
