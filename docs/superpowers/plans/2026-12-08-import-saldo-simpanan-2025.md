# Import Saldo Simpanan 2025 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (eksekusi inline, native). Steps use checkbox (`- [ ]`) syntax. **Jangan commit** kecuali user meminta (tidak ada langkah commit di plan ini).

**Goal:** Menu `/simpanan/impor` yang membaca Excel saldo simpanan wajib + sukarela per 31 Des 2025 (kunci NIP), menampilkan pratinjau selisih per anggota, lalu menyimpan selisih positif sebagai transaksi migrasi tanpa kas.

**Architecture:** Logika murni di `src/lib/saldoImport/` (`parse.ts`, `compute.ts`), I/O saldo di `load.ts`, satu server action `importSaldo` dengan `intent` = `preview` | `save` (file diunggah ulang di kedua langkah; server selalu menghitung ulang). Pola UI mengikuti `MemberImport` / `anggota/import-actions.ts`.

**Tech Stack:** Next.js 16 (baca `node_modules/next/dist/docs/` bila ragu API), Prisma 7, exceljs, zod, node:test (`npm test`).

**Spec:** `docs/superpowers/specs/2026-12-08-import-saldo-simpanan-2025-design.md`

## Global Constraints

- Hanya jenis `WAJIB` dan `SUKARELA`; `POKOK` dan data 2026 tidak disentuh.
- `selisih = saldo Excel − (Σ SETORAN − Σ PENARIKAN)` dengan `transactionDate < 2025-12-31T17:00:00.000Z` (akhir 31 Des 2025 WIB), per anggota per jenis.
- Selisih > 0: satu `SavingsTransaction` SETORAN, `periodKey` null, tanpa baris kas/jurnal, `transactionDate` = `2025-12-31T05:00:00.000Z` (12:00 WIB), `receiptNumber` = `WJB-IMP2025-<memberNumber>` (wajib) / `SLD-IMP2025-<memberNumber>` (sukarela), `createdById` = user sesi, note `Saldo per 31 Des 2025 (impor Excel)`.
- Selisih < 0: ditandai "perlu dicek", tidak ditulis. Selisih 0: dilewati.
- Kunci pencocokan = `Member.employeeNumber` sebagai teks (18 digit; jangan lewat Number). Hanya worksheet pertama.
- Role: `SUPER_ADMIN`, `ADMIN_KOPERASI`, `BENDAHARA` (sama dengan `anggota/saving-actions.ts`). "use server" hanya mengekspor fungsi async. Jangan `redirect()` di dalam try/catch. Audit aksi baru `SALDO_IMPORT`.
- Batas file 2 MB, maks 1000 baris data.
- UI Bahasa Indonesia; komponen dari `src/components/ui`.

## Review Focus

- NIP di sel bertipe angka (presisi hilang) atau berspasi → ditolak/dirapikan, tidak salah cocok.
- Unggah file yang sama dua kali → run kedua nol penulisan.
- Saldo aplikasi 2026 sudah ada → tidak ikut dihitung sebagai saldo 2025.
- Selisih positif tapi `receiptNumber` impor sudah ada (Excel direvisi lebih besar) → tidak crash, dilaporkan.
- Excel salah format (header berbeda, nilai teks/negatif/kosong) → pesan jelas, tidak ada penulisan sebagian.

---

### Task 1: Parser Excel

**Files:**
- Create: `src/lib/saldoImport/parse.ts`
- Test: `tests/saldo-import.test.ts`

**Interfaces:**
- Produces:
  - `type SaldoRow = { line: number; name: string; nip: string; wajib: number; sukarela: number }`
  - `type ParseResult = { rows: SaldoRow[]; errors: string[] }`
  - `parseSaldoWorkbook(buffer: ArrayBuffer | Buffer): Promise<ParseResult>`

