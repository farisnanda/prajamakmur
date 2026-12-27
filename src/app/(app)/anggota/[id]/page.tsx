import { ArrowLeft, Landmark, Pencil, PiggyBank, Wallet } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Topbar } from "@/components/layout/Topbar";
import {
  MemberLoansTab,
  remainingLoanPrincipal,
} from "@/components/members/detail/MemberLoansTab";
import { MemberSavingsTab } from "@/components/members/detail/MemberSavingsTab";
import { DescriptionItem } from "@/components/shared/DescriptionItem";
import { PageMain } from "@/components/shared/PageMain";
import { StatCard } from "@/components/shared/StatCard";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FINANCE_ROLES, hasRole, requirePageSession } from "@/lib/auth";
import { summarizeSavingsGroups } from "@/lib/dashboard";
import {
  formatDate as date,
  formatRupiah as rupiah,
  localToday,
} from "@/lib/format";
import { clampPage, pageWindow, parsePage } from "@/lib/listing";
import { prisma } from "@/lib/prisma";
import { loadPendingIds } from "@/lib/voiding/requests";

const employmentLabels = {
  PNS: "PNS",
  PPPK: "PPPK",
  PPPK_PARUH_WAKTU: "PPPK Paruh Waktu",
};

const tabs = [
  { key: "pinjaman", label: "Pinjaman" },
  { key: "simpanan", label: "Simpanan" },
] as const;

