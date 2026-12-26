# Dokumentasi API — Koperasi Praja Makmur

Aplikasi ini satu proyek Next.js. Ada **dua jenis antarmuka**:

1. **Route handler HTTP** (`route.ts`): endpoint URL. Ada REST API v1 JSON hanya-baca (bagian 2A) dan endpoint unduh/login/gambar (bagian 2).
2. **Server action** (`actions.ts`): fungsi server yang dipanggil dari form/komponen. Bukan REST; dipicu oleh form halaman, jadi tidak punya URL sendiri.

Semua URL diawali **basePath `/prajamakmur`**, misalnya `https://domain/prajamakmur/tagihan/export`.

---

## 1. Autentikasi dan sesi

| Hal | Nilai |
|---|---|
| Pustaka | next-auth v4, strategi JWT |
| Cookie sesi | `praja-makmur.session-token` |
| Masa sesi | 12 jam |
| Login | NIP/NI anggota atau email (Super Admin) + kata sandi (Credentials), divalidasi dengan zod |
| Pembatasan login | 5 gagal per akun atau 30 gagal per IP dalam 15 menit, lalu ditolak sementara |
| Kata sandi awal | Akun dengan `mustChangePassword` dialihkan ke `/ganti-password` sampai kata sandi diganti |

**Penjaga rute** (`src/proxy.ts`): jalur berikut wajib login, bila tidak akan dialihkan ke `/login?callbackUrl=...`:
`/dashboard`, `/anggota`, `/simpanan`, `/pinjaman`, `/pengajuan-pinjaman`, `/penarikan-sukarela`, `/akuntansi`, `/tagihan`, `/pembatalan`, `/pengaturan`, `/profil`, `/ganti-password`.

> Penjaga hanya mengecek *sudah login*. **Pengecekan peran dilakukan lagi di setiap route handler dan server action**, jadi jangan mengandalkan proxy untuk otorisasi.

### Peran

`SUPER_ADMIN`, `ADMIN_KOPERASI`, `KETUA_KOPERASI`, `BENDAHARA`, `PENGURUS`, `AUDITOR`, serta anggota biasa.

`REPORT_ROLES` (laporan dan ekspor): SUPER_ADMIN, ADMIN_KOPERASI, BENDAHARA, PENGURUS, AUDITOR, KETUA_KOPERASI.

---

## 2. Route handler HTTP

### Ringkasan

| Metode | Path | Fungsi | Akses | Respons |
|---|---|---|---|---|
| `GET/POST` | `/api/auth/*` | Login, logout, sesi (next-auth) | publik | JSON / redirect |
| `GET` | `/akuntansi/neraca/export?tanggal=YYYY-MM-DD` | Unduh Neraca | `REPORT_ROLES` | file Excel |
| `GET` | `/tagihan/export?periode=YYYY-MM` | Unduh tagihan bulanan | `REPORT_ROLES` | file Excel |
| `GET` | `/anggota/tambah/template` | Template impor anggota | SUPER_ADMIN, ADMIN_KOPERASI, PENGURUS | `template-import-anggota.xlsx` |
| `GET` | `/simpanan/impor/template` | Template impor saldo simpanan 2025 (terisi nama dan NIP anggota aktif) | SUPER_ADMIN, ADMIN_KOPERASI, BENDAHARA | `template-impor-saldo-2025.xlsx` |
| `GET` | `/uploads/{path}` | Sajikan foto yang diunggah | publik | gambar |

### Detail

#### `GET /akuntansi/neraca/export`
- **Query:** `tanggal` (`YYYY-MM-DD`, opsional; kosong = hari ini).
- **Sukses:** `200`, `neraca-<tanggal>.xlsx`.
- **Gagal:** `400` bila tanggal tidak valid, `403` bila peran tidak termasuk `REPORT_ROLES`.
- Kode: `src/app/akuntansi/neraca/export/route.ts`, logika di `src/server/ledger`.

#### `GET /tagihan/export`
- **Query:** `periode` (`YYYY-MM`, opsional; kosong = bulan ini, zona Jakarta).
- **Sukses:** `200`, `.xlsx` tagihan per anggota. Header `Cache-Control: no-store`.
- **Gagal:** JSON `{ "error": "..." }` dengan status 4xx (periode tidak valid atau peran tidak diizinkan).
- Kode: `src/app/tagihan/export/route.ts`, logika di `src/server/tagihan`.

#### `GET /anggota/tambah/template`
- Tanpa parameter. `200` dengan `Content-Disposition: attachment`.
- **Gagal:** `403` ("Tidak diizinkan.").

#### `GET /simpanan/impor/template`
- Tanpa parameter. Sheet **Saldo 2025** (kolom Nama, NIP berformat teks, Simpanan Wajib, Simpanan Sukarela) dan sheet **Petunjuk**.
- Header `Cache-Control: no-store`.
- **Gagal:** `403`.
- Kembali diunggah lewat halaman `/simpanan/impor` (server action `importSaldo`).

