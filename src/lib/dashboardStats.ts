import type {
  LoanStatus,
  SavingsTransactionType,
  SavingsType,
} from "@prisma/client";
import { formatMonthShort } from "@/lib/format";

export type TrendPoint = {
  key: string;
  label: string;
  savings: number;
  inflow: number;
  outflow: number;
};

export type MonthlySavingsRow = {
  ym: string;
  net: number | string | null;
};

export type MonthlyCashRow = {
  ym: string;
  type: "INFLOW" | "OUTFLOW";
  total: number | string | null;
};

export const monthKeyOf = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

/** Membangun deret tren 12 bulan terakhir dalam satu pass O(N) dari hasil agregasi bulanan. */
export function buildMonthlyTrend(
  now: Date,
  savingsRows: MonthlySavingsRow[],
  cashRows: MonthlyCashRow[],
): TrendPoint[] {
  const savingsByMonth = new Map<string, number>();
  for (const row of savingsRows) {
    savingsByMonth.set(row.ym, Number(row.net ?? 0));
  }

  const inflowByMonth = new Map<string, number>();
  const outflowByMonth = new Map<string, number>();
  for (const row of cashRows) {
    const amount = Number(row.total ?? 0);
    if (row.type === "INFLOW") {
      inflowByMonth.set(row.ym, (inflowByMonth.get(row.ym) ?? 0) + amount);
    } else {
      outflowByMonth.set(row.ym, (outflowByMonth.get(row.ym) ?? 0) + amount);
    }
  }

  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    const key = monthKeyOf(date);
    return {
      key,
      label: formatMonthShort(date),
      savings: savingsByMonth.get(key) ?? 0,
      inflow: inflowByMonth.get(key) ?? 0,
      outflow: outflowByMonth.get(key) ?? 0,
    };
  });
}

export type SavingsGroup = {
  savingsType: SavingsType;
  transactionType: SavingsTransactionType;
  _sum: { amount: { toNumber(): number } | null };
};

export type LoanGroup = {
  status: LoanStatus;
  _count: { _all: number };
  _sum: { principalAmount: { toNumber(): number } | null };
};

export function summarizeSavingsGroups(groups: SavingsGroup[]) {
  const byType: Record<SavingsType, number> = {
    POKOK: 0,
    WAJIB: 0,
    SUKARELA: 0,
  };
  let savingsIn = 0;
  let savingsOut = 0;

  for (const g of groups) {
    const amount = g._sum.amount?.toNumber() ?? 0;
    if (g.transactionType === "SETORAN") {
      savingsIn += amount;
      byType[g.savingsType] += amount;
    } else {
      savingsOut += amount;
      byType[g.savingsType] -= amount;
    }
  }

  const savingBalances = (["POKOK", "WAJIB", "SUKARELA"] as const).map(
    (type) => ({ type, value: byType[type] }),
  );
  return {
    savingBalances,
    totalSavings: byType.POKOK + byType.WAJIB + byType.SUKARELA,
    savingsIn,
    savingsOut,
  };
}

export function summarizeLoanGroups(groups: LoanGroup[]) {
  const counts: Record<LoanStatus, number> = {
    SUBMITTED: 0,
    SALARY_TREASURER_APPROVED: 0,
    FINAL_APPROVED: 0,
    ACTIVE: 0,
    REJECTED: 0,
    LUNAS: 0,
  };
  let activeLoanPrincipal = 0;

  for (const g of groups) {
    counts[g.status] = g._count._all;
    if (g.status === "ACTIVE") {
      activeLoanPrincipal = g._sum.principalAmount?.toNumber() ?? 0;
    }
  }

  const pendingCount =
    counts.SUBMITTED +
    counts.SALARY_TREASURER_APPROVED +
    counts.FINAL_APPROVED;

  return {
    counts,
    activeLoanCount: counts.ACTIVE,
    activeLoanPrincipal,
    pendingCount,
    finalApprovedCount: counts.FINAL_APPROVED,
  };
}
