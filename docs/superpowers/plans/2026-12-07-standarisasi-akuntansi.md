# Standarisasi Akuntansi USP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jurnal double-entry berkode akun (COA bisa diedit), backfill otomatis transaksi production, lalu laporan Neraca/Arus Kas/SHU dan export Neraca Excel.

**Architecture:** Tabel `accounts`, `journals`, `journal_details`, `posting_rules`. Satu fungsi `postJournal(tx, …)` dipanggil di dalam transaksi database tiap alur uang yang sudah ada. Laporan dihitung dari `journal_details`. Backfill menurunkan jurnal dari catatan lama memakai aturan yang sama.

**Tech Stack:** Next.js 16.2.9 (baca `node_modules/next/dist/docs/` sebelum menulis page/route), Prisma 7 + pg adapter, PostgreSQL, exceljs, node:test (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-07-standarisasi-akuntansi-design.md`

## Global Constraints

- Nominal `Prisma.Decimal` (`@db.Decimal(18,2)`), tidak ada float pada penjumlahan jurnal.
- Zona waktu `Asia/Jakarta` untuk batas hari/bulan laporan; `journals.transactionDate` bertipe `DateTime`.
- Jurnal **tidak pernah diubah atau dihapus**; koreksi dengan jurnal balik. Akun yang dipakai jurnal hanya bisa dinonaktifkan.
- Satu transaksi = satu jurnal berbaris banyak; debit = kredit; baris bernilai 0 tidak ditulis.
- Kunci unik jurnal (`sourceType`, `sourceId`); semua `sourceId` jurnal selain MANUAL wajib terisi.
- Dasar pengakuan kas. Bunga diakui per angsuran sebesar `interestComponent` tersimpan; pokok memakai `principalComponent` tersimpan (jangan menghitung ulang).
- Aturan hilang / akun nonaktif / pemetaan kas hilang → transaksi uang ditolak (rollback penuh) dengan pesan jelas, tanpa akun penampung.
- Migrasi skema hanya menambah. Backfill tidak mengubah saldo kas, simpanan, atau pinjaman.
- Daftar bawaan 28 akun (27 dari panduan + `3106 Saldo Awal Modal`). `3105 SHU Tahun Berjalan` dihitung kumulatif sampai tanggal laporan (tanpa tutup buku).
- Ubah akun/aturan/pemetaan kas/saldo awal: `SUPER_ADMIN`, `BENDAHARA`. Lihat jurnal/laporan/export: `SUPER_ADMIN`, `ADMIN_KOPERASI`, `BENDAHARA`, `PENGURUS`, `AUDITOR`, `KETUA_KOPERASI`. Setiap perubahan konfigurasi ditulis ke `audit()`.
- Pola server action proyek: file `"use server"` hanya mengekspor fungsi async; `redirect()` di luar try/catch. Migrasi dibuat dengan `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`; restart dev server setelah `prisma generate`.
- Commit hanya bila pengguna memintanya.

## Review Focus

1. Angsuran awal berisi bunga penuh dan pokok 0 (aturan bunga-dulu) → jurnal tanpa baris pokok bernilai 0; angsuran yang menyeberang terbagi tepat.
2. Angsuran dengan `amount ≠ pokok + bunga` → ditolak, bukan dijurnal miring.
3. Backfill dijalankan dua kali atau terputus di tengah → tanpa jurnal ganda, melanjutkan sisanya.
4. Transaksi pukul 23:30 WIB (tersimpan UTC) masuk hari/bulan yang benar di Neraca dan Arus Kas.
5. Akun dinonaktifkan / aturan dihapus di Pengaturan → pencatatan uang gagal bersih dengan pesan, saldo kas tidak berubah.

---

## Fase 1: Fondasi jurnal

### Task 1: Skema, migrasi, dan data bawaan

**Files:**
- Modify: `prisma/schema.prisma` (model `Account`, `Journal`, `JournalDetail`, `PostingRule`; `CashAccount.accountCode String?`; enum `AccountCategory`, `NormalBalance`, `ReportType`, `CashFlowCategory`)
- Create: `prisma/migrations/<ts>_ledger/migration.sql` (dari `migrate diff`)
- Create: `src/lib/ledger/defaults.ts`, `src/lib/ledger/seed.ts`
- Test: `tests/ledger-defaults.test.ts`

**Interfaces:**
- Produces: `DEFAULT_ACCOUNTS: {code,name,category,normalBalance,reportType}[]` (28 akun); `DEFAULT_RULES: PostingRuleDef[]`; `type PostingRuleDef = { eventType: EventType; cashFlowCategory: CashFlowCategory|null; lines: { side: "DEBIT"|"CREDIT"; account: string /* kode akun atau "KAS" */; amountKey: "total"|"pokok"|"bunga" }[] }`; `type EventType = "PENCAIRAN_PINJAMAN"|"ANGSURAN"|"SETORAN_POKOK"|"SETORAN_WAJIB"|"SETORAN_SUKARELA"|"PENARIKAN_SUKARELA"|"KAS_MANUAL_MASUK"|"KAS_MANUAL_KELUAR"|\`BELANJA_${OperationalExpenseCategory}\``; `DEFAULT_CASH_MAP = { KAS_UMUM_TUNAI: "1101", KAS_UMUM_BANK: "1102" }`; `ensureLedgerSeed(db): Promise<void>` (idempotent upsert akun, aturan, dan `accountCode` kas yang kosong).
- `Journal`: `id, transactionDate, referenceNo @unique, description, sourceType String, sourceId String?, ruleVersion Int, createdAt`, `@@unique([sourceType, sourceId])`. `JournalDetail`: `journalId, accountCode → Account.code, debit, credit (Decimal 18,2 default 0), cashFlowCategory?`.

Aturan bawaan (kunci `total` = nominal penuh): `PENCAIRAN_PINJAMAN` D `1103` / K `KAS` (OPERASI); `ANGSURAN` D `KAS` total / K `1103` pokok / K `4101` bunga (OPERASI); `SETORAN_POKOK` D KAS / K `3101`; `SETORAN_WAJIB` → `3102`; `SETORAN_SUKARELA` → `2101` (semua PENDANAAN); `PENARIKAN_SUKARELA` D `2101` / K KAS (PENDANAAN); `KAS_MANUAL_MASUK` D KAS / K `4201` (OPERASI); `KAS_MANUAL_KELUAR` D `5205` / K KAS (OPERASI); `BELANJA_KESEJAHTERAAN_MANAJER`, `_KESEJAHTERAAN_PEGAWAI`, `_BANTUAN_TRANSPORTASI`, `_HONORARIUM_NARASUMBER`, `_HONORARIUM_SIDANG` D `5201` / K KAS; `BELANJA_MAKAN_MINUM` D `5102` / K KAS (OPERASI).

- [ ] **Step 1: Write failing tests** in `tests/ledger-defaults.test.ts`: `DEFAULT_ACCOUNTS.length === 28`; kode unik 4 digit; `3106` ada; semua `account` pada `DEFAULT_RULES` (selain `"KAS"`) ada di `DEFAULT_ACCOUNTS`; tiap aturan bila diisi nominal contoh (`total=pokok+bunga`) memberi total debit = total kredit; setiap nilai `OperationalExpenseCategory` punya aturan `BELANJA_*`.
- [ ] **Step 2: Run** `npm test` → FAIL (modul belum ada).
- [ ] **Step 3: Implement** `defaults.ts` dan skema Prisma; buat migrasi dengan `migrate diff`, terapkan dengan `prisma migrate deploy`, jalankan `npx prisma generate`.
- [ ] **Step 4: Implement `ensureLedgerSeed(db)`** (upsert per kode/eventType; tidak menimpa nama/aturan yang sudah diedit pengguna, hanya menambah yang belum ada). Panggil dari `prisma/seed.ts`. Test dengan `db` tiruan: dipanggil 2× tidak menambah baris.
- [ ] **Step 5: Run** `npm test && npx tsc --noEmit` → PASS.

### Task 2: Mesin posting

**Files:**
- Create: `src/lib/ledger/post.ts`, `src/lib/ledger/errors.ts`
- Test: `tests/ledger-post.test.ts`

**Interfaces:**
- Consumes: Task 1 (`PostingRuleDef`, model Prisma).
- Produces:
  - `class LedgerError extends Error { code: "RULE_MISSING"|"ACCOUNT_INACTIVE"|"CASH_MAPPING_MISSING"|"UNBALANCED"|"AMOUNT_MISMATCH" }`
  - `buildLines(rule: PostingRuleDef, amounts: {total: Decimal; pokok?: Decimal; bunga?: Decimal}, cashAccountCode: string): JournalLineInput[]` (murni; baris bernilai 0 dibuang; `AMOUNT_MISMATCH` bila `pokok+bunga ≠ total` ketika keduanya diisi; `UNBALANCED` bila debit ≠ kredit; `cashFlowCategory` hanya pada baris akun kas).
  - `postJournal(tx, input: PostInput): Promise<{ journalId: string } | { skipped: true }>` dengan `PostInput = { eventType; sourceType: string; sourceId: string; date: Date; referenceNo: string; description: string; cashAccountId: string; amounts }`. Memuat aturan + akun + `CashAccount.accountCode`, menaikkan `ruleVersion` dibaca dari `posting_rules.version`, mengembalikan `{skipped:true}` bila (`sourceType`,`sourceId`) sudah ada.
  - `reverseJournal(tx, journalId: string, reason: string): Promise<{ journalId: string }>` (debit↔kredit, `sourceType: "KOREKSI"`, `sourceId: "rev:"+journalId`).
  - `ledgerMessage(error: unknown): string | null` (pesan Indonesia untuk UI; `null` bila bukan `LedgerError`).

- [ ] **Step 1: Write failing tests** (`buildLines`): angsuran total 900.000 / pokok 0 / bunga 900.000 → 2 baris (D kas, K 4101) tanpa baris `1103`; total 900.000 / pokok 600.000 / bunga 300.000 → 3 baris seimbang; `pokok+bunga ≠ total` → `AMOUNT_MISMATCH`; baris kas membawa `cashFlowCategory: "OPERASI"`.
- [ ] **Step 2: Write failing tests** (`postJournal` dengan `tx` tiruan): aturan hilang → `RULE_MISSING`; akun nonaktif → `ACCOUNT_INACTIVE`; kas tanpa `accountCode` → `CASH_MAPPING_MISSING`; panggilan kedua dengan sourceId sama → `{skipped:true}` dan `journal.create` tidak dipanggil lagi; `ledgerMessage` mengembalikan teks tak kosong untuk tiap kode.
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Implement** `buildLines`, `postJournal`, `reverseJournal`, `ledgerMessage` sesuai signature. Pembulatan: gunakan `Decimal.equals` untuk perbandingan.
- [ ] **Step 5: Run** `npm test` → PASS.

### Task 3: Hubungkan alur pinjaman

**Files:**
- Modify: `src/app/pinjaman/actions.ts` (pencairan: ganti `bookkeepingEntry.create` dengan `postJournal`), `src/app/pinjaman/pembayaran/actions.ts` (dua tempat angsuran: tunggal dan massal/`createLoanInstallmentPayments`), `src/lib/loanRebalance.ts` (`applyRebalance`)
- Test: `tests/ledger-loans.test.ts`

**Interfaces:**
- Consumes: `postJournal`, `LedgerError`, `ledgerMessage`. Pencairan: `eventType "PENCAIRAN_PINJAMAN"`, `sourceType "PINJAMAN"`, `sourceId loan.id`, total `principalAmount`. Angsuran: `eventType "ANGSURAN"`, `sourceType "ANGSURAN"`, `sourceId payment.id`, amounts dari `row.amount/principalComponent/interestComponent`, tanggal `row.paymentDate`.
- Produces: `rebalanceCorrection(change): {cash: Decimal; pokok: Decimal; bunga: Decimal}` murni di `loanRebalance.ts`: selisih nilai baru − lama per komponen; `applyRebalance` memanggil `postJournal` sebagai `sourceType "KOREKSI"`, `sourceId \`reb:${paymentId}:${Date.now()}\`` hanya bila selisih ≠ 0 (selisih negatif ditulis sebagai jurnal dengan sisi terbalik via `reverse` bagian terkait; tentukan satu bentuk: baris dengan debit/kredit tertukar).

- [ ] **Step 1: Write failing tests** dengan `tx` tiruan: `rebalanceCorrection` untuk perubahan pokok 600.000→0 dan bunga 300.000→900.000 menghasilkan selisih pokok −600.000, bunga +600.000, kas 0; selisih nol → tidak ada jurnal.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** penggantian di tiga file. Di tiap `catch`, `LedgerError` ditangani lewat pola error yang sudah dipakai file itu (`DisbursementError` / `PaymentConflict`) dengan pesan `ledgerMessage(error)`; transaksi database tetap rollback penuh.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit` → PASS. Verifikasi manual di dev: catat satu angsuran → satu jurnal seimbang pada `journals`.

### Task 4: Hubungkan alur simpanan

**Files:**
- Modify: `src/app/simpanan/actions.ts` (setoran/penarikan tunggal; `createBulkMandatorySavings`; `createBulkPrincipalSavings` via lib), `src/lib/principalSavings.ts` (`recordPrincipalSavings`: ganti `bookkeepingEntry.createMany` dengan `postJournal` per anggota), `src/app/simpanan/sukarela/penarikan/actions.ts`
- Test: `tests/ledger-savings.test.ts`

**Interfaces:**
- Consumes: Task 2. `eventType` mengikuti `SavingsType` (`SETORAN_POKOK|WAJIB|SUKARELA`, penarikan → `PENARIKAN_SUKARELA`); `sourceType "SIMPANAN"`, `sourceId` = `SavingsTransaction.id`; massal memposting satu jurnal per `SavingsTransaction`.
- Produces: `savingsEventType(type: SavingsType, tx: SavingsTransactionType): EventType` murni di `src/lib/ledger/events.ts`.

- [ ] **Step 1: Write failing tests**: `savingsEventType("POKOK","SETORAN") === "SETORAN_POKOK"`, `("SUKARELA","PENARIKAN") === "PENARIKAN_SUKARELA"`, `("WAJIB","PENARIKAN")` melempar (tidak didukung); `recordPrincipalSavings` dengan `tx` tiruan memanggil `postJournal` sekali per anggota.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** perubahan; `createMany` simpanan harus mengembalikan id (ganti ke `create` berurutan atau `createManyAndReturn` bila tersedia di Prisma 7).
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit` → PASS.

### Task 5: Hubungkan belanja operasional dan kas manual; hentikan `bookkeeping_entries`

**Files:**
- Modify: `src/app/akuntansi/actions.ts` (`createOperationalExpense`, `createCashTransaction`)
- Test: `tests/ledger-expenses.test.ts`

**Interfaces:**
- Consumes: Task 2. Belanja: `eventType \`BELANJA_${category}\``, `sourceType "BELANJA"`, `sourceId expense.id`. Kas manual: `KAS_MANUAL_MASUK|KELUAR`, `sourceType "KAS_MANUAL"`, `sourceId cashTransaction.id`.
- Produces: `expenseEventType(category): EventType`.

- [ ] **Step 1: Write failing test**: `expenseEventType("MAKAN_MINUM") === "BELANJA_MAKAN_MINUM"`; semua enum kategori memetakan ke aturan yang ada pada `DEFAULT_RULES`.
- [ ] **Step 2: Run** → FAIL; **Step 3: Implement**; setelah ini tidak ada pemanggil `bookkeepingEntry.create` yang tersisa (`grep -rn "bookkeepingEntry.create" src` kosong). Tabel `bookkeeping_entries` tetap ada.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit` → PASS.

### Task 6: Pengaturan Akuntansi dan Jurnal

**Files:**
- Create: `src/app/pengaturan/akuntansi/page.tsx`, `src/app/pengaturan/akuntansi/actions.ts`, `src/app/akuntansi/jurnal/page.tsx`
- Modify: `src/components/layout/AppSidebar.tsx` (menu "Akuntansi" di Pengaturan; "Jurnal" di Akuntansi), `src/lib/audit.ts` (`ACCOUNTING_CONFIG` action)
- Test: `tests/ledger-settings.test.ts`

**Interfaces:**
- Produces (di `actions.ts`, semua async, peran `SUPER_ADMIN|BENDAHARA`): `saveAccount(formData)` (tambah/ubah nama; kode tidak bisa diubah), `setAccountActive(id, active)`, `saveRule(formData)` (ganti akun pada baris aturan; menaikkan `posting_rules.version`), `saveCashMapping(formData)`.
- Produces (murni, `src/lib/ledger/config.ts`): `canDeactivate(code, rules): { ok: boolean; reason?: string }` (false bila dipakai aturan aktif); `validateRule(def, accounts): string[]` (daftar masalah: akun tak ada/nonaktif, debit≠kredit untuk nominal contoh).

- [ ] **Step 1: Write failing tests**: `canDeactivate("1103", DEFAULT_RULES)` → `ok:false`; akun yang tidak dipakai aturan → `ok:true`; `validateRule` pada aturan yang menunjuk akun nonaktif mengembalikan satu masalah.
- [ ] **Step 2: Run** → FAIL; **Step 3: Implement** halaman (gaya sama dengan `pengaturan/pinjaman`) dan halaman Jurnal (daftar paginasi 25/halaman dengan `lib/listing`, kolom tanggal, referensi, akun, debit, kredit, sumber); semua perubahan memanggil `audit()`.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit`; buka halaman di dev server dan pastikan peran non-bendahara hanya bisa melihat.

---

## Fase 2: Backfill dan saldo awal

### Task 7: Perencana backfill

**Files:**
- Create: `src/lib/ledger/backfill.ts`
- Test: `tests/ledger-backfill.test.ts`

**Interfaces:**
- Produces:
  - `planBackfill(db): Promise<BackfillPlan>` dengan `BackfillPlan = { journals: PostInput[]; skippedExisting: number; unmappedCash: string[]; totals: { debit: Decimal; credit: Decimal } }`. Hanya membaca.
  - `applyBackfill(tx, plan): Promise<{ written: number }>` memakai `postJournal` (idempoten).
- Aturan klasifikasi: sumber **nyata** bila ada baris `cash_transactions` dengan referensi yang sesuai (`KAS-PENCAIRAN-<loanNumber>`, `KAS-POKOK-<receipt>`/`KAS-BUNGA-<receipt>`, `KAS-<receipt>` untuk simpanan); selain itu **migrasi** dan masuk perhitungan saldo awal, bukan jurnal. Belanja dan kas manual selalu nyata.

- [ ] **Step 1: Write failing tests** dengan `db` tiruan: pinjaman dengan baris `KAS-PENCAIRAN-…` → satu `PostInput PENCAIRAN_PINJAMAN` tanggal `disbursedAt`; pinjaman tanpa baris itu → tidak menghasilkan jurnal; angsuran `MIG-…` → tidak ada jurnal, angsuran nyata → `ANGSURAN` dengan komponen tersimpan; simpanan `SLD-…` tanpa baris kas → dilewati; rekening kas tanpa `accountCode` → tercatat di `unmappedCash`; rencana yang sudah punya jurnal (`sourceType`+`sourceId` ada) → dihitung di `skippedExisting`.
- [ ] **Step 2: Run** → FAIL; **Step 3: Implement** (baca per sumber dengan paginasi/`take` agar tidak memuat semuanya sekaligus bila data besar).
- [ ] **Step 4: Run** `npm test` → PASS.

### Task 8: Saldo awal

**Files:**
- Create: `src/lib/ledger/openingBalance.ts`, `src/app/pengaturan/akuntansi/saldo-awal/page.tsx`, `src/app/pengaturan/akuntansi/saldo-awal/actions.ts`
- Test: `tests/ledger-opening.test.ts`

**Interfaces:**
- Produces: `computeOpening(db, manual: {accountCode: string; amount: Decimal}[]): Promise<OpeningPreview>` dengan `OpeningPreview = { date: Date; lines: JournalLineInput[]; autoPiutang: Decimal; autoSimpanan: {POKOK,WAJIB,SUKARELA: Decimal}; plug: Decimal }`. Piutang awal = Σ(`principalAmount` − Σ`principalComponent` angsuran `MIG-`) untuk pinjaman tanpa baris pencairan; simpanan awal = Σ setoran tanpa baris kas per jenis; `date` = hari sebelum transaksi kas tertua (awal hari Asia/Jakarta); `plug` masuk `3106`.
- `postOpening(tx, preview, n): Promise<{journalId}>` memakai `sourceType "SALDO_AWAL"`, `sourceId \`opening-${n}\``; `voidOpening(tx, journalId)` memakai `reverseJournal`.
- Layar: input per rekening kas, `1201` inventaris, dan akun lain bebas; pratinjau menampilkan angka otomatis dan selisih; tombol Posting dan Batalkan (jurnal balik, lalu bisa posting ulang dengan n berikutnya).

- [ ] **Step 1: Write failing tests**: pinjaman migrasi 12.000.000 dengan dua angsuran `MIG-` berpokok 1.000.000 → piutang awal 10.000.000; pinjaman bercairan nyata tidak ikut; simpanan `SLD-` 5.000.000 → kredit `2101`; kas awal manual 6.300.000 pada `1101` + piutang 5.000.000 + inventaris 4.000.000 vs simpanan pokok 10.000.000 + sukarela 5.000.000 → `plug` = 300.000 (kredit `3106`); lines seimbang.
- [ ] **Step 2: Run** → FAIL; **Step 3: Implement** lib lalu layar.
- [ ] **Step 4: Run** `npm test && npx tsc --noEmit` → PASS.

### Task 9: Skrip backfill

**Files:**
- Create: `scripts/backfill-ledger.ts`, `docs/ledger-backfill.md` (langkah operasional)

**Interfaces:**
- Consumes: `planBackfill`, `applyBackfill`. CLI: `npx tsx scripts/backfill-ledger.ts` (simulasi, bawaan; mencetak jumlah jurnal, total debit/kredit, saldo per akun, `unmappedCash`, status saldo awal) dan `--tulis` (menulis; menolak bila ada `unmappedCash`, bila total debit ≠ kredit, atau bila belum ada jurnal `SALDO_AWAL`).
- [ ] **Step 1:** Implement skrip; `--tulis` memproses per batch 200 jurnal dalam transaksi tersendiri sehingga terputus di tengah bisa dilanjutkan (idempoten).
- [ ] **Step 2:** Uji pada database lokal (dump production hasil `deploy/restore-test.sh`): simulasi lalu `--tulis` lalu `--tulis` lagi (kedua kali menulis 0). Catat hasil di `docs/ledger-backfill.md` bersama urutan produksi: backup → rilis kode → simulasi → isi Saldo Awal → `--tulis`.

---

## Fase 3: Laporan

### Task 10: Pustaka laporan

**Files:**
- Create: `src/lib/ledger/reports.ts`, `src/lib/ledger/period.ts`
- Test: `tests/ledger-reports.test.ts`

**Interfaces:**
- Produces: `jakartaDayEnd(date: string /* YYYY-MM-DD */): Date`, `jakartaDayStart(date: string): Date`; murni `summarizeBalances(rows: {accountCode; debit; credit; date}[], accounts, asOf: Date): Record<string, Decimal>`; `buildBalanceSheet(balances, accounts): BalanceSheet` dengan `{ aset: Line[]; kewajiban: Line[]; ekuitas: Line[]; shu: Decimal; totalAset; totalKewajibanEkuitas; seimbang: boolean; selisih: Decimal }`; `buildCashFlow(rows, {from, to}): CashFlow` dengan `{ operasi, investasi, pendanaan, kenaikan, saldoAwal, saldoAkhir }`; `crossCheck(sheet, cashFlow): { ok: boolean; selisih: Decimal }`; pemuat DB `loadBalanceSheet(db, asOf)` dan `loadCashFlow(db, from, to)`.
- [ ] **Step 1: Write failing tests** memakai contoh panduan Januari (5 transaksi): Neraca per 31 Jan memberi Kas 6.300.000, Piutang 5.000.000, Inventaris 4.000.000, total aset 15.300.000; kewajiban 5.000.000; ekuitas 10.000.000 + SHU 300.000; `seimbang === true`. Arus kas: operasi −4.700.000, investasi −4.000.000, pendanaan 15.000.000, kenaikan 6.300.000, saldo akhir 6.300.000; `crossCheck.ok === true`.
- [ ] **Step 2:** Tes batas hari: baris bertanggal `2027-01-31T17:30:00Z` (= 00:30 WIB 1 Feb) tidak masuk Neraca per `2027-01-31` tetapi masuk per `2027-02-01`; baris `2027-01-31T16:30:00Z` (23:30 WIB) masuk per 31 Jan.
- [ ] **Step 3:** Tes ketidakseimbangan: jurnal saldo awal belum diposting → `seimbang:false` dengan `selisih` ≠ 0 (tidak disembunyikan).
- [ ] **Step 4: Run** → FAIL; **Step 5: Implement**; **Step 6: Run** `npm test` → PASS.

### Task 11: Halaman Neraca dan Laporan Arus Kas

**Files:**
- Create: `src/app/akuntansi/neraca/page.tsx`, `src/app/akuntansi/laporan-arus-kas/page.tsx`
- Modify: `src/components/layout/AppSidebar.tsx`

**Interfaces:**
- Consumes: Task 10. Parameter `?tanggal=YYYY-MM-DD` (Neraca) dan `?dari=&sampai=` (Arus Kas); bawaan hari ini (Asia/Jakarta). Tampilan mengikuti ilustrasi panduan (dua kolom Neraca; tiga bagian Arus Kas). Spanduk peringatan bila `seimbang` salah atau saldo awal belum diposting, memuat nilai selisih. Akses sesuai peran lihat di Global Constraints.
- [ ] **Step 1:** Implement halaman (server component, tanpa state klien).
- [ ] **Step 2:** `npx tsc --noEmit && npm run lint`; periksa di browser: Neraca dan Arus Kas pada data lokal hasil backfill, kas akhir sama.

---

## Fase 4: Export Neraca

### Task 12: Export Excel

**Files:**
- Create: `src/lib/ledger/exportNeraca.ts`, `src/app/akuntansi/neraca/export/route.ts`
- Modify: `src/app/akuntansi/neraca/page.tsx` (tombol "Unduh Excel")
- Test: `tests/ledger-export.test.ts`

**Interfaces:**
- Produces: `buildNeracaWorkbook(sheet: BalanceSheet, meta: { koperasi: string; tanggal: string }): Promise<Buffer>` (satu lembar; judul "NERACA KOPERASI (UNIT SIMPAN PINJAM)", "Per <tanggal>", dua blok Aset dan Kewajiban & Ekuitas seperti panduan, kolom nominal bertipe angka berformat `#,##0`, baris TOTAL; bila `!seimbang`, baris peringatan merah dengan selisih). Route `GET /akuntansi/neraca/export?tanggal=` memeriksa sesi dan peran, mengembalikan `.xlsx` dengan `Content-Disposition`, dan menulis `audit()`.
- [ ] **Step 1: Write failing test**: bangun workbook dari contoh Januari, baca balik dengan `exceljs`, sel "TOTAL ASET" bernilai 15300000 (angka, bukan teks) dan total kanan sama; pada data tak seimbang ada baris peringatan.
- [ ] **Step 2: Run** → FAIL; **Step 3: Implement**; **Step 4: Run** `npm test && npx tsc --noEmit` → PASS; unduh sekali dari dev server dan buka di Excel.

---

## Self-review

- **Cakupan spec:** COA 28 akun + diedit (T1, T6); posting + aturan (T2); semua alur uang (T3–T5); jurnal tak berubah/koreksi (T2 `reverseJournal`, T8); backfill + simulasi + idempoten (T7, T9); saldo awal + `3106` + peringatan (T8, T11); Neraca/Arus Kas/SHU + cross-check (T10–T11); export Excel (T12); peran dan audit (T6, T11–T12). PDF dan jurnal manual umum di luar cakupan sesuai spec.
- **Keputusan di rencana ini yang tidak ada eksplisit di spec:** pemetaan awal `BELANJA_MAKAN_MINUM → 5102`, kategori lain → `5201`; kas manual masuk → `4201`, keluar → `5205` (semuanya bisa diedit di Pengaturan); skrip backfill menolak menulis tanpa saldo awal; saldo awal bisa dibatalkan lewat jurnal balik lalu diposting ulang.
