# Standarisasi Akuntansi USP: Desain

Tanggal: 2026-12-07. Sumber panduan: `gemini-code-1796655007396.md` (COA, jurnal double-entry, Neraca, Arus Kas, skema 3 tabel).

## Maksud dan alasan

Neraca (dan Arus Kas, SHU) akan **disetorkan ke dewan pengurus koperasi**. Karena itu angkanya harus seimbang, bisa ditelusuri ke transaksi asal, dan memakai kode akun standar. Pembukuan sekarang belum memenuhi itu:

- `bookkeeping_entries` hanya satu baris per transaksi, dengan akun debit/kredit berupa teks bebas tanpa kode.
- Hanya pencairan pinjaman, setoran/penarikan simpanan, dan belanja operasional yang dijurnal. **Angsuran pinjaman dan pendapatan bunga tidak dijurnal** (hanya `loan_payments`, `business_income`, `cash_transactions`).
- Data migrasi sengaja tanpa kas dan tanpa jurnal, jadi neraca tidak akan seimbang tanpa saldo awal.

Production sudah berisi transaksi nyata. Semuanya harus ikut terkodifikasi otomatis.

## Tujuan

1. Daftar akun (COA) 4 digit dari panduan sebagai bawaan, **bisa diubah di Pengaturan**.
2. Setiap transaksi uang baru menulis jurnal debit = kredit di transaksi database yang sama dengan transaksi aslinya.
3. Semua transaksi lama di production dijurnal ulang otomatis (backfill) tanpa mengubah data aslinya.
4. Laporan Neraca, Arus Kas, dan SHU per tanggal/periode, dan **export Neraca** (fitur lanjutan, dirancang di sini tetapi dibangun setelah fondasi jurnal).

## Bukan tujuan

- Bukan pembukuan multi-entitas atau multi-mata-uang.
- Tidak mengubah alur uang yang sudah diamankan (klaim berstatus, penurunan kas atomik, `lockLoans`). Hanya menambah panggilan posting.
- Tidak merekonstruksi pembukuan sebelum aplikasi dipakai. Titik awalnya satu jurnal saldo awal.
- Tidak menggantikan audit eksternal atau format laporan resmi dinas.

## Anti-tujuan (dianggap gagal walau secara teknis jalan)

- Neraca tampil seimbang karena selisih disembunyikan.
- Jurnal bisa diubah/dihapus diam-diam setelah dicatat.
- Backfill mengubah saldo kas, simpanan, atau pinjaman yang sudah ada di production.

## Pendekatan yang dipertimbangkan

| | Isi | Kelemahan |
|---|---|---|
| A. Buku besar penuh | 3 tabel dari panduan; tiap transaksi menulis jurnal | Aturan akun tertanam di kode, ubah kode = ubah program |
| B. Laporan dihitung langsung dari data lama | tanpa tabel jurnal | Kode akun hanya hiasan; inventaris, penyusutan, SHU tak punya tempat; Pengaturan tak bermakna |
| **C. Buku besar + aturan posting yang bisa diedit** (dipilih) | A, ditambah tabel aturan "jenis transaksi → akun debit/kredit" | Sedikit lebih banyak kerja di awal |

Dipilih **C**, karena hanya C membuat "ubah kodifikasi di Pengaturan" bermakna dan tetap menjaga alur uang yang sudah aman. Ini keputusan pemilik: "sesuaikan dengan yang kamu rekomendasikan".

## Desain

### Data

Mengikuti panduan, ditambah yang dibutuhkan C:

- `accounts`: `code` unik, `name`, `category` (ASET/KEWAJIBAN/EKUITAS/PENDAPATAN/BEBAN), `normalBalance`, `reportType` (NERACA/PHU), `isActive`. Bawaan: 27 akun dari panduan (+ `3106`, total 28).
- `journals`: `transactionDate`, `referenceNo`, `description`, `sourceType` (SIMPANAN, PINJAMAN, ANGSURAN, BELANJA, PENARIKAN, SALDO_AWAL, MANUAL), `sourceId` nullable. Unik pada (`sourceType`, `sourceId`) supaya backfill dan posting tidak menggandakan.
- `journal_details`: `journalId`, `accountCode`, `debit`, `credit` (Decimal 18,2), `cashFlowCategory` nullable (OPERASI/INVESTASI/PENDANAAN, hanya pada baris akun kas).
- `posting_rules`: `eventType` → `debitAccountCode`, `creditAccountCode`, `cashFlowCategory`. Contoh peristiwa: `PENCAIRAN_PINJAMAN`, `ANGSURAN_POKOK`, `ANGSURAN_BUNGA`, `SETORAN_POKOK`, `SETORAN_WAJIB`, `SETORAN_SUKARELA`, `PENARIKAN_SUKARELA`, `BELANJA_<kategori>`, `SALDO_AWAL_*`.
- `cash_accounts.accountCode`: memetakan tiap rekening kas yang ada (sekarang `KAS_UMUM_BANK` dan `KAS_UMUM_TUNAI`, serta rekening lain yang ditemukan di production) ke `1101` atau `1102`.
- Jurnal **tidak boleh diubah atau dihapus**. Koreksi dilakukan dengan jurnal balik. `bookkeeping_entries` tetap ada (tidak dihapus) tetapi tidak lagi ditulis setelah peralihan.