- [ ] **Step 1: Tulis tes (buat workbook dengan ExcelJS di memori, seperti `tests/tagihan.test.ts`)**. Kasus: (a) header `Nama | NIP | JUMLAH SIMPANANWAJIB S/D DESEMBER 2025 | SIMPANAN SUKARELA S/D 2025` + 2 baris → `rows` terisi, `errors` kosong, NIP `"198504122012121004"` utuh; (b) NIP bertipe angka → error mengandung `"NIP"` dan nomor baris, baris itu tidak masuk `rows`; (c) NIP berspasi `" 1985 0412 "` dirapikan jadi tanpa spasi; (d) header salah → `errors[0]` menyebut kolom yang hilang, `rows` kosong; (e) nilai teks `"abc"` / negatif → error per baris; sel kosong = 0; (f) baris kosong dilewati; (g) NIP kembar dalam file → baris kedua error `"NIP ganda"`; (h) > 1000 baris data → error tunggal.
- [ ] **Step 2: Jalankan** `npm test -- --test-name-pattern="parseSaldoWorkbook"` (atau `node --import tsx --test tests/saldo-import.test.ts`); harapan FAIL (modul belum ada).
- [ ] **Step 3: Implement `parseSaldoWorkbook`** di `parse.ts`. Header dikenali dari isi sel baris 1 (case-insensitive: berisi `NIP`, `WAJIB`, `SUKARELA`, `NAMA`), bukan posisi tetap. Sel string/richText/`result` dirapikan ke teks; angka dibulatkan 2 desimal.
- [ ] **Step 4: Jalankan tes** → PASS.

### Task 2: Perhitungan selisih

**Files:**
- Create: `src/lib/saldoImport/compute.ts`
- Test: `tests/saldo-import.test.ts`

**Interfaces:**
- Consumes: `SaldoRow` (Task 1).
- Produces:
  - `export const CUTOFF = new Date("2025-12-31T17:00:00.000Z")`, `export const IMPORT_DATE = new Date("2025-12-31T05:00:00.000Z")`
  - `type MemberRef = { id: string; memberNumber: string; employeeNumber: string | null; name: string; isActive: boolean }`
  - `type Balances = Map<string, { wajib: number; sukarela: number }>` (kunci = memberId; saldo ≤ cutoff, net)
  - `type TypeDelta = { excel: number; existing: number; delta: number; action: "TAMBAH" | "SAMA" | "CEK" }`
  - `type PlanRow = { line: number; name: string; nip: string; member: MemberRef | null; status: "SIAP" | "SAMA" | "CEK" | "NIP_TIDAK_ADA"; wajib: TypeDelta | null; sukarela: TypeDelta | null; receiptNumbers: { wajib: string; sukarela: string } | null }`
  - `planSaldoImport(rows: SaldoRow[], members: MemberRef[], balances: Balances): PlanRow[]`
  - `summarizePlan(plan: PlanRow[]): { siap: number; sama: number; cek: number; tidakAda: number; totalWajib: number; totalSukarela: number }` (total = Σ delta TAMBAH)

- [ ] **Step 1: Tulis tes**: Excel wajib 10_000_000, aplikasi 4_000_000 → delta 6_000_000 `TAMBAH`; sama → `SAMA` dan status `SAMA` bila kedua jenis sama; aplikasi 12_000_000 → delta −2_000_000 `CEK`, status `CEK`; jenis positif dan jenis lain negatif → status `CEK` tapi jenis positif tetap `TAMBAH`; NIP tak dikenal → `NIP_TIDAK_ADA`, `member` null; anggota tanpa entri `balances` → existing 0; selisih pecahan `0.1+0.2` tidak menghasilkan `0.30000000000000004` (dibulatkan 2 desimal); `receiptNumbers.wajib === "WJB-IMP2025-PM-034"`.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implement** `planSaldoImport` dan `summarizePlan`. Bulatkan `delta` ke 2 desimal. Status baris = `CEK` jika ada jenis `CEK`; `SIAP` jika ada `TAMBAH` dan tidak ada `CEK`... *(catatan: jenis `TAMBAH` pada baris berstatus `CEK` tetap ditulis saat simpan)*; `SAMA` jika semua nol.
- [ ] **Step 4: Jalankan** → PASS.

### Task 3: Loader saldo + tulis transaksi

**Files:**
- Create: `src/lib/saldoImport/db.ts`
- Test: `tests/saldo-import.test.ts` (dengan db palsu seperti pola `tests/tagihan.test.ts` / `ledger-*.test.ts`; cek cara mereka menyuntik `db`)

**Interfaces:**
- Consumes: `CUTOFF`, `IMPORT_DATE`, `MemberRef`, `Balances`, `PlanRow` (Task 2).
- Produces:
  - `loadMembersByNip(db, nips: string[]): Promise<MemberRef[]>`
  - `loadBalances(db, memberIds: string[]): Promise<Balances>` (Σ SETORAN − Σ PENARIKAN, WAJIB/SUKARELA, `transactionDate < CUTOFF`; gunakan `groupBy` Prisma)
  - `writePlan(db, plan: PlanRow[], userId: string): Promise<{ created: number; skippedExisting: string[] }>` — satu `$transaction`; `createMany` dengan `skipDuplicates: true` pada `receiptNumber`; `skippedExisting` = nomor bukti yang sudah ada (dihitung dengan membandingkan jumlah yang diminta vs dibuat / cek lebih dulu), hanya jenis `TAMBAH`.

