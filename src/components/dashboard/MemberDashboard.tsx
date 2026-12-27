import {
  ArrowDownLeft,
  BadgeCheck,
  CircleDollarSign,
  CreditCard,
  Landmark,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Topbar } from "@/components/layout/Topbar";
import { PageMain } from "@/components/shared/PageMain";
import { TableEmpty } from "@/components/shared/TableEmpty";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { summarizeSavingsGroups } from "@/lib/dashboard";
import { formatDate, formatRupiah as rupiah } from "@/lib/format";
import { prisma } from "@/lib/prisma";

const savingsLabels = {
  POKOK: "Simpanan Pokok",
  WAJIB: "Simpanan Wajib",
  SUKARELA: "Simpanan Sukarela",
} as const;

export async function MemberDashboard({
  user,
  bulanFilter,
}: {
  user: Parameters<typeof Topbar>[0]["user"];
  bulanFilter: string;
}) {
  const member = await prisma.member.findFirst({
    where: { user: { id: user.id } },
    select: {
      id: true,
      name: true,
      memberNumber: true,
      nik: true,
      employmentStatus: true,
    },
  });

  if (!member) {
    return (
      <>
        <Topbar
          user={user}
          title="Dashboard Anggota"
          subtitle="Ringkasan keanggotaan dan keuangan Anda"
        />
        <PageMain>
          <div className="rounded-card border border-amber-200 bg-amber-50 p-8">
            <h3 className="text-lg font-bold text-amber-900">
              Akun belum terhubung ke data anggota
            </h3>
            <p className="mt-2 text-sm text-amber-700">
              Hubungi administrator koperasi untuk menghubungkan akun login
              dengan nomor anggota Anda.
            </p>
          </div>
        </PageMain>
      </>
    );
  }

  const paymentDateRange = bulanFilter
    ? (() => {
        const [year, month] = bulanFilter.split("-").map(Number);
        return {
          gte: new Date(year, month - 1, 1),
          lt: new Date(year, month, 1),
        };
      })()
    : undefined;

  const [
    savingsGroups,
    recentSavings,
    openLoans,
    activeLoanPayments,
    paymentHistory,
  ] = await Promise.all([
    prisma.savingsTransaction.groupBy({
      by: ["savingsType", "transactionType"],
      where: { memberId: member.id, voidedAt: null },
      _sum: { amount: true },
    }),
    prisma.savingsTransaction.findMany({
      where: { memberId: member.id, voidedAt: null },
      orderBy: { transactionDate: "desc" },
      take: 8,
      select: {
        id: true,
        savingsType: true,
        transactionType: true,
        transactionDate: true,
        amount: true,
      },
    }),
    prisma.loan.findMany({
      where: {
        memberId: member.id,
        status: {
          in: [
            "SUBMITTED",
            "SALARY_TREASURER_APPROVED",
            "FINAL_APPROVED",
            "ACTIVE",
          ],
        },
      },
      orderBy: { applicationDate: "desc" },
      select: {
        id: true,
        loanNumber: true,
        status: true,
        principalAmount: true,
        monthlyPayment: true,
        tenureMonths: true,
        _count: { select: { payments: true } },
      },
    }),
    prisma.loanPayment.groupBy({
      by: ["loanId"],
      where: { loan: { memberId: member.id, status: "ACTIVE" } },
      _sum: { amount: true },
    }),
    prisma.loanPayment.findMany({
      where: {
        loan: {
          memberId: member.id,
          status: {
            in: [
              "SUBMITTED",
              "SALARY_TREASURER_APPROVED",
              "FINAL_APPROVED",
              "ACTIVE",
              "LUNAS",
            ],
          },
        },
        ...(paymentDateRange ? { paymentDate: paymentDateRange } : {}),
      },
      orderBy: { paymentDate: "desc" },
      ...(bulanFilter ? {} : { take: 10 }),
      select: {
        id: true,
        receiptNumber: true,
        amount: true,
        principalComponent: true,
        interestComponent: true,
        installmentNumber: true,
        paymentDate: true,
        loan: { select: { loanNumber: true, tenureMonths: true } },
      },
    }),
  ]);

  const { savingBalances } = summarizeSavingsGroups(savingsGroups);
  const balanceByType = new Map(savingBalances.map((x) => [x.type, x.value]));
  const paidByLoan = new Map(
    activeLoanPayments.map((x) => [x.loanId, x._sum.amount?.toNumber() ?? 0]),
  );

  const activeLoans = openLoans
    .filter((loan) => loan.status === "ACTIVE")
    .map((loan) => {
      const contractTotal =
        (loan.monthlyPayment?.toNumber() ?? 0) * loan.tenureMonths;
      const paid = paidByLoan.get(loan.id) ?? 0;
      const outstanding = Math.max(0, contractTotal - paid);
      const remainingPrincipal = contractTotal
        ? loan.principalAmount.toNumber() * (outstanding / contractTotal)
        : loan.principalAmount.toNumber();
      return { ...loan, paid, outstanding, remainingPrincipal };
    })
    .filter((loan) => loan.outstanding > 0);

  const submittedIds = new Set(
    openLoans
      .filter((loan) =>
        ["SUBMITTED", "SALARY_TREASURER_APPROVED", "FINAL_APPROVED"].includes(
          loan.status,
        ),
      )
      .map((loan) => loan.id),
  );
  const activeIds = new Set(activeLoans.map((loan) => loan.id));
  const visibleLoans = openLoans.filter(
    (loan) => submittedIds.has(loan.id) || activeIds.has(loan.id),
  );

  const usedLimit = activeLoans.reduce(
    (total, loan) => total + loan.remainingPrincipal,
    0,
  );
  const maximumLimit =
    member.employmentStatus === "PNS" ? 50_000_000 : 40_000_000;
  const remainingLimit = Math.max(0, maximumLimit - usedLimit);
  const usagePercent = Math.min(
    100,
    maximumLimit ? (usedLimit / maximumLimit) * 100 : 0,
  );

  return (
    <>
      <Topbar
        user={user}
        title={`Halo, ${member.name}`}
        subtitle={`${member.memberNumber} · ${member.employmentStatus === "PPPK_PARUH_WAKTU" ? "PPPK Paruh Waktu" : member.employmentStatus}`}
      />
      <PageMain>
        {!member.nik && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <p>
              <b className="font-semibold">Lengkapi data Anda.</b> NIK belum
              terisi di data keanggotaan.
            </p>
            <Link
              href="/profil"
              className={buttonVariants({
                size: "sm",
                className:
                  "rounded-xl bg-amber-600 px-4 text-sm font-semibold hover:bg-amber-700",
              })}
            >
              Lengkapi di Profil Saya
            </Link>
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <MemberStat
            label="Simpanan Pokok"
            value={rupiah(balanceByType.get("POKOK") ?? 0)}
            note="Setoran awal keanggotaan"
            icon={Landmark}
            color="blue"
          />
          <MemberStat
            label="Simpanan Wajib"
            value={rupiah(balanceByType.get("WAJIB") ?? 0)}
            note="Akumulasi iuran bulanan"
            icon={Wallet}
            color="emerald"
          />
          <MemberStat
            label="Simpanan Sukarela"
            value={rupiah(balanceByType.get("SUKARELA") ?? 0)}
            note="Saldo yang dapat ditarik"
            icon={CircleDollarSign}
            color="violet"
          />
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-12">
          <div className="overflow-hidden rounded-card bg-gradient-to-br from-blue-700 via-blue-800 to-blue-950 p-6 text-white shadow-md sm:p-7 xl:col-span-7">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold text-blue-200">
                  Limit Pinjaman Anda
                </p>
                <h3 className="mt-2 text-3xl font-bold">
                  {rupiah(remainingLimit)}
                </h3>
                <p className="mt-2 text-sm text-blue-100">
                  Sisa dari plafon {rupiah(maximumLimit)} untuk status{" "}
                  {member.employmentStatus === "PNS"
                    ? "PNS"
                    : "PPPK/PPPK Paruh Waktu"}
                </p>
              </div>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                <CreditCard size={28} />
              </div>
            </div>
            <div className="mt-7 h-3 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-cyan-300"
                style={{ width: `${usagePercent}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between text-xs font-semibold text-blue-200">
              <span>Terpakai {rupiah(usedLimit)}</span>
              <span>{usagePercent.toFixed(0)}% dari limit</span>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white/10 p-4">
                <p className="text-xs text-blue-200">Pinjaman berjalan</p>
                <p className="mt-1 text-xl font-bold">{activeLoans.length}</p>
              </div>
              <div className="rounded-2xl bg-white/10 p-4">
                <p className="text-xs text-blue-200">Menunggu persetujuan</p>
                <p className="mt-1 text-xl font-bold">{submittedIds.size}</p>
              </div>
            </div>
          </div>

          <Card padding="none" className="p-6 sm:p-7 xl:col-span-5">
            <CardTitle>Pinjaman Saya</CardTitle>
            <p className="text-sm text-muted-foreground">
              Pinjaman aktif dan pengajuan terakhir
            </p>
            <div className="mt-5 space-y-3">
              {visibleLoans.map((loan) => (
                <div
                  key={loan.id}
                  className="rounded-2xl border border-slate-100 bg-slate-50 p-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-bold text-slate-900">
                        {rupiah(loan.principalAmount.toNumber())}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {loan.loanNumber} · {loan.tenureMonths} bulan
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${loan.status === "ACTIVE" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
                    >
                      {loan.status === "ACTIVE" ? "Berjalan" : "Diajukan"}
                    </span>
                  </div>
                  {loan.status === "ACTIVE" && (
                    <>
                      <p className="mt-3 text-sm font-semibold text-blue-700">
                        Angsuran {rupiah(loan.monthlyPayment?.toNumber() ?? 0)}{" "}
                        / bulan
                      </p>
                      <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{
                            width: `${Math.min(100, (loan._count.payments / loan.tenureMonths) * 100)}%`,
                          }}
                        />
                      </div>
                      <p className="mt-2 text-xs font-semibold text-muted-foreground">
                        Angsuran ke-{loan._count.payments}/{loan.tenureMonths}
                      </p>
                    </>
                  )}
                </div>
              ))}
              {!visibleLoans.length && (
                <div className="rounded-2xl bg-slate-50 px-5 py-10 text-center">
                  <BadgeCheck className="mx-auto text-slate-300" size={30} />
                  <p className="mt-3 text-sm font-semibold text-muted-foreground">
                    Belum memiliki pinjaman
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Limit {rupiah(maximumLimit)} masih tersedia penuh.
                  </p>
                </div>
              )}
            </div>
          </Card>
        </section>

        <Card padding="none" className="mt-6 p-6 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Riwayat Pembayaran Pinjaman</CardTitle>
              <p className="text-sm text-muted-foreground">
                {bulanFilter
                  ? `Angsuran yang dibayarkan pada periode ${bulanFilter}`
                  : "Tanggal dan rincian angsuran yang telah dibayarkan"}
              </p>
            </div>
            <form className="flex items-center gap-2">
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
                  href="/dashboard"
                  className="text-xs font-bold text-muted-foreground"
                >
                  Reset
                </Link>
              )}
            </form>
          </div>
          <div className="mt-5 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Pinjaman</TableHead>
                  <TableHead>Angsuran Ke</TableHead>
                  <TableHead>Pokok</TableHead>
                  <TableHead>Bunga Jasa</TableHead>
                  <TableHead className="text-right">Total Bayar</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paymentHistory.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell>{formatDate(payment.paymentDate)}</TableCell>
                    <TableCell>
                      <b>{payment.loan.loanNumber}</b>
                      <p className="text-xs text-slate-400">
                        {payment.receiptNumber}
                      </p>
                    </TableCell>
                    <TableCell>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                        {payment.installmentNumber}/{payment.loan.tenureMonths}
                      </span>
                    </TableCell>
                    <TableCell>
                      {rupiah(payment.principalComponent.toNumber())}
                    </TableCell>
                    <TableCell className="text-emerald-700">
                      {rupiah(payment.interestComponent.toNumber())}
                    </TableCell>
                    <TableCell className="text-right font-bold">
                      {rupiah(payment.amount.toNumber())}
                    </TableCell>
                  </TableRow>
                ))}
                {!paymentHistory.length && (
                  <TableEmpty colSpan={6}>
                    Belum ada pembayaran pinjaman.
                  </TableEmpty>
                )}
              </TableBody>
            </Table>
          </div>
        </Card>

        <Card padding="none" className="mt-6 p-6 sm:p-7">
          <CardTitle>Riwayat Simpanan Terbaru</CardTitle>
          <p className="text-sm text-muted-foreground">
            Delapan transaksi terakhir Anda
          </p>
          <div className="mt-5 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Transaksi</TableHead>
                  <TableHead className="text-right">Nominal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentSavings.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-bold text-slate-800">
                      {savingsLabels[item.savingsType]}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(item.transactionDate)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${item.transactionType === "SETORAN" ? "text-emerald-600" : "text-orange-600"}`}
                      >
                        <ArrowDownLeft size={15} />
                        {item.transactionType === "SETORAN"
                          ? "Setoran"
                          : "Penarikan"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-bold text-slate-900">
                      {rupiah(item.amount.toNumber())}
                    </TableCell>
                  </TableRow>
                ))}
                {!recentSavings.length && (
                  <TableEmpty colSpan={4}>
                    Belum ada transaksi simpanan.
                  </TableEmpty>
                )}
              </TableBody>
            </Table>
          </div>
        </Card>
      </PageMain>
    </>
  );
}

function MemberStat({
  label,
  value,
  note,
  icon: Icon,
  color,
}: {
  label: string;
  value: string;
  note: string;
  icon: typeof Wallet;
  color: "blue" | "emerald" | "violet";
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    emerald: "bg-emerald-50 text-emerald-600",
    violet: "bg-violet-50 text-violet-600",
  };
  return (
    <Card padding="none" className="p-6">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
            {value}
          </p>
          <p className="mt-2 text-xs font-semibold text-slate-400">{note}</p>
        </div>
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-2xl ${colors[color]}`}
        >
          <Icon size={23} />
        </div>
      </div>
    </Card>
  );
}
