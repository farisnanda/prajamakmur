import { Receipt, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { ListFilters } from "@/components/shared/ListFilters";
import { Pagination } from "@/components/shared/Pagination";
import { authOptions } from "@/lib/auth";
import {
  clampPage,
  dateRange,
  firstParam,
  pageWindow,
  parsePage,
} from "@/lib/listing";
import { prisma } from "@/lib/prisma";
import { PageMain } from "@/components/shared/PageMain";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/shared/StatCard";

const rp = (v: number) =>
  `${v < 0 ? "-" : ""}Rp${Math.abs(Math.round(v)).toLocaleString("id-ID")}`;
const dateText = (value: Date) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(value);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const s = await getServerSession(authOptions);
  if (!s) redirect("/login");
  if (s.user.role === "ANGGOTA") redirect("/dashboard");

  const params = await searchParams;
  const search = firstParam(params.q);
  const from = firstParam(params.from);
  const to = firstParam(params.to);
  const range = dateRange(from, to);

  const ledgerWhere = {
    recognizedAt: range,
    loan: search
      ? {
          OR: [
            { loanNumber: { contains: search, mode: "insensitive" as const } },
            {
              member: {
                OR: [
                  { name: { contains: search, mode: "insensitive" as const } },
                  {
                    memberNumber: {
                      contains: search,
                      mode: "insensitive" as const,
                    },
                  },
                ],
              },
            },
          ],
        }
      : undefined,
  };

  const [count, income, expense, activeLoans] = await Promise.all([
    prisma.businessIncome.count({ where: ledgerWhere }),
    prisma.businessIncome.aggregate({
      where: { recognizedAt: range },
      _sum: { amount: true },
    }),
    prisma.operationalExpense.aggregate({
      where: { transactionDate: range },
      _sum: { amount: true },
    }),
    prisma.loan.findMany({
      where: { status: "ACTIVE", monthlyPayment: { not: null } },
      select: {
        principalAmount: true,
        monthlyPayment: true,
        tenureMonths: true,
        payments: { select: { interestComponent: true } },
      },
    }),
  ]);

  const page = clampPage(parsePage(params.page), count);
  const rows = await prisma.businessIncome.findMany({
    where: ledgerWhere,
    select: {
      id: true,
      recognizedAt: true,
      amount: true,
      loanPayment: {
        select: {
          amount: true,
          receiptNumber: true,
          installmentNumber: true,
          principalComponent: true,
        },
      },
      loan: {
        select: {
          loanNumber: true,
          member: { select: { name: true, memberNumber: true } },
        },
      },
    },
    orderBy: [{ recognizedAt: "desc" }, { id: "asc" }],
    ...pageWindow(page),
  });

  const interestIncome = income._sum.amount?.toNumber() ?? 0;
  const operationalExpense = expense._sum.amount?.toNumber() ?? 0;
  const net = interestIncome - operationalExpense;

  // Bunga pada pinjaman berjalan: seluruh bunga dibayar lebih dulu dari cicilan awal.
  let contractInterest = 0;
  let paidInterest = 0;
  for (const loan of activeLoans) {
    const monthly = loan.monthlyPayment?.toNumber() ?? 0;
    contractInterest += Math.max(
      0,
      monthly * loan.tenureMonths - loan.principalAmount.toNumber(),
    );
    paidInterest += loan.payments.reduce(
      (sum, p) => sum + p.interestComponent.toNumber(),
      0,
    );
  }
  const remainingInterest = Math.max(0, contractInterest - paidInterest);
  const paidShare =
    contractInterest > 0
      ? Math.min(100, (paidInterest / contractInterest) * 100)
      : 0;
  const filtered = Boolean(from || to);

  return (
    <>
      <AppSidebar />
      <Topbar
        user={s.user}
        title="Hasil Usaha"
        subtitle="Pendapatan bunga pinjaman dikurangi belanja operasional"
      />
      <PageMain>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            icon={TrendingUp}
            tone="emerald"
            label={`Pendapatan bunga${filtered ? " (periode)" : ""}`}
            value={rp(interestIncome)}
          />
          <StatCard
            icon={TrendingDown}
            tone="amber"
            label={`Belanja operasional${filtered ? " (periode)" : ""}`}
            value={rp(operationalExpense)}
          />
          <StatCard
            icon={Wallet}
            tone={net >= 0 ? "blue" : "red"}
            label={`Hasil usaha bersih${filtered ? " (periode)" : ""}`}
            value={rp(net)}
          />
        </section>

        <p className="mt-3 text-xs text-slate-500">
          SHU Neraca dihitung dari jurnal dan mencakup kas manual masuk/keluar;
          Hasil Usaha dari pendapatan &amp; belanja operasional.
        </p>

        <Card className="mt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Bunga pinjaman berjalan</CardTitle>
              <p className="text-sm text-slate-500">
                Seluruh bunga dibayar lebih dulu dari cicilan awal, lalu sisa
                cicilan mengurangi pokok.
              </p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              <Receipt size={14} /> {activeLoans.length} pinjaman berjalan
            </span>
          </div>
          <dl className="mt-5 grid gap-4 sm:grid-cols-3">
            <Metric label="Total bunga kontrak" value={rp(contractInterest)} />
            <Metric label="Sudah dibayar" value={rp(paidInterest)} />
            <Metric label="Belum dibayar" value={rp(remainingInterest)} />
          </dl>
          <div className="mt-5">
            <div className="flex justify-between text-xs text-slate-500">
              <span>Bunga terbayar</span>
              <span className="tabular-nums">{Math.round(paidShare)}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${paidShare}%` }}
              />
            </div>
          </div>
        </Card>

        <Card className="mt-6">
          <CardTitle>Riwayat Pendapatan Bunga</CardTitle>
          <p className="text-sm text-slate-500">
            Diakui saat angsuran diterima · {count.toLocaleString("id-ID")}{" "}
            catatan
          </p>
          <ListFilters
            basePath="/akuntansi/hasil-usaha"
            q={search}
            placeholder="Cari anggota, nomor anggota, atau nomor pinjaman..."
            dates={{ from, to }}
          />
          <div className="mt-5 overflow-x-auto">
            <Table className="w-full min-w-[760px] text-left text-sm">
              <TableHeader>
                <TableRow className="border-b text-xs text-slate-400 uppercase">
                  <TableHead className="py-3">Tanggal</TableHead>
                  <TableHead>Anggota</TableHead>
                  <TableHead>Pinjaman</TableHead>
                  <TableHead>Angsuran</TableHead>
                  <TableHead className="text-right">Pokok</TableHead>
                  <TableHead className="text-right">Pendapatan Bunga</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} className="border-b border-slate-50">
                    <TableCell className="py-4">
                      {dateText(r.recognizedAt)}
                    </TableCell>
                    <TableCell>
                      <b>{r.loan.member.name}</b>
                      <p className="text-xs text-slate-400">
                        {r.loan.member.memberNumber}
                      </p>
                    </TableCell>
                    <TableCell>{r.loan.loanNumber}</TableCell>
                    <TableCell>
                      {r.loanPayment
                        ? `ke-${r.loanPayment.installmentNumber}`
                        : "-"}
                      <p className="text-xs text-slate-400">
                        {rp(r.loanPayment?.amount.toNumber() ?? 0)}
                      </p>
                    </TableCell>
                    <TableCell className="text-right text-slate-600 tabular-nums">
                      {rp(r.loanPayment?.principalComponent.toNumber() ?? 0)}
                    </TableCell>
                    <TableCell className="text-right font-bold text-emerald-700 tabular-nums">
                      {rp(r.amount.toNumber())}
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-12 text-center text-slate-400"
                    >
                      Tidak ada pendapatan bunga yang sesuai.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pagination
            basePath="/akuntansi/hasil-usaha"
            query={{ q: search, from, to }}
            page={page}
            total={count}
          />
        </Card>
      </PageMain>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-4">
      <dt className="text-xs font-medium tracking-wider text-slate-400 uppercase">
        {label}
      </dt>
      <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
        {value}
      </dd>
    </div>
  );
}
