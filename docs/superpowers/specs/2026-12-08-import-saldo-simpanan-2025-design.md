# Import Saldo Simpanan 31 Des 2025 (Design, short)

## Intent
Excel `simpanan_2025_dengan_NIP.xlsx` memuat saldo simpanan wajib dan sukarela tiap anggota per 31 Des 2025 (137 baris, total wajib Rp1.449.750.000, sukarela Rp54.167.564). Aplikasi sudah punya simpanan pokok dan data 2026. Menu import memasukkan saldo itu tanpa menghitung dobel.

## Goals
- Menu upload Excel -> pratinjau per anggota -> konfirmasi -> simpan.
- Excel dianggap saldo benar per 31 Des 2025. Selisih = Excel - (setoran - penarikan, transactionDate <= 31 Des 2025) per anggota per jenis (WAJIB, SUKARELA).
- Selisih positif dicatat sebagai satu SETORAN bertanggal 31 Des 2025, tanpa baris kas, nomor bukti berawalan `WJB-` (wajib) / `SLD-` (sukarela). Dengan begitu backfill menganggapnya data migrasi dan nilainya masuk Saldo Awal (akun 3102 / 2101), tanpa jurnal sendiri.
- Idempotent: nomor bukti deterministik (mis. `WJB-IMP2025-<noAnggota>`), dan setelah import selisih menjadi 0.
- Audit log per import. Akses: role pencatat simpanan (ADMIN/BENDAHARA), diproteksi `proxy.ts` + guard test matcher.

## Non-goals
Simpanan pokok tidak disentuh. Data 2026 tidak disentuh. Tidak ada penghapusan atau edit riwayat/jurnal.

## Matching
Kunci = NIP (`Member.employeeNumber`), dibaca sebagai teks (18 digit, jangan jadi angka). Sheet pertama saja (`Sheet1`); sheet "Cek Pencocokan" diabaikan. NIP tidak ditemukan / ganda / baris tanpa NIP -> dilaporkan di pratinjau, dilewati.

## Ditandai, tidak diimpor (keputusan saya)
- Selisih negatif (saldo aplikasi > Excel): "perlu dicek", dilewati. Tidak ada penarikan penyesuaian otomatis.
- Nilai bukan angka atau negatif di Excel.
- Anggota nonaktif: tetap diproses (saldo 2025 tetap fakta), diberi label.

## Approaches
A (dipilih): selisih per anggota dengan pratinjau. B hapus-lalu-isi-ulang ditolak (jurnal tidak boleh dihapus/diedit). C skrip server tanpa menu ditolak (tanpa pratinjau, dan diminta menu).

## Builder decides
Letak menu (usul: `/simpanan/import`), pemisahan logika murni (`parse` + `computeDeltas`) dari I/O agar teruji `node:test`, transaksi DB tunggal saat simpan, pesan galat, dan hitung ulang selisih di server saat konfirmasi (jangan percaya hasil pratinjau dari klien).