#### `GET /uploads/{path...}`
- Menyajikan file dari `public/uploads` (karena folder `public` tidak melayani file baru saat mode produksi).
- Hanya ekstensi `.jpg .jpeg .png .webp`. Path di luar folder uploads dan file non-gambar → `404`.
- Header: `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff`.

---

## 2A. REST API v1 (JSON, hanya-baca)

Dasar URL: `/prajamakmur/api/v1`. Spesifikasi mesin-baca (OpenAPI 3): `GET /prajamakmur/api/v1/openapi.json` (bisa dibuka di Swagger UI / Postman). Sumbernya satu file: `src/server/api/openapi.ts`.

**Otentikasi:** cookie sesi aplikasi (`praja-makmur.session-token`). Belum login → `401`. Akun yang wajib ganti sandi → `403 PASSWORD_CHANGE_REQUIRED`.

**Bentuk respons**
```json
{ "data": [ ... ], "meta": { "page": 1, "perPage": 25, "total": 120, "totalPages": 5 } }
{ "error": { "code": "FORBIDDEN", "message": "Peran Anda tidak diizinkan." } }
```
Kode galat: `BAD_REQUEST` (400), `UNAUTHENTICATED` (401), `FORBIDDEN` / `PASSWORD_CHANGE_REQUIRED` (403), `NOT_FOUND` (404), `INTERNAL` (500, tanpa detail).

**Konvensi:** nominal berupa string desimal (`"500000"`); waktu ISO-8601 UTC; `page` (>=1) dan `perPage` (1..100, bawaan 25); `from`/`to` = `YYYY-MM-DD` hari Jakarta, inklusif; transaksi yang dibatalkan disembunyikan kecuali `includeVoided=true`.

| Metode | Path | Akses | Filter (query) |
|---|---|---|---|
| GET | `/me` | semua peran | — |
| GET | `/members` | staf* | `q`, `employmentStatus`, `includeInactive` |
| GET | `/members/{id}` | staf* | — (termasuk `savingsBalance`) |
| GET | `/savings` | semua peran (anggota: miliknya saja) | `memberId`, `type`, `transactionType`, `from`, `to`, `includeVoided` |
| GET | `/loans` | semua peran (anggota: miliknya saja) | `memberId`, `status` |
| GET | `/loans/{id}` | semua peran (anggota: miliknya, lainnya `404`) | — (termasuk angsuran) |
| GET | `/cash-transactions` | staf* | `type`, `accountId`, `from`, `to` |
| GET | `/expenses` | staf* | `category`, `from`, `to`, `includeVoided` |
| GET | `/accounts` | staf* | `includeInactive` (tanpa paginasi) |
| GET | `/journals` | staf* | `sourceType`, `accountCode`, `from`, `to` |
| GET | `/reports/neraca` | staf* | `tanggal` (kosong = hari ini) |
| GET | `/void-requests` | SUPER_ADMIN, KETUA_KOPERASI, ADMIN_KOPERASI, BENDAHARA | `status`, `targetType` |
| GET | `/openapi.json` | publik | — |

\* staf = `REPORT_ROLES` (semua peran kecuali `ANGGOTA`).

Contoh:
```
GET /prajamakmur/api/v1/savings?type=POKOK&from=2026-01-01&to=2026-12-31&perPage=50
```

Keamanan: otorisasi dicek di setiap handler (`src/server/api/http.ts`), tidak mengandalkan proxy; field dipilih eksplisit (tidak ada kata sandi/NIK); anggota biasa dikunci ke `memberId` miliknya dari server, bukan dari parameter; galat 500 hanya dicatat di log.

Menulis data (POST/PUT) belum tersedia lewat REST; gunakan form aplikasi (server action, bagian 3).

---

## 3. Server action (per modul)

Dipanggil dari form halaman. Semuanya berjalan di server, mengecek sesi dan peran sendiri, memvalidasi input dengan zod, lalu `redirect` dengan `?success=` atau `?error=` atau mengembalikan `{ message, errors }` untuk form.

