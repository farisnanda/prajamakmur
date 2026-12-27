# Konvensi Frontend

Stack: Next.js 16 (App Router, `basePath=/prajamakmur`), Tailwind v4, shadcn/ui
(gaya *new-york*, tanpa Radix; lihat catatan di bawah), `lucide-react`.

Tujuan struktur ini: **merombak tampilan cukup dengan mengubah token atau satu
komponen**, bukan menyentuh puluhan halaman.

## 1. Design token — `src/app/globals.css`

Semua warna, radius, bayangan, lebar sidebar, dan font ada di sini.

| Lapisan | Tempat | Contoh |
| --- | --- | --- |
| Palet merek | `@theme { --color-blue-*, --color-slate-50 }` | ganti skala biru = ganti seluruh aksen |
| Token semantik | `:root { --primary, --muted-foreground, --border, --ring, --success-soft, ... }` | nama standar shadcn + status |
| Pemetaan Tailwind | `@theme inline { --color-primary: var(--primary) ... }` | membuat `bg-primary`, `text-muted-foreground`, ... |
| Bentuk | `--radius-card`, `--shadow-sm`, `--shadow-md` | `rounded-card` |
| Tata letak | `--sidebar-width` → `ml-sidebar`, `left-sidebar`, `w-sidebar` | |

Aturan: komponen di `components/ui` hanya memakai token semantik. Halaman
boleh memakai palet `slate-*`/`blue-*` (nilainya tetap dari token), tetapi
untuk warna fungsional pakai token (`text-muted-foreground`, `border-border`,
`bg-card`, `bg-primary`, `bg-danger-soft`, ...).

Catatan cascade: aturan dasar (`body`, `h1–h3`, fokus) sengaja **di luar**
`@layer` agar menang atas utilitas, sama seperti sebelum refactor. CSS
landing ada di `src/styles/landing.css` (semua di bawah `.landing-page`).

## 2. Util

`src/lib/utils.ts` → `cn(...)` = `clsx` + `tailwind-merge`. Selalu gabungkan
className dengan `cn` agar override (`className="h-9"`) menang atas default.
Varian dibuat dengan `cva`.

## 3. Primitif — `src/components/ui/`

| File | Isi |
| --- | --- |
| `button.tsx` | `Button` (variant: default, dark, soft, outline, success, warning, destructive, ghost, link; size: default, sm, lg, icon, bare) dan `buttonVariants()` untuk `<Link>` bergaya tombol. Default `type="submit"` seperti `<button>` native. |
| `input.tsx` | `Input` + `fieldVariants` (size: default h-12 / compact h-11 / dense h-9; surface: muted / plain) |
| `select.tsx`, `textarea.tsx` | memakai `fieldVariants` yang sama. `Select` **native** (form memakai server action + `FormData`). |
| `label.tsx` | `Label` |
| `card.tsx` | `Card` (padding: default / compact / none; bordered), `CardHeader`, `CardTitle`, `CardDescription` |
| `table.tsx` | `Table`, `TableHeader`, `TableBody`, `TableFooter`, `TableRow`, `TableHead`, `TableCell` |
| `badge.tsx` | `Badge` (default, neutral, success, warning, danger) |
| `alert.tsx` | `Alert` (error, success, warning, info) — `role="alert"` untuk error |
| `modal.tsx` | `Modal` + `ModalBody` — popup |
| `MoneyInput.tsx` | input nominal + pratinjau rupiah |

Tabel: gaya header, hover baris, kolom angka tabular ada di komponen. Jangan
tambah `px-*/py-*/border-*` pada `TableCell`/`TableHead` kecuali perlu (dulu
CSS global `main table` mengabaikannya). Baris `<th scope="row">` di dalam
`tbody` (laporan Neraca/Arus Kas) memakai `<th>` biasa, bukan `TableHead`.

**Mengapa `Modal` bukan Radix `Dialog`?** `FinancialTransactionGuard`
menampilkan konfirmasi di atas popup form transaksi. Lapisan modal Radix
memblokir klik di luar pohonnya dan akan membuat konfirmasi tak bisa diklik.
`Modal` menutup dengan Esc dan tombol X, memakai `role="dialog"`/`aria-modal`.

## 4. Komponen bersama — `src/components/shared/`

