import { AppSidebar } from "@/components/layout/AppSidebar";
import { PageMain } from "@/components/shared/PageMain";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * Kerangka tunggu halaman terautentikasi (dipakai oleh loading.tsx per bagian aplikasi).
 * Sidebar asli tetap tampil supaya navigasi tidak berkedip; hanya topbar dan isi halaman yang diganti blok abu-abu.
 * Kerangka muncul setelah jeda singkat (.skeleton-delay) sehingga halaman yang cepat dimuat tidak berkedip.
 */

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppSidebar />
      <header className="fixed top-0 right-0 left-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:left-sidebar lg:h-20 lg:px-10">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="hidden h-3.5 w-64 sm:block" />
        </div>
        <Skeleton className="h-11 w-11 rounded-2xl md:w-48" />
      </header>
      <PageMain role="status" aria-busy="true" aria-live="polite">
        <span className="sr-only">Memuat halaman...</span>
        <div className="skeleton-delay">{children}</div>
      </PageMain>
    </>
  );
}

function StatRow({ count }: { count: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} padding="compact" className="sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-3">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-7 w-32" />
            </div>
            <Skeleton className="size-12 rounded-2xl" />
          </div>
        </Card>
      ))}
    </div>
  );
}

function TableCard({ rows = 8 }: { rows?: number }) {
  return (
    <Card className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-11 w-full sm:w-64" />
      </div>
      <div className="mt-6 space-y-3">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-11 w-full bg-slate-100" />
        ))}
      </div>
    </Card>
  );
}

/** Halaman daftar atau laporan: judul, filter, tabel. */
export default function PageSkeleton() {
  return (
    <Shell>
      <TableCard />
    </Shell>
  );
}

/** Dashboard: deretan kartu angka lalu dua panel. */
export function DashboardSkeleton() {
  return (
    <Shell>
      <StatRow count={4} />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-6 h-48 w-full bg-slate-100" />
        </Card>
        <Card>
          <Skeleton className="h-6 w-40" />
          <div className="mt-6 space-y-3">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-10 w-full bg-slate-100" />
            ))}
          </div>
        </Card>
      </div>
    </Shell>
  );
}
