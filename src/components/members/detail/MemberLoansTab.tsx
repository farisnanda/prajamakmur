import { RunningLoanForm } from "@/components/members/RunningLoanForm";
import { DescriptionItem } from "@/components/shared/DescriptionItem";
import { Pagination } from "@/components/shared/Pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate as date, formatRupiah as rupiah } from "@/lib/format";
import { Empty, Panel } from "./MemberDetailPanels";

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

type DecimalLike = { toNumber(): number };

export type ActiveLoanDetail = {
  id: string;
  loanNumber: string;
  purpose: string;
  principalAmount: DecimalLike;
  monthlyPayment: DecimalLike | null;
  interestRate: DecimalLike;
  tenureMonths: number;
  disbursedAt: Date | null;
  startDate: Date | null;
  dueDate: Date | null;
  transferReference: string | null;
  payments: {
    id: string;
    installmentNumber: number;
    paymentDate: Date;
    principalComponent: DecimalLike;
    interestComponent: DecimalLike;
    amount: DecimalLike;
  }[];
};

export type LoanHistoryRow = {
  id: string;
  loanNumber: string;
  purpose: string;
  applicationDate: Date;
  principalAmount: DecimalLike;
  tenureMonths: number;
  monthlyPayment: DecimalLike | null;
  status: string;
  rejectionNote: string | null;
};

export function remainingLoanPrincipal(loan: {
  principalAmount: DecimalLike;
  payments: { principalComponent: DecimalLike }[];
}) {
  const paid = loan.payments.reduce(
    (total, payment) => total + payment.principalComponent.toNumber(),
    0,
  );
  return Math.max(loan.principalAmount.toNumber() - paid, 0);
}

export function MemberLoansTab({
  memberId,
  memberIsActive,
  canAddLoan,
  activeLoans,
  pendingLoans,
  loanHistory,
  totalLoans,
  loansPage,
  detailPath,
  paginationQuery,
}: {
  memberId: string;
  memberIsActive: boolean;
  canAddLoan: boolean;
  activeLoans: ActiveLoanDetail[];
  pendingLoans: { id: string; loanNumber: string }[];
  loanHistory: LoanHistoryRow[];
  totalLoans: number;
  loansPage: number;
  detailPath: string;
  paginationQuery: Record<string, string | undefined>;
}) {
  return (
    <div className="space-y-6">
      {canAddLoan && memberIsActive && (
        <details className="group rounded-card border border-slate-200/70 bg-card shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-7">
            <span>
              <span className="block text-base font-semibold text-slate-900 sm:text-lg">
                Tambah pinjaman
              </span>
              <span className="mt-0.5 block text-sm text-muted-foreground">
                Catat pinjaman yang sudah berjalan (data dari Excel): jumlah,
                tenor, dan mulai kapan.
              </span>
            </span>
            <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white group-open:bg-slate-200 group-open:text-slate-700">
              <span className="group-open:hidden">+ Tambah</span>
              <span className="hidden group-open:inline">Tutup</span>
            </span>
          </summary>
          <div className="border-t border-slate-100 p-5 sm:p-7">
            <RunningLoanForm memberId={memberId} />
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
              const progress = Math.min((paid / loan.tenureMonths) * 100, 100);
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
                      value={rupiah(remainingLoanPrincipal(loan))}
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
                            <TableHead className="text-right">Pokok</TableHead>
                            <TableHead className="text-right">Bunga</TableHead>
                            <TableHead className="text-right">Total</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {loan.payments.map((payment) => (
                            <TableRow key={payment.id}>
                              <TableCell className="font-semibold text-slate-900">
                                ke-{payment.installmentNumber}
                              </TableCell>
                              <TableCell>{date(payment.paymentDate)}</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {rupiah(payment.principalComponent.toNumber())}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {rupiah(payment.interestComponent.toNumber())}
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
            Ada {pendingLoans.length} pengajuan pinjaman yang masih diproses:{" "}
            {pendingLoans.map((loan) => loan.loanNumber).join(", ")}.
          </p>
        )}
      </Panel>

      <Panel title="Riwayat pinjaman" note="Semua pengajuan, terbaru di atas">
        {totalLoans ? (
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
                {loanHistory.map((loan) => {
                  const status = loanStatus[loan.status];
                  return (
                    <TableRow key={loan.id}>
                      <TableCell>
                        <p className="font-semibold text-slate-900">
                          {loan.loanNumber}
                        </p>
                        <p className="text-xs text-slate-400">{loan.purpose}</p>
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
                        {loan.status === "REJECTED" && loan.rejectionNote && (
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
              query={paginationQuery}
              page={loansPage}
              total={totalLoans}
            />
          </div>
        ) : (
          <Empty>Anggota ini belum pernah mengajukan pinjaman.</Empty>
        )}
      </Panel>
    </div>
  );
}