| Komponen | Pakai untuk |
| --- | --- |
| `PageMain` | pembungkus konten halaman terautentikasi (ruang Topbar + sidebar). `printable` untuk laporan cetak. Dipasang setelah `<AppSidebar/>` + `<Topbar/>`. |
| `StatCard` | kartu ringkasan angka (`icon`, `tone`, `highlight`, `valueClassName`) |
| `FormField` | label + kontrol + `hint` + `error`. Letakkan `Input/Select/Textarea` di dalamnya **tanpa** `mt-2`. |
| `DescriptionItem` | pasangan `dt/dd` di dalam `<dl>` |
| `TableEmpty` | baris "belum ada data" (`colSpan`) |
| `ListFilters`, `Pagination` | filter + paginasi daftar (sudah ada) |

Pola halaman di bawah `src/app/(app)/` (`<AppSidebar />` dipasang otomatis oleh `src/app/(app)/layout.tsx`):

```tsx
<>
  <Topbar user={s.user} title="…" subtitle="…" />
  <PageMain>
    {error && <Alert variant="error" className="mb-5">…</Alert>}
    <Card className="mt-6">
      <CardTitle>Judul</CardTitle>
      <CardDescription>Keterangan</CardDescription>
      …
    </Card>
  </PageMain>
</>
```

## 5. Aturan proyek yang tetap berlaku

- `basePath` diatur lewat `src/lib/basePath.ts` (bawaan `/prajamakmur`, dapat diubah melalui `NEXT_PUBLIC_BASE_PATH`): `<Link href>` dan `formAction` memakai path tanpa prefix; untuk `<a href>` / `fetch` / `signOut`, gunakan `withBasePath(...)`.
- File `"use server"` hanya mengekspor fungsi async; jangan `redirect()` di
  dalam `try/catch`.
- Format mata uang dan tanggal memakai helper bersama di `src/lib/format.ts`; otorisasi halaman/aksi memakai `requirePageSession` / `requireActionSession` / `getAuthorizedSession` di `src/lib/auth.ts`.

## 6. Format

`npm run format` memformat `src/**/*.{ts,tsx}`, `tests/**/*.ts`, dan `scripts/**/*.ts` dengan Prettier +
`prettier-plugin-tailwindcss` (urutan class kanonik; mengenali `cn`, `cva`,
`buttonVariants`). Konfigurasi di `.prettierrc.json`.

## 7. Menambah komponen shadcn baru

`components.json` sudah ada (alias `@/components`, `@/lib/utils`, ikon lucide).
`npx shadcn@latest add <nama>` akan menaruh file di `src/components/ui`.
Periksa hasilnya terhadap token di atas; sesuaikan bila memakai warna literal.

## 8. Perbedaan visual yang disengaja

- Semua `Card` kini berborder tipis `slate-200/70` (sebelumnya sebagian tanpa).
- Input filter yang dulu memakai `border` tanpa warna (hitam/currentColor di
  Tailwind v4) kini memakai `border-input` (slate-200).
- `Label` seragam `text-slate-700`; angka `text-2xl/3xl` tidak lagi otomatis
  tabular kecuali di `StatCard`/tabel.

## Status memuat

- **Pindah halaman:** setiap bagian aplikasi punya `loading.tsx` yang memakai `PageSkeleton` (daftar/laporan) atau `DashboardSkeleton`
  dari `src/components/shared/PageSkeleton.tsx`. Sidebar dipasang permanen oleh `src/app/(app)/layout.tsx`; topbar dan isi diganti blok `Skeleton`
  (`src/components/ui/skeleton.tsx`). Halaman baru di bagian yang sudah ada otomatis ikut; bagian baru cukup menambah
  `loading.tsx` berisi `export { default } from "@/components/shared/PageSkeleton";`.
- **Jeda tampil:** kerangka muncul 0,15 detik setelah navigasi mulai (`.skeleton-delay`), jadi halaman yang cepat
  tidak berkedip. Denyut hanya bila pengguna tidak meminta gerakan dikurangi (`motion-safe:animate-pulse`).
- **Aksesibilitas:** pembungkus memakai `role="status"` + `aria-busy="true"` dan teks tersembunyi "Memuat halaman...";
  blok `Skeleton` sendiri `aria-hidden`.
- **Aksi simpan/kirim:** tombol dinonaktifkan dan menampilkan spinner (`LoaderCircle`), bukan kerangka.
- Landing dan login tidak memakai kerangka (halaman publik, bukan bagian aplikasi).