- [ ] **Step 1: Tulis tes** dengan db palsu: `writePlan` hanya menulis jenis `TAMBAH` (satu baris `CEK` negatif tidak ditulis), field persis sesuai Global Constraints (`periodKey` null, `transactionDate` = `IMPORT_DATE`, `savingsType`, `transactionType: "SETORAN"`, `createdById`); run kedua dengan plan yang sama (receipt sudah ada) → `created` 0 dan `skippedExisting` berisi nomor itu; `loadBalances` mengabaikan transaksi bertanggal ≥ CUTOFF (data 2026) dan mengurangi PENARIKAN.
- [ ] **Step 2: Jalankan** → FAIL.
- [ ] **Step 3: Implement** ketiganya. Amount ditulis sebagai `Prisma.Decimal`.
- [ ] **Step 4: Jalankan** → PASS.

### Task 4: Server action, halaman, menu, audit

**Files:**
- Create: `src/app/simpanan/impor/actions.ts`, `src/app/simpanan/impor/page.tsx`, `src/app/simpanan/impor/loading.tsx`, `src/components/savings/SaldoImportForm.tsx`
- Modify: `src/lib/audit.ts` (tambah `SALDO_IMPORT: "Impor saldo simpanan 2025 (Excel)"`), `src/components/layout/AppSidebar.tsx` (item `Impor Saldo 2025` → `/simpanan/impor` di grup Simpanan)

**Interfaces:**
- Consumes: Task 1–3.
- Produces: `importSaldo(prev: ImportSaldoState, formData: FormData): Promise<ImportSaldoState>` dengan `type ImportSaldoState = { message?: string; error?: string; plan?: PlanRow[]; summary?: ReturnType<typeof summarizePlan>; saved?: { created: number; skipped: string[] } }`. `formData`: `file`, `intent` (`"preview"` | `"save"`).

- [ ] **Step 1: Implement `importSaldo`**: cek sesi + role → file wajib `.xlsx` ≤ 2 MB → `parseSaldoWorkbook` (jika `errors` tidak kosong: kembalikan `error`, tidak menulis apa pun) → muat anggota + saldo → `planSaldoImport`. `intent=preview` mengembalikan `plan` + `summary`. `intent=save` memanggil `writePlan`, lalu `audit({ action: "SALDO_IMPORT", entity: "SavingsTransaction", summary: "<n> transaksi, wajib Rp.., sukarela Rp.." })` dan `revalidatePath("/simpanan")`; kembalikan `saved`. Tangkap error DB → `logError("saldo-import", e)` + pesan umum.
- [ ] **Step 2: Implement halaman + form**: guard sesi/role seperti `src/app/tagihan/page.tsx`; form dengan dua tombol submit (`name="intent"` `value="preview"` / `"save"`, tombol Simpan aktif hanya setelah ada pratinjau dengan `summary.siap > 0` dan file yang sama masih terpilih); tabel pratinjau (No, Nama, NIP, Wajib: Excel/Aplikasi/Selisih, Sukarela: sama, Status) dengan ringkasan di atas; baris `CEK` dan `NIP_TIDAK_ADA` diberi ikon + teks, bukan warna saja. Loading skeleton memakai `PageSkeleton`.
- [ ] **Step 3: Tambah audit + sidebar** sesuai Files.
- [ ] **Step 4: Verifikasi statis**: `npx tsc --noEmit`, `npm run lint` (hanya 2 warning lama `AdminDashboard`), `npm test` (semua lulus, termasuk `proxy-matcher` karena `/simpanan/:path*` sudah di matcher).
- [ ] **Step 5: Verifikasi di browser** (preview dev server): login sebagai BENDAHARA, `/prajamakmur/simpanan/impor`, unggah `C:\Users\Rapip\Downloads\simpanan_2025_dengan_NIP.xlsx`, tekan Pratinjau → 137 baris, ringkasan sesuai (Σ Excel wajib 1.449.750.000, sukarela 54.167.564). **Jangan tekan Simpan di database yang bukan salinan uji** tanpa konfirmasi user. Cek konsol tanpa error.
