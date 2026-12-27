import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Clock3,
  Landmark,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { PageMain } from "@/components/shared/PageMain";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert } from "@/components/ui/alert";
import { Card, CardTitle } from "@/components/ui/card";
import { loadAdminDashboardData } from "@/lib/dashboard";
import {
  formatDateLong,
  formatDateShort,
  formatRupiah as rp,
} from "@/lib/format";
import { TrendChart } from "./TrendChart";

export async function AdminDashboard({
  user,
}: {
  user: Parameters<typeof Topbar>[0]["user"];
}) {
  const data = await loadAdminDashboardData();
  const { counts } = data.loanSummary;
  const status = [
    { l: "Diajukan", v: counts.SUBMITTED, c: "bg-amber-500" },
    {
      l: "Bendahara setuju",
      v: counts.SALARY_TREASURER_APPROVED,
      c: "bg-cyan-500",
    },
    { l: "Siap dicairkan", v: counts.FINAL_APPROVED, c: "bg-violet-500" },
    { l: "Berjalan", v: counts.ACTIVE, c: "bg-primary" },
    { l: "Ditolak", v: counts.REJECTED, c: "bg-red-500" },
  ];
  const waitingTotal = data.loanSummary.pendingCount + data.pendingWithdrawals;

  return (
    <>
      <Topbar
        user={user}
        title="Dashboard Admin"
        subtitle={`Ringkasan koperasi · ${formatDateLong(data.now)}`}
      />
      <PageMain>
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <Stat
            icon={Users}
            label="Anggota Aktif"
            value={String(data.members)}
            note="anggota terdaftar"
          />
          <Stat
            icon={Wallet}
            label="Total Simpanan"
            value={rp(data.totalSavings)}
            note="saldo 12 bulan"
          />
          <Stat
            icon={Landmark}
            label="Pinjaman Berjalan"
            value={rp(data.loanSummary.activeLoanPrincipal)}
            note={`${data.loanSummary.activeLoanCount} pinjaman aktif`}
          />
          <Stat
            icon={Banknote}
            label="Total Saldo Kas"
            value={rp(data.cashBalance)}
            note={`${data.cashAccountCount} rekening kas`}
          />
          <Stat
            icon={TrendingUp}
            label="Hasil Usaha"
            value={rp(data.totalIncome)}
            note="Bunga jasa yang telah terealisasi"
          />
        </section>

        <section className="mt-6 overflow-hidden rounded-card bg-gradient-to-br from-blue-700 via-blue-800 to-blue-950 text-white shadow-md">
          <div className="grid lg:grid-cols-12">
            <div className="border-b border-white/10 p-6 sm:p-7 lg:col-span-4 lg:border-r lg:border-b-0">
              <p className="text-sm font-semibold text-blue-200">
                Kondisi Keuangan Keseluruhan
              </p>
              <p className="mt-3 text-3xl font-bold">
                {rp(data.totalManagedAssets)}
              </p>
              <p className="mt-2 text-xs leading-5 text-blue-200">
                Aset terpantau dari saldo kas dan sisa piutang pinjaman
                berjalan.
              </p>
              <div className="mt-5 flex gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${data.netFlow >= 0 ? "bg-emerald-400/15 text-emerald-300" : "bg-red-400/15 text-red-300"}`}
                >
                  {data.netFlow >= 0 ? "Arus positif" : "Arus negatif"}
                </span>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-slate-300">
                  Akumulasi keseluruhan
                </span>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 lg:col-span-8">
              <FinanceSummary
                label="Pemasukan Global"
                value={data.globalIncome}
                tone="green"
              />
              <FinanceSummary
                label="Pengeluaran Global"
                value={data.globalExpense}
                tone="red"
              />
              <FinanceSummary
                label="Arus Bersih"
                value={data.netFlow}
                tone={data.netFlow >= 0 ? "blue" : "red"}
              />
            </div>
          </div>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-12">
          <Card padding="none" className="p-6 sm:p-7 xl:col-span-8">
            <div className="flex items-start justify-between">
              <div>
                <CardTitle>Perkembangan Keuangan 12 Bulan</CardTitle>
                <p className="text-sm text-muted-foreground">
                  Simpanan bersih serta arus kas masuk dan keluar
                </p>
              </div>
              <span className="rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700">
                Data aktual
              </span>
            </div>
            <TrendChart data={data.trend} />
          </Card>

          <Card padding="none" className="p-6 sm:p-7 xl:col-span-4">
            <CardTitle>Pekerjaan Menunggu</CardTitle>
            <p className="text-sm text-muted-foreground">
              Tindakan yang perlu segera diselesaikan
            </p>
            <div className="mt-5 space-y-3">
              <Task
                href="/pinjaman"
                label="Pengajuan pinjaman"
                value={data.loanSummary.pendingCount}
              />
              <Task
                href="/pinjaman"
                label="Menunggu pencairan"
                value={data.loanSummary.finalApprovedCount}
              />
              <Task
                href="/simpanan/sukarela/penarikan"
                label="Penarikan sukarela"
                value={data.pendingWithdrawals}
              />
            </div>
            {waitingTotal > 0 ? (
              <div className="mt-5 flex gap-3 rounded-2xl bg-amber-50 p-4 text-amber-800">
                <AlertTriangle className="shrink-0" size={20} />
                <p className="text-xs font-semibold">
                  Ada {waitingTotal} transaksi yang memerlukan tindak lanjut
                  pengelola.
                </p>
              </div>
            ) : (
              <Alert variant="success" className="mt-5">
                Semua antrean telah ditangani.
              </Alert>
            )}
          </Card>
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-12">
          <Card padding="none" className="p-6 sm:p-7 xl:col-span-5">
            <CardTitle>Komposisi Simpanan</CardTitle>
            <p className="text-sm text-muted-foreground">
              Saldo bersih per jenis simpanan
            </p>
            <div className="mt-6 space-y-5">
              {data.savingBalances.map((x) => (
                <div key={x.type}>
                  <div className="mb-2 flex justify-between text-sm">
                    <span>{x.type[0] + x.type.slice(1).toLowerCase()}</span>
                    <b>{rp(x.value)}</b>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{
                        width: `${data.totalSavings ? Math.max(2, (x.value / data.totalSavings) * 100) : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card padding="none" className="p-6 sm:p-7 xl:col-span-7">
            <CardTitle>Kondisi Pinjaman</CardTitle>
            <p className="text-sm text-muted-foreground">
              Posisi seluruh proses pinjaman
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {status.map((x) => (
                <div key={x.l} className="rounded-2xl bg-slate-50 p-4">
                  <div className={`mb-4 h-2 w-8 rounded-full ${x.c}`} />
                  <p className="text-2xl font-bold">{x.v}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{x.l}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-between rounded-2xl bg-blue-50 p-4 text-sm">
              <span className="text-blue-700">Angsuran diterima 12 bulan</span>
              <b className="text-blue-900">{rp(data.installment12m)}</b>
            </div>
          </Card>
        </section>

        <Card padding="none" className="mt-6 p-6 sm:p-7">
          <div className="flex justify-between">
            <div>
              <CardTitle>Aktivitas Simpanan Terbaru</CardTitle>
              <p className="text-sm text-muted-foreground">
                Enam transaksi terakhir yang tercatat
              </p>
            </div>
            <Link href="/simpanan" className="text-sm font-bold text-blue-700">
              Lihat semua
            </Link>
          </div>
          <div className="mt-5 overflow-x-auto">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Anggota</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Transaksi</TableHead>
                  <TableHead className="text-right">Nominal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentSavings.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell>
                      <b>{x.member.name}</b>
                      <p className="text-xs text-slate-400">
                        {x.member.memberNumber}
                      </p>
                    </TableCell>
                    <TableCell>{x.savingsType}</TableCell>
                    <TableCell>{formatDateShort(x.transactionDate)}</TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${x.transactionType === "SETORAN" ? "text-emerald-600" : "text-orange-600"}`}
                      >
                        {x.transactionType === "SETORAN" ? (
                          <ArrowUpRight size={15} />
                        ) : (
                          <ArrowDownRight size={15} />
                        )}{" "}
                        {x.transactionType === "SETORAN"
                          ? "Setoran"
                          : "Penarikan"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-bold">
                      {rp(x.amount.toNumber())}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      </PageMain>
    </>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <Card padding="compact">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
        <Icon size={21} />
      </div>
      <p className="mt-4 text-xs font-semibold text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 truncate text-xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-slate-400">{note}</p>
    </Card>
  );
}

function FinanceSummary({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "green" | "red" | "blue";
}) {
  const color = {
    green: "text-emerald-300",
    red: "text-rose-300",
    blue: "text-sky-300",
  }[tone];
  return (
    <div className="flex flex-col justify-center border-b border-white/10 p-6 last:border-0 sm:border-r sm:border-b-0 sm:p-7">
      <p className="text-xs font-bold tracking-wider text-blue-200 uppercase">
        {label}
      </p>
      <p
        className={`mt-3 text-xl font-semibold tabular-nums xl:text-2xl ${color}`}
      >
        {rp(value)}
      </p>
    </div>
  );
}

function Task({
  href,
  label,
  value,
}: {
  href: string;
  label: string;
  value: number;
}) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between rounded-2xl border border-slate-100 p-4 hover:bg-slate-50"
    >
      <span className="flex items-center gap-3 text-sm font-semibold">
        <Clock3 size={18} className="text-blue-600" />
        {label}
      </span>
      <b className="rounded-full bg-primary px-3 py-1 text-xs text-white">
        {value}
      </b>
    </Link>
  );
}
