import {
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ReceiptText,
  Search,
} from "lucide-react";
import { ledgerMessageByCode } from "@/lib/ledger/errors";
import { getServerSession } from "next-auth";
import { Prisma } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import {
  LoanPaymentsTable,
  type BorrowerPaymentRow,
} from "@/components/loans/LoanPaymentsTable";
import { authOptions } from "@/lib/auth";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { StatCard } from "@/components/shared/StatCard";
import { Input } from "@/components/ui/input";

const PAGE_SIZE = 25;
const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

export default async function LoanPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    page?: string;
    bulan?: string;
    success?: string;
    created?: string;
    skipped?: string;
    error?: string;
    code?: string;
  }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (
    !["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA"].includes(session.user.role)
  )
    redirect("/dashboard");
  const query = await searchParams;
  const keyword = query.q?.trim() ?? "";
  const bulanFilter = /^\d{4}-\d{2}$/.test(query.bulan ?? "")
    ? query.bulan!
    : "";
  const paymentDateRange = bulanFilter
    ? {
        gte: new Date(`${bulanFilter}-01T00:00:00`),
        lt: new Date(
          new Date(`${bulanFilter}-01T00:00:00`).getFullYear(),
          new Date(`${bulanFilter}-01T00:00:00`).getMonth() + 1,
          1,
        ),
      }
    : undefined;
  const requestedPage = Math.max(
    1,
    Number.parseInt(query.page ?? "1", 10) || 1,
  );
  const searchClause = keyword
    ? Prisma.sql`AND (m."name" ILIKE ${`%${keyword}%`} OR m."memberNumber" ILIKE ${`%${keyword}%`})`
    : Prisma.empty;
  const countRows = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM (
      SELECT m.id FROM "members" m
      JOIN "loans" l ON l."memberId"=m.id AND l.status::text='ACTIVE'
      LEFT JOIN (SELECT "loanId",SUM(amount) paid FROM "loan_payments" GROUP BY "loanId") p ON p."loanId"=l.id
      WHERE m."isActive"=true ${searchClause}
      GROUP BY m.id HAVING SUM(COALESCE(l."monthlyPayment",0)*l."tenureMonths"-COALESCE(p.paid,0))>0
    ) active_borrowers`;
  const totalBorrowers = Number(countRows[0]?.count ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalBorrowers / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const idRows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT m.id FROM "members" m
    JOIN "loans" l ON l."memberId"=m.id AND l.status::text='ACTIVE'
    LEFT JOIN (SELECT "loanId",SUM(amount) paid FROM "loan_payments" GROUP BY "loanId") p ON p."loanId"=l.id
    WHERE m."isActive"=true ${searchClause}
    GROUP BY m.id,m."name" HAVING SUM(COALESCE(l."monthlyPayment",0)*l."tenureMonths"-COALESCE(p.paid,0))>0
    ORDER BY m."name" ASC LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`;
  const members = await prisma.member.findMany({
    where: { id: { in: idRows.map((x) => x.id) } },
    select: {
      id: true,
      name: true,
      memberNumber: true,
      loans: {
        where: { status: "ACTIVE" },
        select: {
          id: true,
          loanNumber: true,
          tenureMonths: true,
          monthlyPayment: true,
        },
        orderBy: { startDate: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });
  const loanIds = members.flatMap((member) =>
    member.loans.map((loan) => loan.id),
  );
  const paymentTotals = loanIds.length
    ? await prisma.loanPayment.groupBy({
        by: ["loanId"],
        where: { loanId: { in: loanIds } },
        _sum: { amount: true },
        _count: { _all: true },
      })
    : [];
  const paymentByLoan = new Map(
    paymentTotals.map((item) => [
      item.loanId,
      { paid: item._sum.amount?.toNumber() ?? 0, count: item._count._all },
    ]),
  );
  const borrowers: BorrowerPaymentRow[] = members.map((member) => {
    const loans = member.loans
      .map((loan) => {
        const installment = loan.monthlyPayment?.toNumber() ?? 0;
        const payment = paymentByLoan.get(loan.id) ?? { paid: 0, count: 0 };
        return {
          id: loan.id,
          loanNumber: loan.loanNumber,
          tenureMonths: loan.tenureMonths,
          installment,
          paid: payment.paid,
          paymentCount: payment.count,
          outstanding: Math.max(
            0,
            installment * loan.tenureMonths - payment.paid,
          ),
        };
      })
      .filter((loan) => loan.outstanding > 0);
    return {
      id: member.id,
      name: member.name,
      memberNumber: member.memberNumber,
      loans,
      installment: loans.reduce((sum, loan) => sum + loan.installment, 0),
      paid: loans.reduce((sum, loan) => sum + loan.paid, 0),
      paymentCount: loans.reduce((sum, loan) => sum + loan.paymentCount, 0),
      outstanding: loans.reduce((sum, loan) => sum + loan.outstanding, 0),
    };
  });
  const pageOutstanding = borrowers.reduce(
    (sum, borrower) => sum + borrower.outstanding,
    0,
  );
  const pagePayments = borrowers.reduce(
    (sum, borrower) => sum + borrower.paymentCount,
    0,
  );
  const pageHref = (target: number) =>
    `/pinjaman/pembayaran?page=${target}${keyword ? `&q=${encodeURIComponent(keyword)}` : ""}${bulanFilter ? `&bulan=${bulanFilter}` : ""}`;
  const recentPayments = await prisma.loanPayment.findMany({
    where: paymentDateRange ? { paymentDate: paymentDateRange } : undefined,
    take: bulanFilter ? 200 : 25,
    orderBy: { paymentDate: "desc" },
    select: {
      id: true,
      receiptNumber: true,
      paymentDate: true,
      amount: true,
      principalComponent: true,
      interestComponent: true,
      installmentNumber: true,
      loan: {
        select: {
          loanNumber: true,
          tenureMonths: true,
          member: { select: { name: true, memberNumber: true } },
        },
      },
    },
  });

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Pembayaran Pinjaman"
        subtitle="Daftar kewajiban dan pencatatan angsuran peminjam"
      />
      <PageMain>
        {query.success && (
          <Notice tone="success">
            {query.success === "bulk"
              ? `${query.created ?? 0} pembayaran dicatat, ${query.skipped ?? 0} dilewati.`
              : "Pembayaran pinjaman berhasil dicatat."}
          </Notice>
        )}
        {query.error && (
          <Notice tone="error">
            {query.error === "exceeds"
              ? "Nominal melebihi sisa kewajiban."
              : query.error === "conflict"
                ? "Data pinjaman baru saja berubah (mungkin dicatat petugas lain). Muat ulang halaman lalu coba lagi."
                : query.error === "ledger"
                  ? `Pembayaran dibatalkan: ${ledgerMessageByCode(query.code) ?? "jurnal gagal dicatat."}`
                  : "Data pembayaran tidak valid."}
          </Notice>
        )}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Total Peminjam Aktif"
            value={`${totalBorrowers} anggota`}
            icon={ReceiptText}
          />
          <StatCard
            label="Sisa Kewajiban Halaman Ini"
            value={rupiah(pageOutstanding)}
            icon={Banknote}
          />
          <StatCard
            label="Pembayaran Halaman Ini"
            value={`${pagePayments} transaksi`}
            icon={CheckCircle2}
          />
        </section>
        <Card className="mt-6">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Daftar Anggota yang Memiliki Kewajiban</CardTitle>
              <p className="text-sm text-slate-500">
                Maksimal 25 peminjam per halaman
              </p>
            </div>
            <form className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4">
              <Search size={17} className="text-slate-400" />
              <input
                name="q"
                defaultValue={keyword}
                className="bg-transparent text-sm text-slate-900 outline-none"
                placeholder="Cari nama atau nomor"
              />
              <button className="text-xs font-bold text-blue-700">Cari</button>
            </form>
          </div>
          <div className="mt-6">
            <LoanPaymentsTable borrowers={borrowers} />
          </div>
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
            <p className="text-sm text-slate-500">
              Halaman {page} dari {totalPages} · {totalBorrowers} peminjam
            </p>
            <div className="flex gap-2">
              <PageLink href={pageHref(page - 1)} disabled={page <= 1}>
                <ChevronLeft size={16} /> Sebelumnya
              </PageLink>
              <PageLink href={pageHref(page + 1)} disabled={page >= totalPages}>
                Berikutnya <ChevronRight size={16} />
              </PageLink>
            </div>
          </div>
        </Card>
        <Card className="mt-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold">Riwayat Pembayaran Pinjaman</h3>
              <p className="text-sm text-slate-500">
                {bulanFilter
                  ? `Transaksi pembayaran pada periode ${bulanFilter}`
                  : "10 transaksi pembayaran terakhir beserta tanggal pencatatan"}
              </p>
            </div>
            <form className="flex items-center gap-2">
              {keyword && <input type="hidden" name="q" value={keyword} />}
              <Input
                name="bulan"
                type="month"
                defaultValue={bulanFilter}
                size="compact"
                surface="plain"
              />
              <Button variant="soft" className="text-xs">
                Filter
              </Button>
              {bulanFilter && (
                <Link
                  href={`/pinjaman/pembayaran${keyword ? `?q=${encodeURIComponent(keyword)}` : ""}`}
                  className="text-xs font-bold text-slate-500"
                >
                  Reset
                </Link>
              )}
            </form>
          </div>
          <div className="mt-5 overflow-x-auto">
            <Table className="w-full text-left text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Anggota</TableHead>
                  <TableHead>Pinjaman</TableHead>
                  <TableHead>Angsuran Ke</TableHead>
                  <TableHead>Pokok</TableHead>
                  <TableHead>Bunga Jasa</TableHead>
                  <TableHead className="text-right">Total Bayar</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentPayments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      {new Intl.DateTimeFormat("id-ID", {
                        dateStyle: "medium",
                      }).format(p.paymentDate)}
                    </TableCell>
                    <TableCell>
                      <b>{p.loan.member.name}</b>
                      <p className="text-xs text-slate-400">
                        {p.loan.member.memberNumber}
                      </p>
                    </TableCell>
                    <TableCell>
                      {p.loan.loanNumber}
                      <p className="text-xs text-slate-400">
                        {p.receiptNumber}
                      </p>
                    </TableCell>
                    <TableCell>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                        {p.installmentNumber}/{p.loan.tenureMonths}
                      </span>
                    </TableCell>
                    <TableCell>
                      {rupiah(p.principalComponent.toNumber())}
                    </TableCell>
                    <TableCell className="font-semibold text-emerald-700">
                      {rupiah(p.interestComponent.toNumber())}
                    </TableCell>
                    <TableCell className="text-right font-bold">
                      {rupiah(p.amount.toNumber())}
                    </TableCell>
                  </TableRow>
                ))}
                {!recentPayments.length && (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-12 text-center text-slate-400"
                    >
                      Tidak ada transaksi pembayaran
                      {bulanFilter ? ` pada periode ${bulanFilter}.` : "."}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      </PageMain>
    </>
  );
}
function Notice({
  tone,
  children,
}: {
  tone: "success" | "error";
  children: React.ReactNode;
}) {
  return (
    <div
      className={`mb-6 rounded-2xl border px-5 py-4 text-sm font-semibold ${tone === "success" ? "border-emerald-100 bg-emerald-50 text-emerald-700" : "border-red-100 bg-red-50 text-red-700"}`}
    >
      {children}
    </div>
  );
}
function PageLink({
  href,
  disabled,
  children,
}: {
  href: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return disabled ? (
    <span className="inline-flex h-10 items-center gap-1 rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-400">
      {children}
    </span>
  ) : (
    <Link
      href={href}
      className={buttonVariants({
        variant: "outline",
        className: "h-10 gap-1 font-semibold text-slate-700",
      })}
    >
      {children}
    </Link>
  );
}