### Posting (transaksi baru)

Satu fungsi `lib/ledger.ts` (`postJournal(tx, ...)`) dipanggil di dalam transaksi database yang sama dengan alur uang. Fungsi itu membaca aturan posting, menolak bila debit ≠ kredit, dan menulis jurnal beserta barisnya. Alur yang disentuh: pencairan pinjaman, angsuran (pokok dan bunga dipisah; bunga ke `4101`), setoran simpanan (pokok/wajib/sukarela, termasuk massal dan impor anggota), penarikan sukarela, belanja operasional, rebalance pinjaman (`loanRebalance`), dan pengembalian dana bila ada.

Pemetaan awal dari panduan: pokok → `3101`, wajib → `3102`, sukarela → `2101`, piutang → `1103`, bunga → `4101`, kas → `1101`/`1102`. Arus kas: pencairan dan angsuran = OPERASI, setoran simpanan = PENDANAAN, pembelian inventaris = INVESTASI.

### Backfill transaksi lama

- Skrip tunggal, aman diulang. Transaksi yang sudah punya jurnal (`sourceType`+`sourceId`) dilewati.
- Menurunkan jurnal dari catatan asli, memakai aturan posting yang sama dengan transaksi baru, dan tanggal transaksi aslinya.
- **Transaksi migrasi dikenali dari ketiadaan baris `cash_transactions`**, bukan dari awalan nomor (`MIG-`, `SLD-`, `WJB-` hanya petunjuk). Aturan ini lebih kuat karena yang dicari memang "tidak ada efek kas".
- Mode **simulasi** (bawaan): hanya mencetak total debit, total kredit, saldo per akun, dan jumlah transaksi yang akan dijurnal. Penulisan hanya jalan dengan flag eksplisit dan hanya bila hasilnya seimbang.
- Dijalankan di production setelah backup, dengan restore-test yang sudah ada.

### Saldo awal

Satu jurnal `SALDO_AWAL` bertanggal sebelum transaksi pertama. Debit: piutang pinjaman migrasi dan kas/bank awal, ditambah inventaris awal bila ada. Kredit: simpanan migrasi (pokok, wajib, sukarela). Selisih masuk ekuitas (`3103` atau akun "Saldo Awal Modal"; pilihan akun diatur di Pengaturan).

- Piutang dan simpanan migrasi dihitung **otomatis** dari data aplikasi.
- Kas, bank, inventaris, dan pos lain **diisi manual** dari neraca lama lewat layar Saldo Awal di Pengaturan.
- Selama saldo awal belum lengkap, Neraca tetap bisa dibuka dan menampilkan peringatan jelas "saldo awal belum lengkap", **tidak** menyembunyikan selisih.

### Laporan dan export

- Neraca per tanggal, Arus Kas per periode, SHU (pendapatan 4xxx dikurangi beban 5xxx) sesuai rumus panduan.
- Validasi silang: saldo kas akhir Arus Kas harus sama dengan saldo akun `1101`+`1102` di Neraca; Aset = Kewajiban + Ekuitas. Bila tidak, laporan menandai selisihnya.
- Export Neraca (Excel dengan `exceljs` yang sudah dipakai, kemungkinan PDF) ke dewan pengurus. Format kolom mengikuti ilustrasi panduan. Dibangun setelah fondasi jurnal.

### Pengaturan

Halaman untuk: daftar akun (tambah/ubah nama, nonaktifkan), aturan posting, pemetaan rekening kas, dan saldo awal. Hanya peran admin/bendahara tertentu; setiap perubahan dicatat di `audit_logs`. Akun yang sudah dipakai jurnal tidak boleh dihapus, hanya dinonaktifkan.

## Kendala

- Production sudah berjalan. Tidak boleh ada perubahan yang mengubah saldo yang ada. Migrasi skema bersifat menambah.
- Semua nominal Decimal; hindari float pada penjumlahan jurnal.
- Pembulatan angsuran sudah `Math.round` di `lib/annuity.ts`. Jurnal harus memakai komponen pokok/bunga yang tersimpan, bukan menghitung ulang.
- Zona waktu `Asia/Jakarta` untuk batas periode laporan.

## Diserahkan kepada pembangun

- Urutan migrasi dan nama tabel/kolom persis, selama mengikuti desain di atas.
- Cara menangani rekening kas lain yang mungkin ada di production selain dua rekening kas umum (periksa data sebelum backfill).
- Bentuk layar Pengaturan dan laporan, memakai gaya yang sudah ada.
- Pengujian: posting seimbang, idempoten backfill, Neraca seimbang pada data uji.
- Fitur export dibangun sebagai tahap terpisah setelah jurnal dan laporan stabil.