const savingsSelect = {
  id: true,
  receiptNumber: true,
  transactionType: true,
  amount: true,
  transactionDate: true,
  periodKey: true,
  voidedAt: true,
} as const;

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
  const session = await requirePageSession({ disallowRoles: ["ANGGOTA"] });
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const tab = query.tab === "simpanan" ? "simpanan" : "pinjaman";

  const [member, savingsGroups] = await Promise.all([
    prisma.member.findUnique({ where: { id } }),
    prisma.savingsTransaction.groupBy({
      by: ["savingsType", "transactionType"],
      where: { memberId: id, voidedAt: null },
      _sum: { amount: true },
    }),
  ]);
  if (!member) notFound();

  const { savingBalances } = summarizeSavingsGroups(savingsGroups);
  const savingsByType = new Map(savingBalances.map((x) => [x.type, x.value]));
  const principalSavings = savingsByType.get("POKOK") ?? 0;
  const mandatorySavings = savingsByType.get("WAJIB") ?? 0;
  const voluntarySavings = savingsByType.get("SUKARELA") ?? 0;

  const canManageTransactions = hasRole(session.user.role, FINANCE_ROLES);
  const detailPath = `/anggota/${member.id}`;
  const baseQuery = {
    tab,
    lp: query.lp,
    pp: query.pp,
    wp: query.wp,
    sp: query.sp,
  };

  let activeLoanCount = 0;
  let outstanding = 0;
  let tabContent: React.ReactNode;

  if (tab === "pinjaman") {
    const [activeLoans, pendingLoans, totalLoans] = await Promise.all([
      prisma.loan.findMany({
        where: { memberId: id, status: "ACTIVE" },
        orderBy: { applicationDate: "desc" },
        include: { payments: { orderBy: { installmentNumber: "asc" } } },
      }),
      prisma.loan.findMany({
        where: {
          memberId: id,
          status: {
            in: ["SUBMITTED", "SALARY_TREASURER_APPROVED", "FINAL_APPROVED"],
          },
        },
        orderBy: { applicationDate: "desc" },
        select: { id: true, loanNumber: true },
      }),
      prisma.loan.count({ where: { memberId: id } }),
    ]);

    const loansPage = clampPage(parsePage(query.lp), totalLoans);
    const loanHistory = totalLoans
      ? await prisma.loan.findMany({
          where: { memberId: id },
          orderBy: [{ applicationDate: "desc" }, { id: "asc" }],
          ...pageWindow(loansPage),
          select: {
            id: true,
            loanNumber: true,
            purpose: true,
            applicationDate: true,
            principalAmount: true,
            tenureMonths: true,
            monthlyPayment: true,
            status: true,
            rejectionNote: true,
          },
        })
      : [];

    activeLoanCount = activeLoans.length;
    outstanding = activeLoans.reduce(
      (sum, loan) => sum + remainingLoanPrincipal(loan),
      0,
    );

    tabContent = (
      <MemberLoansTab
        memberId={member.id}
        memberIsActive={member.isActive}
        canAddLoan={canManageTransactions}
        activeLoans={activeLoans}
        pendingLoans={pendingLoans}
        loanHistory={loanHistory}
        totalLoans={totalLoans}
        loansPage={loansPage}
        detailPath={detailPath}
        paginationQuery={{ ...baseQuery, lp: undefined }}
      />
    );
  } else {
    const [activeLoans, paidPrincipals, savingsSetting, rowCounts] =
      await Promise.all([
        prisma.loan.findMany({
          where: { memberId: id, status: "ACTIVE" },
          select: { id: true, principalAmount: true },
        }),
        prisma.loanPayment.groupBy({
          by: ["loanId"],
          where: { loan: { memberId: id, status: "ACTIVE" } },
          _sum: { principalComponent: true },
        }),
        prisma.savingsSetting.findUnique({ where: { id: "default" } }),
        prisma.savingsTransaction.groupBy({
          by: ["savingsType"],
          where: { memberId: id },
          _count: { _all: true },
        }),
      ]);

    const paidByLoan = new Map(
      paidPrincipals.map((row) => [
        row.loanId,
        row._sum.principalComponent?.toNumber() ?? 0,
      ]),
    );
    activeLoanCount = activeLoans.length;
    outstanding = activeLoans.reduce(
      (sum, loan) =>
        sum +
        Math.max(
          loan.principalAmount.toNumber() - (paidByLoan.get(loan.id) ?? 0),
          0,
        ),
      0,
    );

    const countOf = (type: "POKOK" | "WAJIB" | "SUKARELA") =>
      rowCounts.find((r) => r.savingsType === type)?._count._all ?? 0;
    const principalTotalRows = countOf("POKOK");
    const mandatoryTotalRows = countOf("WAJIB");
    const voluntaryTotalRows = countOf("SUKARELA");

    const principalPage = clampPage(parsePage(query.pp), principalTotalRows);
    const mandatoryPage = clampPage(parsePage(query.wp), mandatoryTotalRows);
    const voluntaryPage = clampPage(parsePage(query.sp), voluntaryTotalRows);

    const [principalRows, mandatoryRows, voluntaryRows] = await Promise.all([
      principalTotalRows
        ? prisma.savingsTransaction.findMany({
            where: { memberId: id, savingsType: "POKOK" },
            orderBy: [{ transactionDate: "desc" }, { id: "asc" }],
            ...pageWindow(principalPage),
            select: savingsSelect,
          })
        : [],
      mandatoryTotalRows
        ? prisma.savingsTransaction.findMany({
            where: { memberId: id, savingsType: "WAJIB" },
            orderBy: [{ transactionDate: "desc" }, { id: "asc" }],
            ...pageWindow(mandatoryPage),
            select: savingsSelect,
          })
        : [],
      voluntaryTotalRows
        ? prisma.savingsTransaction.findMany({
            where: { memberId: id, savingsType: "SUKARELA" },
            orderBy: [{ transactionDate: "desc" }, { id: "asc" }],
            ...pageWindow(voluntaryPage),
            select: savingsSelect,
          })
        : [],
    ]);

    const visibleIds = [
      ...principalRows,
      ...mandatoryRows,
      ...voluntaryRows,
    ].map((row) => row.id);
    const pendingVoid = visibleIds.length
      ? await loadPendingIds(prisma, "SIMPANAN", visibleIds)
      : new Set<string>();
    const mandatoryDefault =
      member.employmentStatus === "PNS"
        ? (savingsSetting?.mandatoryPnsAmount.toNumber() ?? 300_000)
        : (savingsSetting?.mandatoryPppkAmount.toNumber() ?? 200_000);

    tabContent = (
      <MemberSavingsTab
        memberId={member.id}
        memberIsActive={member.isActive}
        canAddSavings={canManageTransactions}
        mandatoryDefault={mandatoryDefault}
        today={localToday()}
        detailPath={detailPath}
        baseQuery={baseQuery}
        voidCtx={{ role: session.user.role, pending: pendingVoid }}
        principal={{
          page: principalPage,
          total: principalTotalRows,
          rows: principalRows,
        }}
        mandatory={{
          page: mandatoryPage,
          total: mandatoryTotalRows,
          rows: mandatoryRows,
        }}
        voluntary={{
          page: voluntaryPage,
          total: voluntaryTotalRows,
          rows: voluntaryRows,
        }}
        principalTotal={principalSavings}
        mandatoryTotal={mandatorySavings}
        voluntaryTotal={voluntarySavings}
      />
    );
  }

  return (
    <>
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
            value={String(activeLoanCount)}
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

        {tabContent}
      </PageMain>
    </>
  );
}
