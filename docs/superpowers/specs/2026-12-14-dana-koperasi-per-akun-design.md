# Dana koperasi per akun (design singkat, disetujui pengguna)

**Why:** Excel manual memisahkan Dana Pendidikan, Sosial, Kesejahteraan Pegawai, Manajer, Pembangunan. Pengeluaran dari dana itu
(HP, papan nama, lomba) tidak mengurangi untung. Aplikasi hanya punya Dana Cadangan (3104); semua belanja jadi beban.

**Goals:** saldo per dana terlihat di Neraca; belanja dari dana mengurangi dana, bukan SHU. **Non-goals:** pinjaman sekretariat,
SHU Anggota, pemetaan kas dana (KAS_PENDIDIKAN dst.), pembagian laba otomatis ke dana.

**Approaches:** (A, dipilih) akun modal 3107-3111 + kategori belanja `DANA_*`; (B) gabung ke Saldo Awal Modal: rincian hilang dan
belanja dari dana tetap mengurangi SHU.

**Design**
- `src/lib/ledger/funds.ts`: satu tabel kategori -> akun -> label, `fundBalance`, `lockFund`.
- Akun 3107-3111 (EKUITAS, kredit-normal, NERACA) dan aturan `BELANJA_DANA_*` (debit akun dana, kredit KAS) lewat seed idempoten.
- Migrasi hanya menambah nilai enum `OperationalExpenseCategory`.
- Keamanan: validasi zod server-side (`ALL_EXPENSE_CATEGORIES`); penjaga saldo dana di transaksi yang sama dengan posting,
  baris akun dikunci `FOR UPDATE` agar dua belanja bersamaan tidak lolos; saldo dihitung dari jurnal sehingga pembatalan
  (jurnal pembalik) otomatis mengembalikan saldo; akses tetap role akuntansi; audit entry lama tetap dipakai.
- UI: form belanja memakai dua grup ("Beban operasional" / "Pakai dana") dengan saldo di tiap opsi, opsi dana saldo 0 dinonaktifkan,
  teks bantu berubah sesuai pilihan; tabel memberi badge "Dana"; pesan error khusus saldo dana kurang.
- Laporan: Hasil Usaha mengecualikan kategori dana. Saldo awal dana diisi lewat Pengaturan > Akuntansi > Saldo Awal
  (isi angka SEBELUM dipotong belanja, lalu catat belanjanya).
- Arus kas: belanja dana dikategorikan OPERASI (keputusan penulis; mudah diubah di aturan posting).
