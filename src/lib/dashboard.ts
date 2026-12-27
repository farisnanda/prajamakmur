import { jakartaDayStart } from "@/lib/ledger/period";
import { prisma } from "@/lib/prisma";
import {
  buildMonthlyTrend,
  monthKeyOf,
  summarizeLoanGroups,
  summarizeSavingsGroups,
  type MonthlyCashRow,
  type MonthlySavingsRow,
  type TrendPoint,
} from "./dashboardStats";

export {
  buildMonthlyTrend,
  summarizeLoanGroups,
  summarizeSavingsGroups,
  type MonthlyCashRow,
  type MonthlySavingsRow,
  type TrendPoint,
};

const DASHBOARD_TZ = "Asia/Jakarta";

export async function loadAdminDashboardData(now = new Date()) {
  const firstMonth = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const start = jakartaDayStart(`${monthKeyOf(firstMonth)}-01`);

  const [
    members,
    monthlySavings,
    monthlyCash,
    loanGroups,
    payments12m,
    allPaymentsTotal,
    cashAccounts,
    incomes12m,
    pendingWithdrawals,
    recentSavings,
    allSavings,
    externalCashIn,
    externalCashOut,
  ] = await Promise.all([
    prisma.member.count({ where: { isActive: true } }),
    prisma.$queryRaw<MonthlySavingsRow[]>`
      SELECT
        TO_CHAR(timezone(${DASHBOARD_TZ}, "transactionDate" AT TIME ZONE 'UTC'), 'YYYY-MM') AS ym,
        SUM(CASE WHEN "transactionType" = 'SETORAN' THEN "amount" ELSE -"amount" END)::double precision AS net
      FROM "savings_transactions"
      WHERE "transactionDate" >= ${start} AND "voidedAt" IS NULL
      GROUP BY 1
    `,
    prisma.$queryRaw<MonthlyCashRow[]>`
      SELECT
        TO_CHAR(timezone(${DASHBOARD_TZ}, "transactionDate" AT TIME ZONE 'UTC'), 'YYYY-MM') AS ym,
        "type",
        SUM("amount")::double precision AS total
      FROM "cash_transactions"
      WHERE "transactionDate" >= ${start}
      GROUP BY 1, 2
    `,
    prisma.loan.groupBy({
      by: ["status"],
      _count: { _all: true },
      _sum: { principalAmount: true },
    }),
    prisma.loanPayment.aggregate({
      where: { paymentDate: { gte: start } },
      _sum: { amount: true },
    }),
    prisma.loanPayment.aggregate({
      _sum: { amount: true },
    }),
    prisma.cashAccount.findMany({
      select: { name: true, balance: true },
      orderBy: { name: "asc" },
    }),
    prisma.businessIncome.aggregate({
      where: { recognizedAt: { gte: start } },
      _sum: { amount: true },
    }),
    prisma.savingsWithdrawalRequest.count({ where: { status: "SUBMITTED" } }),
    prisma.savingsTransaction.findMany({
      take: 6,
      where: { voidedAt: null },
      orderBy: { transactionDate: "desc" },
      select: {
        id: true,
        amount: true,
        savingsType: true,
        transactionType: true,
        transactionDate: true,
        member: { select: { name: true, memberNumber: true } },
      },
    }),
    prisma.savingsTransaction.groupBy({
      by: ["savingsType", "transactionType"],
      where: { voidedAt: null },
      _sum: { amount: true },
    }),
    prisma.cashTransaction.aggregate({
      where: {
        type: "INFLOW",
        NOT: [
          { description: { startsWith: "Setoran Simpanan" } },
          { description: { startsWith: "Rekonsiliasi saldo bersih simpanan" } },
        ],
      },
      _sum: { amount: true },
    }),
    prisma.cashTransaction.aggregate({
      where: {
        type: "OUTFLOW",
        NOT: { description: { startsWith: "Penarikan Simpanan" } },
      },
      _sum: { amount: true },
    }),
  ]);

  const trend = buildMonthlyTrend(now, monthlySavings, monthlyCash);
  const { savingBalances, totalSavings, savingsIn, savingsOut } =
    summarizeSavingsGroups(allSavings);
  const loanSummary = summarizeLoanGroups(loanGroups);

  const cashBalance = cashAccounts.reduce(
    (n, x) => n + x.balance.toNumber(),
    0,
  );
  const installmentIn = allPaymentsTotal._sum.amount?.toNumber() ?? 0;
  const installment12m = payments12m._sum.amount?.toNumber() ?? 0;
  const cashIn = externalCashIn._sum.amount?.toNumber() ?? 0;
  const cashOut = externalCashOut._sum.amount?.toNumber() ?? 0;
  const globalIncome = savingsIn + installmentIn + cashIn;
  const globalExpense = savingsOut + cashOut;
  const netFlow = globalIncome - globalExpense;
  const totalIncome = incomes12m._sum.amount?.toNumber() ?? 0;

  return {
    now,
    members,
    trend,
    savingBalances,
    totalSavings,
    loanSummary,
    cashAccountCount: cashAccounts.length,
    cashBalance,
    totalManagedAssets: cashBalance,
    globalIncome,
    globalExpense,
    netFlow,
    totalIncome,
    installment12m,
    pendingWithdrawals,
    recentSavings,
  };
}
