# Pembatalan Transaksi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (eksekusi inline, native). Steps use checkbox (`- [ ]`) syntax. **Jangan commit** kecuali user meminta (tidak ada langkah commit di plan ini).

**Goal:** Pembatalan transaksi (simpanan, kas manual, belanja operasional) lewat pengajuan yang disetujui SUPER_ADMIN atau KETUA_KOPERASI, tanpa menghapus baris atau jurnal.

**Architecture:** Tabel `VoidRequest` umum + modul `src/lib/voiding/` (kebijakan murni, pelaksana per jenis, alur pengajuan). Simpanan dan belanja diberi penanda batal (`voidedAt`) dan semua pembacanya menyaring; kas manual dikoreksi dengan **transaksi kas lawan** (append-only), sehingga pembaca kas tidak berubah. Setiap pembatalan membalik jurnal lewat `reverseJournal` dan memulihkan `CashAccount.balance`, semuanya dalam satu `$transaction`.

**Tech Stack:** Next.js 16 (baca `node_modules/next/dist/docs/` bila ragu), Prisma 7 + PostgreSQL, next-auth v4, node:test (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-08-pembatalan-transaksi-design.md`

**Koreksi spec setelah membaca kode:** entitas "kas/belanja" sebenarnya `CashTransaction` (kas manual) dan `OperationalExpense` (belanja), bukan `BookkeepingEntry`. Simpanan ber-kas memiliki `CashTransaction` ber-`reference` `KAS-<receiptNumber>` (bulk: satu baris kas untuk banyak simpanan) dan mengubah `CashAccount.balance`; jurnalnya `sourceType "SIMPANAN"`, `sourceId` = id simpanan. Kas manual: `sourceType "KAS_MANUAL"`; belanja: `"BELANJA"`.

## Global Constraints

- Hak mengajukan: `SUPER_ADMIN`, `ADMIN_KOPERASI`, `BENDAHARA`. Hak memutuskan: `SUPER_ADMIN`, `KETUA_KOPERASI`. SUPER_ADMIN boleh memutuskan pengajuannya sendiri. Dicek di server.
- Alasan pengajuan wajib (min. 5 karakter, maks. 300). Satu target hanya satu pengajuan `MENUNGGU`; target yang sudah batal tidak bisa diajukan.
- Jurnal tidak pernah diedit/dihapus; pembalik = `reverseJournal(tx, journalId, reason, date)` dengan `date` = hari ini (WIB). Idempoten pada `rev:<journalId>`.
- Eksekusi atomik (`$transaction`): penanda batal + jurnal pembalik + koreksi saldo kas + status pengajuan. Gagal sebagian = tidak ada perubahan.
- Saldo kas tidak boleh negatif: pembatalan yang menurunkan saldo kas di bawah nol ditolak dengan pesan jelas (pola `updateMany` bersyarat seperti `akuntansi/actions.ts`).
- Setoran WAJIB yang dibatalkan melepas `periodKey`: tulis ulang menjadi `<periodKey>~V<7 char id pengajuan>` dan simpan nilai asli di `VoidRequest.snapshot`.
- Tidak boleh dibatalkan (pesan jelas): simpanan berawalan `SLD-IMP2025`/`WJB-IMP2025`; simpanan migrasi tanpa kas dan tanpa jurnal bila jurnal `SALDO_AWAL` aktif sudah ada; penarikan sukarela yang terkait `SavingsWithdrawalRequest` (note `WITHDRAWAL_NOTE`, lihat `backfill.ts`); jurnal sumber `SALDO_AWAL`/`KOREKSI`.
- "use server" hanya mengekspor fungsi async; jangan `redirect()` di dalam try/catch; route baru tercakup `src/proxy.ts` matcher (`tests/proxy-matcher.test.ts` gagal bila `src/app/pembatalan` belum ada di matcher); audit aksi baru; UI Bahasa Indonesia, komponen `src/components/ui`, lencana status = ikon + teks.
- Migrasi Prisma baru bernama `20261208090000_void_requests`; produksi memakai `prisma migrate deploy` (jangan `migrate reset`).

## Review Focus

- Dua keputusan bersamaan atas pengajuan yang sama → hanya satu yang jalan; yang kedua mendapat pesan "sudah diputuskan".
- Saldo kas tidak cukup untuk membalik setoran → pembatalan ditolak, tidak ada perubahan sebagian.
- Simpanan bulk (satu baris kas untuk banyak simpanan) dibatalkan satu → kas hanya berkurang sebesar simpanan itu.
- Pembaca baru atau terlewat yang menghitung simpanan/belanja batal (saldo anggota, Tagihan, dashboard, laporan, backfill) → tes per pembaca.
- Setoran wajib batal lalu diinput ulang di bulan yang sama → tidak ditolak oleh aturan unik, dan Tagihan Bulanan menghitungnya kembali.

---

### Task 1: Skema, migrasi, dan kebijakan murni

**Files:**
- Modify: `prisma/schema.prisma` (model `VoidRequest`, enum `VoidStatus`, `VoidTarget`; kolom `voidedAt DateTime?`, `voidedById String?`, `voidRequestId String?` pada `SavingsTransaction` dan `OperationalExpense`; relasi `User` ke pengaju/pemutus)
- Create: `prisma/migrations/20261208090000_void_requests/migration.sql` (hasil `npx prisma migrate dev --create-only --name void_requests`, ditinjau manual), `src/lib/voiding/policy.ts`
- Test: `tests/voiding-policy.test.ts`

**Interfaces:**
- Produces:
  - `VoidRequest { id, targetType: VoidTarget("SIMPANAN"|"KAS_MANUAL"|"BELANJA"), targetId, reason, status: VoidStatus("MENUNGGU"|"DISETUJUI"|"DITOLAK"), requestedById, requestedAt, decidedById?, decidedAt?, decisionNote?, snapshot Json? }`, indeks `[status, requestedAt]` dan `[targetType, targetId]`
  - `REQUEST_ROLES`, `DECIDE_ROLES` (string[]), `canRequest(role: string): boolean`, `canDecide(role: string): boolean`
  - `validateReason(raw: string): { ok: true; value: string } | { ok: false; message: string }`
  - `checkEligibility(t: EligibilityInput): { ok: true } | { ok: false; message: string }` dengan `EligibilityInput = { targetType; alreadyVoided: boolean; hasPending: boolean; receiptNumber?: string; isMigratedNoCash?: boolean; openingJournalActive?: boolean; linkedWithdrawalRequest?: boolean; journalSourceType?: string | null }`

- [ ] **Step 1: Tulis tes** `tests/voiding-policy.test.ts`: `canRequest("BENDAHARA")` true, `canRequest("KETUA_KOPERASI")` false, `canDecide("KETUA_KOPERASI")` true, `canDecide("BENDAHARA")` false, `canDecide("SUPER_ADMIN")` true; `validateReason("  ")` dan `"abc"` gagal, 301 karakter gagal, `" salah input "` → `"salah input"`; `checkEligibility` menolak: `alreadyVoided`, `hasPending`, `receiptNumber: "WJB-IMP2025-PM-034"`, `isMigratedNoCash && openingJournalActive`, `linkedWithdrawalRequest`, `journalSourceType: "SALDO_AWAL"` dan `"KOREKSI"`; dan menerima kasus normal.
- [ ] **Step 2: Jalankan** `node --import tsx --test tests/voiding-policy.test.ts` → FAIL.
- [ ] **Step 3: Implement** `policy.ts` dan ubah skema + buat migrasi (`npx prisma migrate dev --create-only --name void_requests`, ganti nama folder ke `20261208090000_void_requests` bila perlu, periksa SQL hanya menambah tabel/kolom/enum), lalu `npx prisma generate`.
- [ ] **Step 4: Jalankan** tes → PASS, dan `npx tsc --noEmit` bersih.

### Task 2: Pelaksana pembatalan (inti, tanpa UI)

**Files:**
- Create: `src/lib/voiding/execute.ts`
- Test: `tests/voiding-execute.test.ts` (db palsu bergaya `tests/ledger-savings.test.ts` / `ledger-post.test.ts`; baca cara mereka membuat `tx` tiruan)

**Interfaces:**
- Consumes: `checkEligibility` (Task 1), `reverseJournal` (`src/lib/ledger/post.ts`), `todayJakarta` (`src/lib/ledger/period.ts`)
- Produces:
  - `voidTarget(tx, req: { id: string; targetType: "SIMPANAN" | "KAS_MANUAL" | "BELANJA"; targetId: string; reason: string }, actorId: string): Promise<{ snapshot: unknown }>` — melempar `VoidError(message)` (kelas baru, pesan siap tampil) bila tidak layak
  - `findJournalFor(tx, sourceType: string, sourceId: string): Promise<{ id: string } | null>`

- [ ] **Step 1: Tulis tes**: (a) SIMPANAN SETORAN WAJIB ber-kas: `voidedAt` terisi, `periodKey` ditulis ulang `2026-03~V<id7>`, `snapshot.periodKey === "2026-03"`, jurnal pembalik dibuat (debit/kredit terbalik, `sourceType "KOREKSI"`), `CashAccount.balance` berkurang tepat `amount` dan satu `CashTransaction` lawan (`type: "OUTFLOW"`, `reference` berawalan `KAS-VOID-`) dibuat; (b) PENARIKAN sukarela dibatalkan → kas bertambah, kas lawan `INFLOW`; (c) simpanan bulk: kas turun hanya sebesar `amount` simpanan itu; (d) saldo kas kurang → `VoidError`, dan tidak ada perubahan (tidak ada `voidedAt`, tidak ada jurnal pembalik); (e) simpanan migrasi tanpa kas/jurnal dan belum ada Saldo Awal → hanya `voidedAt`; bila Saldo Awal aktif → `VoidError`; (f) KAS_MANUAL INFLOW → `CashTransaction` lawan OUTFLOW + saldo turun + jurnal `KAS_MANUAL` dibalik, baris asli tidak diubah; (g) BELANJA → `voidedAt` + kas bertambah + jurnal `BELANJA` dibalik; (h) memanggil `voidTarget` dua kali untuk target yang sama → kedua kalinya `VoidError` (sudah batal), jurnal pembalik tidak ganda.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implement** `voidTarget` + `findJournalFor`. Rekening kas: ambil dari `CashTransaction` ber-`reference` `KAS-<receiptNumber>` bila ada; jika tidak, dari baris jurnal bertipe akun kas yang dipetakan lewat `CashAccount.accountCode`; bila ambigu/tak ada padahal jurnal ada → `VoidError`. Simpanan tanpa jurnal dan tanpa kas diperlakukan "migrasi tanpa kas".
- [ ] **Step 4: Jalankan** → PASS.

### Task 3: Alur pengajuan (server actions)

**Files:**
- Create: `src/app/pembatalan/actions.ts`, `src/lib/voiding/requests.ts`
- Modify: `src/lib/audit.ts` (tambah `VOID_REQUEST: "Ajukan pembatalan transaksi"`, `VOID_APPROVE: "Setujui pembatalan transaksi"`, `VOID_REJECT: "Tolak pembatalan transaksi"`)
- Test: `tests/voiding-requests.test.ts`

**Interfaces:**
- Consumes: Task 1 (`canRequest`, `canDecide`, `validateReason`, `checkEligibility`), Task 2 (`voidTarget`, `VoidError`)
- Produces:
  - `createRequest(db, input: { targetType; targetId; reason: string }, actor: { id: string; role: string }): Promise<{ ok: true; id: string } | { ok: false; message: string }>`
  - `decideRequest(db, input: { id: string; decision: "SETUJU" | "TOLAK"; note?: string }, actor: { id: string; role: string }): Promise<{ ok: true } | { ok: false; message: string }>` — pada `SETUJU` memanggil `voidTarget` dalam `$transaction` yang sama; klaim status dengan `updateMany({ where: { id, status: "MENUNGGU" } })` dan batalkan bila `count === 0`
  - server actions: `requestVoid(prev, formData)` dan `decideVoid(prev, formData)` bertipe `VoidActionState = { message?: string; ok?: boolean }`

- [ ] **Step 1: Tulis tes**: BENDAHARA bisa mengajukan, KETUA tidak (`"Anda tidak berwenang"`); alasan kosong ditolak; pengajuan kedua pada target yang sama saat `MENUNGGU` ditolak; BENDAHARA tidak bisa memutuskan; SUPER_ADMIN mengajukan lalu menyetujui miliknya sendiri → berhasil, target batal; KETUA menyetujui → berhasil; `TOLAK` tidak menyentuh target dan menyimpan `decisionNote`; dua `decideRequest` berurutan pada id yang sama → yang kedua `ok: false` dan jurnal pembalik tidak ganda; `voidTarget` melempar `VoidError` (kas kurang) → pengajuan tetap `MENUNGGU`, pesan dikembalikan.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implement** `requests.ts` (murni terhadap `db`) dan `actions.ts` (sesi lewat `getServerSession(authOptions)`, panggil `audit(...)` setelah sukses, `revalidatePath("/pembatalan")` dan jalur terkait).
- [ ] **Step 4: Jalankan** → PASS.

### Task 4: Saring transaksi batal di semua pembaca

**Files (Modify):** `src/app/anggota/[id]/page.tsx`, `src/app/dashboard/page.tsx`, `src/app/penarikan-sukarela/actions.ts`, `src/app/penarikan-sukarela/page.tsx`, `src/app/simpanan/actions.ts` (groupBy ~114, findMany ~322), `src/app/simpanan/sukarela/penarikan/actions.ts` (cek saldo), `src/components/dashboard/AdminDashboard.tsx` (tiga query simpanan + query belanja), `src/components/savings/SavingsLedger.tsx`, `src/lib/principalSavings.ts`, `src/lib/tagihan/load.ts`, `src/app/akuntansi/belanja-operasional/page.tsx`, `src/app/akuntansi/hasil-usaha/page.tsx` (agregat belanja), `src/lib/ledger/backfill.ts` (`readAll` simpanan dan belanja), `src/lib/ledger/openingBalance.ts` (ringkasan simpanan migrasi)
- Test: `tests/voiding-readers.test.ts`

**Interfaces:**
- Produces: konstanta `NOT_VOIDED = { voidedAt: null } as const` di `src/lib/voiding/filters.ts`; semua `where` pada `savingsTransaction` dan `operationalExpense` memakainya. Halaman riwayat (daftar transaksi anggota dan `SavingsLedger`) **menampilkan** baris batal dengan lencana "Dibatalkan" tetapi **tidak** menghitungnya ke total/saldo.

- [ ] **Step 1: Tulis tes** untuk logika yang dapat diuji tanpa DB: `loadTagihan` (db palsu) tidak mengikutkan setoran WAJIB batal sehingga anggota itu kembali ditagih wajib bulan itu; `backfill` (`planBackfill`) tidak mengikutkan simpanan batal; `computeOpening` tidak menghitung simpanan migrasi batal. Untuk pembaca halaman, tes struktural: baca semua berkas di Files lewat `readFileSync` dan pastikan setiap pemanggilan `savingsTransaction.(findMany|groupBy|count|aggregate)` dan `operationalExpense.(findMany|groupBy|count|aggregate)` memuat `NOT_VOIDED` atau `voidedAt` (daftar pengecualian eksplisit untuk riwayat yang sengaja menampilkan baris batal).
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implement** perubahan `where` di tiap berkas Files; `principalSavings.ts` (`savings: { none: ... }` dan `already`) ikut menyaring agar simpanan pokok batal bisa diisi ulang.
- [ ] **Step 4: Jalankan** `npm test` penuh → semua lulus; `npx tsc --noEmit` bersih.

### Task 5: UI — tombol ajukan, lencana, dan layar Pembatalan

**Files:**
- Create: `src/app/pembatalan/page.tsx`, `src/app/pembatalan/loading.tsx`, `src/components/voiding/RequestVoidButton.tsx`, `src/components/voiding/DecideVoidForm.tsx`, `src/components/voiding/VoidBadge.tsx`
- Modify: `src/components/savings/SavingsLedger.tsx` dan riwayat simpanan di `src/app/anggota/[id]/page.tsx` (tombol + lencana), `src/app/akuntansi/arus-kas/page.tsx` dan `src/app/akuntansi/belanja-operasional/page.tsx` (tombol ajukan), `src/components/layout/AppSidebar.tsx` (item `Pembatalan` → `/pembatalan`), `src/proxy.ts` (matcher `"/pembatalan/:path*"`)
- Test: `tests/proxy-matcher.test.ts` (sudah ada; harus lulus setelah matcher diubah)

**Interfaces:**
- Consumes: `requestVoid`, `decideVoid`, `VoidActionState` (Task 3), `canRequest`, `canDecide` (Task 1).
- Produces: `RequestVoidButton({ targetType, targetId, label })` (dialog alasan, tampil hanya bila `canRequest(role)` dan target belum batal/menunggu); `DecideVoidForm({ requestId })` (tombol Setujui/Tolak + catatan, tampil hanya bagi `canDecide`); `VoidBadge({ state: "MENUNGGU" | "DIBATALKAN" })`.

- [ ] **Step 1: Implement** halaman `/pembatalan`: guard sesi; tab "Menunggu" dan "Riwayat"; tiap baris menampilkan jenis, ringkasan transaksi (nomor bukti, anggota, nominal, tanggal), alasan, pemohon, waktu; pemohon non-pemutus hanya melihat pengajuannya sendiri; pemutus melihat semua dan form keputusan.
- [ ] **Step 2: Pasang tombol dan lencana** di daftar yang disebut pada Files; baris batal tampil dicoret ringan dengan lencana "Dibatalkan".
- [ ] **Step 3: Jalankan** `npx tsc --noEmit`, `npm run lint` (hanya 2 warning lama `AdminDashboard`), `npm test` → semua lulus.
- [ ] **Step 4: Verifikasi di browser** (preview dev server) pada database uji/salinan: BENDAHARA mengajukan pembatalan satu setoran uji → muncul "Menunggu pembatalan"; BENDAHARA tidak melihat tombol Setujui; KETUA menyetujui → saldo anggota turun, jurnal pembalik muncul di `/akuntansi/jurnal`, saldo kas konsisten, konsol tanpa error. **Jangan menyetujui pembatalan pada data produksi/nyata tanpa konfirmasi user.**
