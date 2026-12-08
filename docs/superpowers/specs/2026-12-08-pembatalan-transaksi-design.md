# Pembatalan Transaksi dengan Persetujuan (Design)

## Intent
Operator bisa salah input. Transaksi yang keliru harus bisa "dihapus", tetapi hanya setelah disetujui SUPER_ADMIN atau KETUA_KOPERASI (salah satu cukup). Karena jurnal tidak pernah dihapus atau diedit, "hapus" diwujudkan sebagai **pembatalan**: transaksi ditandai batal, tidak lagi dihitung di mana pun, dan jurnalnya dibalik (`reverseJournal`, sumber `KOREKSI`). Baris tetap ada untuk jejak audit.

## Goals
- Tahap 1 mencakup **simpanan** (`SavingsTransaction`) dan **catatan kas/belanja** (`BookkeepingEntry`). Angsuran pinjaman = tahap 2 (butuh hitung ulang sisa pinjaman dan status lunas), di luar desain ini.
- Alur: pemohon (ADMIN_KOPERASI, BENDAHARA, juga SUPER_ADMIN) mengajukan dengan **alasan wajib** -> status MENUNGGU -> SUPER_ADMIN atau KETUA_KOPERASI menyetujui atau menolak (alasan penolakan opsional) -> bila disetujui, pembatalan dieksekusi dalam satu transaksi database.
- SUPER_ADMIN boleh mengajukan sekaligus menyetujui pengajuannya sendiri (keputusan user). Pemohon selain SUPER_ADMIN (ADMIN_KOPERASI, BENDAHARA) tidak punya hak memutuskan. KETUA_KOPERASI hanya menyetujui/menolak, tidak mengajukan. Tetap tercatat di audit siapa mengajukan dan siapa memutuskan.
- Satu transaksi hanya boleh punya satu pengajuan MENUNGGU; transaksi yang sudah batal tidak bisa diajukan lagi.
- Semua tahap (ajukan, setuju, tolak, eksekusi) masuk audit log.

## Non-goals
Tidak ada hapus baris sungguhan. Tidak ada edit transaksi (koreksi = batal lalu input ulang). Tidak ada pembatalan transaksi hasil impor saldo (`...IMP2025`) atau jurnal `SALDO_AWAL`/`KOREKSI` (ditolak dengan pesan). Tidak ada persetujuan berjenjang atau kuorum.

## Constraints
- Jurnal tidak pernah diedit atau dihapus; pembalik dibuat lewat `reverseJournal(tx, journalId, reason, date)`, idempoten pada `rev:<journalId>`.
- Saldo dan laporan hanya menghitung transaksi yang belum batal. Seluruh pembaca `savingsTransaction`/`bookkeepingEntry` harus menyaringnya: `anggota/saving-actions.ts`, `penarikan-sukarela/*`, `simpanan/*`, `AdminDashboard`, `SavingsLedger`, `principalSavings.ts`, `tagihan/load.ts`, dan pembaca di `lib/ledger` (backfill, saldo awal). Menambah pembaca baru tanpa filter = bug; cakup dengan tes.
- Pembatalan wajib atomik: tandai batal + jurnal pembalik + status pengajuan dalam satu `$transaction`; gagal salah satu = tidak ada yang berubah.
- Pembatalan setoran WAJIB melepas `periodKey` (aturan unik per anggota/jenis/periode) sehingga bulan itu bisa diinput ulang dan muncul lagi di Tagihan Bulanan.
- Pembatalan PENARIKAN sukarela yang terkait `SavingsWithdrawalRequest` ditolak di tahap 1 (butuh alur transfer); pesan jelas.
- Tanggal jurnal pembalik = hari ini (WIB), bukan tanggal transaksi asli (keputusan saya: jangan menulis ke masa lalu).
- Pola proyek: file "use server" hanya mengekspor fungsi async; jangan `redirect()` di dalam try/catch; node:test; route baru tercakup `proxy.ts` matcher + guard test; role dicek di server, bukan hanya UI.
- Migrasi Prisma baru: tabel `VoidRequest` (jenis target, id target, alasan, status, pemohon, pemutus, waktu, alasan keputusan) dan kolom batal (`voidedAt`, `voidedById`, `voidRequestId`) pada transaksi simpanan dan kas.

## Approaches
A (dipilih): tabel pengajuan umum + satu fungsi pembatal per jenis transaksi; jenis baru (angsuran) tinggal menambah handler. B kolom persetujuan di tiap tabel transaksi: ditolak (logika berulang, migrasi tiap jenis baru). C hapus baris sungguhan setelah disetujui: ditolak (melanggar jurnal tidak boleh dihapus, jejak hilang).

## UI
- Tombol "Ajukan pembatalan" (dialog dengan alasan) di riwayat simpanan anggota dan di daftar kas/belanja; baris yang menunggu diberi lencana "Menunggu pembatalan", yang batal diberi lencana "Dibatalkan" (ikon + teks) dan tidak dihitung ke total.
- Layar baru `/pembatalan`: daftar pengajuan (menunggu / selesai); SUPER_ADMIN dan KETUA melihat tombol Setujui/Tolak; peran lain hanya melihat miliknya. Item sidebar.

## Builder decides
Nama tabel dan enum final, lokasi kode (`src/lib/voiding/`), cara menemukan jurnal sumber transaksi (sourceType/sourceId), bentuk dialog, pagination, dan tes: hak pengaju (ADMIN/BENDAHARA/SUPER_ADMIN) dan hak pemutus (SUPER_ADMIN/KETUA) dicek di server, dua persetujuan bersamaan hanya satu yang jalan, saldo/tagihan/laporan setelah batal, jurnal pembalik seimbang dan tidak ganda, tutup jalur transaksi yang tidak boleh dibatalkan.
