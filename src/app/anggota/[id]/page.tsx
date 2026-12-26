import { ArrowLeft, Landmark, Pencil, PiggyBank, Wallet } from "lucide-react";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/server/auth";
import { MandatorySavingsForm } from "@/components/members/MandatorySavingsForm";
import { RunningLoanForm } from "@/components/members/RunningLoanForm";
import { VoluntarySavingsForm } from "@/components/members/VoluntarySavingsForm";
import { Pagination } from "@/components/shared/Pagination";
import { PAGE_SIZE, clampPage, parsePage } from "@/lib/listing";
import { prisma } from "@/server/prisma";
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
import { StatCard } from "@/components/shared/StatCard";
import { DescriptionItem } from "@/components/shared/DescriptionItem";
import { buttonVariants } from "@/components/ui/button";
import { VoidCell } from "@/components/voiding/VoidCell";
import { loadPendingIds } from "@/server/voiding/requests";

const employmentLabels = {
  PNS: "PNS",
  PPPK: "PPPK",
  PPPK_PARUH_WAKTU: "PPPK Paruh Waktu",
};

const loanStatus: Record<string, { label: string; className: string }> = {
  SUBMITTED: { label: "Diajukan", className: "bg-amber-100 text-amber-700" },
  SALARY_TREASURER_APPROVED: {
    label: "Disetujui Bendahara",
    className: "bg-amber-100 text-amber-700",
  },
  FINAL_APPROVED: {
    label: "Menunggu Pencairan",
    className: "bg-amber-100 text-amber-700",
  },
  ACTIVE: { label: "Berjalan", className: "bg-emerald-100 text-emerald-700" },
  LUNAS: { label: "Lunas", className: "bg-blue-100 text-blue-700" },
  REJECTED: { label: "Ditolak", className: "bg-red-100 text-red-700" },
};

const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
const date = (value: Date | null) =>
  value
    ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(value)
    : "-";

/** Tanggal hari ini (zona waktu server) sebagai YYYY-MM-DD. */
function localToday() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

const tabs = [
  { key: "pinjaman", label: "Pinjaman" },
  { key: "simpanan", label: "Simpanan" },
] as const;