## Rincian tambahan (hasil pemeriksaan pembangun dan kode)

**Terverifikasi dari kode**
- `loan_payments` menyimpan `principalComponent` dan `interestComponent`, juga untuk angsuran migrasi (`MIG-`). Jurnal memakai nilai tersimpan itu.
- Setiap angsuran nyata punya baris kas `KAS-POKOK-<receipt>` dan/atau `KAS-BUNGA-<receipt>`. Angsuran migrasi tidak punya. Pencairan nyata punya `KAS-PENCAIRAN-<loanNumber>` dengan nominal `principalAmount` (kotor). Simpanan nyata punya `KAS-<receipt>`; simpanan migrasi (`SLD-`, `WJB-`) tidak. Aturan "tanpa baris kas = migrasi" berlaku konsisten.
- `bookkeeping_entries` hanya ditulis, tidak dibaca di layar atau laporan mana pun. Peralihan tidak merusak tampilan apa pun.
- Tanggal transaksi bertipe `DateTime`. `journals.transactionDate` disimpan sebagai `DateTime` dan batas hari/bulan laporan dihitung pada Asia/Jakarta.
- Peran yang ada: SUPER_ADMIN, ADMIN_KOPERASI, BENDAHARA, PENGURUS, ANGGOTA, AUDITOR, KETUA_KOPERASI.
- Belanja operasional hanya enam kategori, semuanya beban. Belum ada alur pembelian inventaris.

**Keputusan saya (pemilik boleh koreksi)**
1. **Jurnal banyak baris.** Satu transaksi = satu jurnal dengan beberapa baris. `posting_rules` menyimpan beberapa baris per peristiwa. Angsuran: debit Kas (total), kredit `1103` (pokok), kredit `4101` (bunga). `sourceType`/`sourceId` jurnal angsuran memakai id `loan_payments`.
2. **Dasar pengakuan: kas.** Bunga diakui saat diterima (sesuai `business_income` sekarang), bukan akrual.
3. **Rebalance pinjaman.** Rebalance mengubah komponen angsuran lama. Backfill memakai nilai terkini. Rebalance setelah peralihan menulis **jurnal koreksi** pada tanggal rebalance, berisi selisih per akun. Jurnal lama tidak diubah.
4. **Tidak ada** fitur pengembalian dana, denda, biaya admin, pelunasan awal, atau hapus buku saat ini. Semuanya di luar cakupan. Penyusutan juga di luar cakupan dan dapat dicatat lewat jurnal manual tahap berikutnya.
5. **Saldo awal.** Tanggal jurnal saldo awal = sehari sebelum transaksi nyata pertama. Nilai piutang dan simpanan migrasi dijumlahkan dari data migrasi (sebagai kondisi saat migrasi). Transaksi sesudahnya dijurnal di atasnya. Jurnal saldo awal ikut dalam pemeriksaan "seimbang" dan dibuat lebih dulu, sebelum backfill transaksi.
6. **Akun selisih saldo awal.** Bawaan ke `3103` Modal Penyertaan/Hibah diganti satu akun baru `3106 Saldo Awal Modal` (ekuitas, kredit), karena `3103` bermakna lain. Daftar bawaan menjadi 28 akun.
7. **Peralihan tanpa jendela pemeliharaan.** Transaksi sesudah rilis langsung menulis jurnal sendiri. Backfill memproses yang lebih lama dan aman dijalankan bersamaan karena kunci unik `sourceType`+`sourceId`. Transaksi yang gagal memposting dibatalkan penuh (jurnal dan transaksi uang satu transaksi database).
8. **Aturan hilang atau akun nonaktif.** Transaksi uang **ditolak** dengan pesan jelas ("aturan akun untuk X belum diatur"), bukan masuk akun penampung. Pengaturan mencegah menonaktifkan akun yang dipakai aturan, dan aturan bawaan tidak bisa dihapus, hanya dipindah akun.
9. **Perubahan aturan hanya berlaku ke depan.** Backfill dijalankan sebelum aturan diubah. Setiap jurnal menyimpan `ruleVersion` (angka naik tiap perubahan aturan) agar asal kodifikasinya terlihat.
10. **Hak akses.** Ubah akun, aturan, pemetaan kas, dan saldo awal: SUPER_ADMIN dan BENDAHARA. Lihat jurnal dan laporan serta export: BENDAHARA, ADMIN_KOPERASI, PENGURUS, AUDITOR, KETUA_KOPERASI, SUPER_ADMIN.
11. **SHU.** Hanya pendapatan dikurangi beban, tanpa pembagian ke anggota. **Export tahap pertama: Excel.** PDF opsional kemudian.

## Belum diverifikasi

- Daftar pasti rekening kas di production selain `KAS_UMUM_BANK` dan `KAS_UMUM_TUNAI` (diperiksa dengan simulasi backfill sebelum menulis apa pun).
- Besaran kas/bank awal dan inventaris awal: diisi pemilik dari neraca lama lewat Pengaturan; tidak menghalangi pembangunan.