| Modul | File | Fungsi |
|---|---|---|
| Akuntansi | `app/akuntansi/actions.ts` | `createCashTransaction`, `createOperationalExpense` (termasuk pakai dana koperasi, dengan penjaga saldo dana) |
| Anggota | `app/anggota/actions.ts` | `createMember`, `updateMember` |
| | `app/anggota/import-actions.ts` | `importMembers` (impor Excel) |
| | `app/anggota/saving-actions.ts` | `addVoluntarySavings`, `addMandatorySavings` |
| | `app/anggota/loan-actions.ts` | `addRunningLoan` |
| Simpanan | `app/simpanan/actions.ts` | `createSavingsTransaction`, `createBulkPrincipalSavings`, `createBulkMandatorySavings` |
| | `app/simpanan/impor/actions.ts` | `importSaldo` (impor saldo simpanan 2025) |
| | `app/simpanan/sukarela/penarikan/actions.ts` | `markWithdrawalTransferred` |
| | `app/penarikan-sukarela/actions.ts` | `requestVoluntaryWithdrawal` |
| Pinjaman | `app/pinjaman/actions.ts` | `createMemberLoanApplication`, `createLoanApplication`, `approveBySalaryTreasurer`, `approveByChairman`, `rejectBySalaryTreasurer`, `rejectByChairman`, `disburseLoan` |
| | `app/pinjaman/pembayaran/actions.ts` | `createLoanInstallmentPayments`, `createBulkLoanPayments` |
| Pembatalan | `app/pembatalan/actions.ts` | `requestVoid` (ADMIN/BENDAHARA/SUPER_ADMIN), `decideVoid` (SUPER_ADMIN/KETUA_KOPERASI) |
| Pengaturan | `app/pengaturan/actions.ts` | `updateLanding` |
| | `app/pengaturan/akun/actions.ts` | `createMemberAccount`, `updateAccount`, `resetAccountPassword`, `resetPasswordToNip` |
| | `app/pengaturan/berita/actions.ts` | `createNews`, `deleteNews` |
| | `app/pengaturan/simpanan/actions.ts` | `updateSavingsSetting` |
| | `app/pengaturan/simpanan/fill-actions.ts` | `fillPrincipalSavings` |
| | `app/pengaturan/pinjaman/actions.ts` | `rebalanceLoans` |
| | `app/pengaturan/akuntansi/actions.ts` | `saveAccount`, `setAccountActive`, `saveRule`, `saveCashMapping` |
| | `app/pengaturan/akuntansi/saldo-awal/actions.ts` | `postOpeningAction`, `voidOpeningAction` |
| Akun sendiri | `app/profil/actions.ts` | `updateOwnProfile` |
| | `app/ganti-password/actions.ts` | `changePassword` |

Kode galat buku besar (`LedgerError`) diterjemahkan ke pesan Indonesia di `src/server/ledger/errors.ts`.

### Catatan perilaku penting
- **Idempoten:** jurnal dikunci pada `(sourceType, sourceId)`; mengirim ulang transaksi yang sama tidak menggandakan jurnal.
- **Append-only:** transaksi tidak dihapus. Pembatalan membuat jurnal pembalik (`KOREKSI`) lewat alur persetujuan (`requestVoid` lalu `decideVoid`).
- **Atomik:** setiap server action keuangan menulis catatan sumber, kas, dan jurnal dalam satu transaksi database; gagal di tengah berarti semuanya dibatalkan.
- **Dana koperasi:** `createOperationalExpense` dengan kategori dana mengunci akun dana (`SELECT ... FOR UPDATE`) lalu menolak bila saldo kurang (`?error=fund`).

---

## 4. Konvensi respons dan galat

| Situasi | Perilaku |
|---|---|
| Belum login | redirect ke `/login?callbackUrl=...` |
| Peran tidak cukup (route handler) | `403` teks "Tidak diizinkan." |
| Berkas tidak ada | `404` "Tidak ditemukan." |
| Validasi form gagal | server action mengembalikan `{ errors: { field: [...] } }` |
| Aturan bisnis gagal | `{ message: "..." }` atau redirect `?error=<kode>` |
| Sukses | redirect `?success=<kode>` |

## 5. Cara mencoba

Endpoint unduhan butuh cookie sesi, jadi paling mudah dicoba lewat browser setelah login:

```
http://localhost:3000/prajamakmur/tagihan/export?periode=2026-11
```

Dengan `curl`, ambil cookie `praja-makmur.session-token` dari browser lalu:

```powershell
curl.exe -b "praja-makmur.session-token=<isi-cookie>" -o tagihan.xlsx "http://localhost:3000/prajamakmur/tagihan/export?periode=2026-11"
```

## 6. Menambah endpoint baru

REST v1: buat `src/app/api/v1/<nama>/route.ts` dengan `route(ROLES, handler)` dari `@/server/api/http`, lalu tambahkan path dan skemanya di `src/server/api/openapi.ts`.

Endpoint non-REST:
1. Buat `route.ts` di folder rute terkait (`src/app/<modul>/<nama>/route.ts`).
2. Cek sesi dengan `getServerSession(authOptions)` lalu cek peran; jawab `403` bila tidak sesuai.
3. Taruh logika di `src/server/<modul>/`, jangan di file route.
4. Bila path perlu login, tambahkan ke `matcher` di `src/proxy.ts`.
5. Perbarui dokumen ini.