export default async function MemberDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    tab?: string;
    lp?: string;
    pp?: string;
    wp?: string;
    sp?: string;
    success?: string;
    n?: string;
    skip?: string;
  }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role === "ANGGOTA") redirect("/dashboard");

  const { id } = await params;
  const query = await searchParams;
  const tab = query.tab === "simpanan" ? "simpanan" : "pinjaman";

  const savingsSetting = await prisma.savingsSetting.findUnique({
    where: { id: "default" },
  });
  const member = await prisma.member.findUnique({
    where: { id },
    include: {
      loans: {
        orderBy: { applicationDate: "desc" },
        include: { payments: { orderBy: { installmentNumber: "asc" } } },
      },
      savings: {
        orderBy: { transactionDate: "desc" },
      },
    },
  });
  if (!member) notFound();

  // --- Pinjaman ---
  const activeLoans = member.loans.filter((loan) => loan.status === "ACTIVE");
  const pendingLoans = member.loans.filter((loan) =>
    ["SUBMITTED", "SALARY_TREASURER_APPROVED", "FINAL_APPROVED"].includes(
      loan.status,
    ),
  );
  const remainingPrincipal = (loan: (typeof member.loans)[number]) => {
    const paid = loan.payments.reduce(
      (total, payment) => total + payment.principalComponent.toNumber(),
      0,
    );
    return Math.max(loan.principalAmount.toNumber() - paid, 0);
  };
  const outstanding = activeLoans.reduce(
    (sum, loan) => sum + remainingPrincipal(loan),
    0,
  );

  // --- Simpanan ---
  const net = (type: "POKOK" | "WAJIB" | "SUKARELA") =>
    member.savings
      .filter((row) => row.savingsType === type && !row.voidedAt)
      .reduce(
        (sum, row) =>
          sum +
          (row.transactionType === "SETORAN" ? 1 : -1) * row.amount.toNumber(),
        0,
      );
  const principalSavings = net("POKOK");
  const mandatorySavings = net("WAJIB");
  const voluntarySavings = net("SUKARELA");
  const pendingVoid = await loadPendingIds(prisma, "SIMPANAN", member.savings.map((row) => row.id));
  const voidCtx = { role: session.user.role, pending: pendingVoid };
  const principalRows = member.savings.filter(
    (row) => row.savingsType === "POKOK",
  );
  const mandatoryRows = member.savings.filter(
    (row) => row.savingsType === "WAJIB",
  );
  const voluntaryRows = member.savings.filter(
    (row) => row.savingsType === "SUKARELA",
  );

  const slicePage = <T,>(rows: T[], raw: string | undefined) => {
    const page = clampPage(parsePage(raw), rows.length);
    return { page, rows: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
  };
  const loansPaged = slicePage(member.loans, query.lp);
  const principalPaged = slicePage(principalRows, query.pp);
  const mandatoryPaged = slicePage(mandatoryRows, query.wp);
  const voluntaryPaged = slicePage(voluntaryRows, query.sp);
  const today = localToday();
  const mandatoryDefault =
    member.employmentStatus === "PNS"
      ? (savingsSetting?.mandatoryPnsAmount.toNumber() ?? 300_000)
      : (savingsSetting?.mandatoryPppkAmount.toNumber() ?? 200_000);
  const detailPath = `/anggota/${member.id}`;
  const canAddLoan = ["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA"].includes(
    session.user.role,
  );
  const keep = (extra: Record<string, string | undefined>) => ({
    tab,
    lp: query.lp,
    pp: query.pp,
    wp: query.wp,
    sp: query.sp,
    ...extra,
  });

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Detail Anggota"
        subtitle={`${member.name} · ${member.memberNumber}`}
      />
      <PageMain>
        <Link
          href="/anggota"
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-blue-600"
        >
          <ArrowLeft size={17} /> Kembali ke daftar anggota
        </Link>

        {/* Identity */}
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-xl font-semibold text-white">
                {member.name.charAt(0).toUpperCase()}
              </span>
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-900">
                  {member.name}
                </h2>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span>{member.memberNumber}</span>
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                    {employmentLabels[member.employmentStatus]}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${member.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-muted-foreground"}`}
                  >
                    {member.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                </p>
              </div>
            </div>
            <Link
              href={`/anggota/${member.id}/edit`}
              className={buttonVariants({
                variant: "outline",
                className: "h-10 font-semibold text-slate-700",
              })}
            >
              <Pencil size={16} /> Edit data
            </Link>
          </div>

          <dl className="mt-6 grid gap-x-8 gap-y-4 border-t border-slate-100 pt-6 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <DescriptionItem label="NIK" value={member.nik ?? "Belum diisi"} />
            <DescriptionItem
              label="NIP / NI"
              value={member.employeeNumber || "Belum diisi"}
            />
            <DescriptionItem label="Telepon" value={member.phone || "-"} />
            <DescriptionItem label="Bergabung" value={date(member.joinedAt)} />
            <div className="sm:col-span-2 lg:col-span-4">
              <DescriptionItem label="Alamat" value={member.address || "-"} />
            </div>
          </dl>
        </Card>

        {/* Summary */}
        <section className="mt-5 grid grid-cols-2 gap-4 xl:grid-cols-5">
          <StatCard
            icon={Landmark}
            label="Sisa pokok pinjaman"
            value={rupiah(outstanding)}
          />
          <StatCard
            icon={Landmark}
            label="Pinjaman berjalan"
            value={String(activeLoans.length)}
          />
          <StatCard
            icon={PiggyBank}
            label="Simpanan pokok"
            value={rupiah(principalSavings)}
          />
          <StatCard
            icon={Wallet}
            label="Simpanan wajib"
            value={rupiah(mandatorySavings)}
          />
          <StatCard
            icon={Wallet}
            label="Simpanan sukarela"
            value={rupiah(voluntarySavings)}
          />
        </section>

        {/* Tabs */}
        <nav aria-label="Detail anggota" className="mt-7 mb-5 flex gap-2">
          {tabs.map((item) => (
            <Link
              key={item.key}
              href={`/anggota/${member.id}?tab=${item.key}`}
              aria-current={item.key === tab ? "page" : undefined}
              className={`rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                item.key === tab
                  ? "border-blue-600 bg-primary text-white"
                  : "border-border bg-card text-slate-600 hover:border-slate-300"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {query.success === "mandatory" && (
          <Alert variant="success" className="mb-5">
            {Number(query.n) > 0
              ? `${Number(query.n)} bulan simpanan wajib berhasil dicatat.`
              : "Tidak ada bulan baru yang dicatat."}
            {Number(query.skip) > 0 &&
              ` ${Number(query.skip)} bulan dilewati karena sudah tercatat.`}
          </Alert>
        )}
        {query.success === "voluntary" && (
          <Alert variant="success" className="mb-5">
            Saldo simpanan sukarela berhasil dicatat.
          </Alert>
        )}
        {query.success === "loan" && (
          <Alert variant="success" className="mb-5">
            Pinjaman berhasil ditambahkan.
          </Alert>
        )}

        {tab === "pinjaman" ? (
          <div className="space-y-6">
            {canAddLoan && member.isActive && (
              <details className="group rounded-card border border-slate-200/70 bg-card shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-7">
                  <span>
                    <span className="block text-base font-semibold text-slate-900 sm:text-lg">
                      Tambah pinjaman
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">
                      Catat pinjaman yang sudah berjalan (data dari Excel):
                      jumlah, tenor, dan mulai kapan.
                    </span>
                  </span>
                  <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white group-open:bg-slate-200 group-open:text-slate-700">
                    <span className="group-open:hidden">+ Tambah</span>
                    <span className="hidden group-open:inline">Tutup</span>
                  </span>
                </summary>
                <div className="border-t border-slate-100 p-5 sm:p-7">
                  <RunningLoanForm memberId={member.id} />
                </div>
              </details>
            )}
            <Panel
              title="Pinjaman berjalan"
              note="Pinjaman yang sudah cair dan masih diangsur"
            >
              {activeLoans.length ? (
                <div className="space-y-5">
                  {activeLoans.map((loan) => {
                    const paid = loan.payments.length;
                    const progress = Math.min(
                      (paid / loan.tenureMonths) * 100,
                      100,
                    );
                    return (
                      <div
                        key={loan.id}
                        className="rounded-2xl border border-slate-200/80 p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {loan.loanNumber}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {loan.purpose}
                            </p>
                          </div>
                          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                            Berjalan
                          </span>
                        </div>
                        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                          <DescriptionItem
                            label="Pokok pinjaman"
                            value={rupiah(loan.principalAmount.toNumber())}
                          />
                          <DescriptionItem
                            label="Angsuran / bulan"
                            value={
                              loan.monthlyPayment
                                ? rupiah(loan.monthlyPayment.toNumber())
                                : "-"
                            }
                          />
                          <DescriptionItem
                            label="Sisa pokok"
                            value={rupiah(remainingPrincipal(loan))}
                          />
                          <DescriptionItem
                            label="Bunga / tenor"
                            value={`${loan.interestRate.toNumber()}% · ${loan.tenureMonths} bln`}
                          />
                          <DescriptionItem
                            label="Dicairkan"
                            value={date(loan.disbursedAt)}
                          />
                          <DescriptionItem
                            label="Mulai angsuran"
                            value={date(loan.startDate)}
                          />
                          <DescriptionItem
                            label="Jatuh tempo akhir"
                            value={date(loan.dueDate)}
                          />
                          <DescriptionItem
                            label="Referensi transfer"
                            value={loan.transferReference || "-"}
                          />
                        </dl>
                        <div className="mt-5">
                          <div className="flex justify-between text-xs text-muted-foreground">
                            <span>
                              Terbayar {paid} dari {loan.tenureMonths} angsuran
                            </span>
                            <span className="tabular-nums">
                              {Math.round(progress)}%
                            </span>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>

                        {loan.payments.length > 0 && (
                          <div className="mt-5 overflow-x-auto">
                            <Table className="min-w-[560px]">
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Angsuran</TableHead>
                                  <TableHead>Tanggal</TableHead>
                                  <TableHead className="text-right">
                                    Pokok
                                  </TableHead>
                                  <TableHead className="text-right">
                                    Bunga
                                  </TableHead>
                                  <TableHead className="text-right">
                                    Total
                                  </TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {loan.payments.map((payment) => (
                                  <TableRow key={payment.id}>
                                    <TableCell className="font-semibold text-slate-900">
                                      ke-{payment.installmentNumber}
                                    </TableCell>
                                    <TableCell>
                                      {date(payment.paymentDate)}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                      {rupiah(
                                        payment.principalComponent.toNumber(),
                                      )}
                                    </TableCell>
                                    <TableCell className="text-right tabular-nums">
                                      {rupiah(
                                        payment.interestComponent.toNumber(),
                                      )}
                                    </TableCell>
                                    <TableCell className="text-right font-semibold text-slate-900 tabular-nums">
                                      {rupiah(payment.amount.toNumber())}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <Empty>Tidak ada pinjaman yang sedang berjalan.</Empty>
              )}

              {pendingLoans.length > 0 && (
                <p className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                  Ada {pendingLoans.length} pengajuan pinjaman yang masih
                  diproses:{" "}
                  {pendingLoans.map((loan) => loan.loanNumber).join(", ")}.
                </p>
              )}
            </Panel>

            <Panel
              title="Riwayat pinjaman"
              note="Semua pengajuan, terbaru di atas"
            >
              {member.loans.length ? (
                <div className="overflow-x-auto">
                  <Table className="min-w-[720px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>No. pinjaman</TableHead>
                        <TableHead>Diajukan</TableHead>
                        <TableHead className="text-right">Pokok</TableHead>
                        <TableHead className="text-right">Tenor</TableHead>
                        <TableHead className="text-right">Angsuran</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loansPaged.rows.map((loan) => {
                        const status = loanStatus[loan.status];
                        return (
                          <TableRow key={loan.id}>
                            <TableCell>
                              <p className="font-semibold text-slate-900">
                                {loan.loanNumber}
                              </p>
                              <p className="text-xs text-slate-400">
                                {loan.purpose}
                              </p>
                            </TableCell>
                            <TableCell>{date(loan.applicationDate)}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {rupiah(loan.principalAmount.toNumber())}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {loan.tenureMonths} bln
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {loan.monthlyPayment
                                ? rupiah(loan.monthlyPayment.toNumber())
                                : "-"}
                            </TableCell>
                            <TableCell>
                              <span
                                className={`rounded-full px-3 py-1 text-xs font-semibold ${status?.className ?? "bg-slate-100 text-slate-600"}`}
                              >
                                {status?.label ?? loan.status}
                              </span>
                              {loan.status === "REJECTED" &&
                                loan.rejectionNote && (
                                  <p className="mt-1 max-w-[16rem] text-xs text-red-600">
                                    {loan.rejectionNote}
                                  </p>
                                )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  <Pagination
                    basePath={detailPath}
                    pageParam="lp"
                    query={keep({ lp: undefined })}
                    page={loansPaged.page}
                    total={member.loans.length}
                  />
                </div>
              ) : (
                <Empty>Anggota ini belum pernah mengajukan pinjaman.</Empty>
              )}
            </Panel>
          </div>
        ) : (
          <div className="grid gap-6 xl:grid-cols-2">
            <SavingsPanel
              voidCtx={voidCtx}
              title="Simpanan pokok"
              note="Dibayar sekali saat mendaftar"
              total={principalSavings}
              rows={principalPaged.rows}
              footer={
                <Pagination
                  basePath={detailPath}
                  pageParam="pp"
                  query={keep({ pp: undefined })}
                  page={principalPaged.page}
                  total={principalRows.length}
                />
              }
              empty="Simpanan pokok belum dibayar."
            />
            <SavingsPanel
              voidCtx={voidCtx}
              title="Simpanan wajib"
              note="Dibayar setiap bulan"
              total={mandatorySavings}
              rows={mandatoryPaged.rows}
              footer={
                <Pagination
                  basePath={detailPath}
                  pageParam="wp"
                  query={keep({ wp: undefined })}
                  page={mandatoryPaged.page}
                  total={mandatoryRows.length}
                />
              }
              empty="Belum ada setoran simpanan wajib."
            />
            <div className="space-y-6 xl:col-span-2">
              <SavingsPanel
              voidCtx={voidCtx}
                title="Simpanan sukarela"
                note="Setoran dan penarikan, nominal bebas"
                total={voluntarySavings}
                rows={voluntaryPaged.rows}
                footer={
                  <Pagination
                    basePath={detailPath}
                    pageParam="sp"
                    query={keep({ sp: undefined })}
                    page={voluntaryPaged.page}
                    total={voluntaryRows.length}
                  />
                }
                empty="Belum ada simpanan sukarela."
              />
              {canAddLoan && member.isActive && (
                <details className="group rounded-card border border-slate-200/70 bg-card shadow-sm">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-7">
                    <span>
                      <span className="block text-base font-semibold text-slate-900 sm:text-lg">
                        Tambah simpanan wajib
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">
                        Catat simpanan wajib bulanan yang sudah dibayar (data
                        dari Excel).
                      </span>
                    </span>
                    <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white group-open:bg-slate-200 group-open:text-slate-700">
                      <span className="group-open:hidden">+ Tambah</span>
                      <span className="hidden group-open:inline">Tutup</span>
                    </span>
                  </summary>
                  <div className="border-t border-slate-100 p-5 sm:p-7">
                    <MandatorySavingsForm
                      memberId={member.id}
                      defaultAmount={mandatoryDefault}
                    />
                  </div>
                </details>
              )}
              {canAddLoan && member.isActive && (
                <details className="group rounded-card border border-slate-200/70 bg-card shadow-sm">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-7">
                    <span>
                      <span className="block text-base font-semibold text-slate-900 sm:text-lg">
                        Tambah simpanan sukarela
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">
                        Catat saldo simpanan sukarela yang sudah ada (data dari
                        Excel).
                      </span>
                    </span>
                    <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white group-open:bg-slate-200 group-open:text-slate-700">
                      <span className="group-open:hidden">+ Tambah</span>
                      <span className="hidden group-open:inline">Tutup</span>
                    </span>
                  </summary>
                  <div className="border-t border-slate-100 p-5 sm:p-7">
                    <VoluntarySavingsForm memberId={member.id} today={today} />
                  </div>
                </details>
              )}
            </div>
          </div>
        )}
      </PageMain>
    </>
  );
}

function Panel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-slate-400">
      {children}
    </p>
  );
}

function SavingsPanel({
  title,
  note,
  total,
  rows,
  footer,
  empty,
  voidCtx,
}: {
  voidCtx: { role: string; pending: Set<string> };
  title: string;
  note: string;
  total: number;
  rows: {
    id: string;
    receiptNumber: string;
    transactionType: string;
    amount: { toNumber(): number };
    transactionDate: Date;
    periodKey: string | null;
    voidedAt: Date | null;
  }[];
  footer?: React.ReactNode;
  empty: string;
}) {
  return (
    <Panel title={title} note={note}>
      <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
        Saldo
      </p>
      <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {rupiah(total)}
      </p>
      <div className="mt-6">
        {rows.length ? (
          <div className="overflow-x-auto">
            <Table className="min-w-[440px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Periode</TableHead>
                  <TableHead>Bukti</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                  <TableHead>Pembatalan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id} className={row.voidedAt ? "text-slate-400 line-through" : undefined}>
                    <TableCell>{date(row.transactionDate)}</TableCell>
                    <TableCell>{row.periodKey?.split("~")[0] ?? "-"}</TableCell>
                    <TableCell className="text-xs text-slate-400">
                      {row.receiptNumber}
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold tabular-nums ${row.transactionType === "SETORAN" ? "text-slate-900" : "text-red-600"}`}
                    >
                      {row.transactionType === "SETORAN" ? "" : "-"}
                      {rupiah(row.amount.toNumber())}
                    </TableCell>
                    <TableCell className="no-underline">
                      <VoidCell
                        role={voidCtx.role}
                        targetType="SIMPANAN"
                        targetId={row.id}
                        voided={!!row.voidedAt}
                        pending={voidCtx.pending.has(row.id)}
                        summary={`${title}: ${row.transactionType === "SETORAN" ? "setoran" : "penarikan"} ${rupiah(row.amount.toNumber())} (${row.receiptNumber})`}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <Empty>{empty}</Empty>
        )}
        {rows.length > 0 && footer}
      </div>
    </Panel>
  );
}
