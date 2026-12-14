import type { PrismaClient } from "@prisma/client";
import { buildTagihanRows, type TagihanRow } from "./compute";

/** Reads the billing inputs for one period (YYYY-MM) and returns the rows to deduct. */
export async function loadTagihan(db: PrismaClient, period: string): Promise<TagihanRow[]> {
  const [setting, members, wajibPaid, loans] = await Promise.all([
    db.savingsSetting.findUnique({ where: { id: "default" } }),
    db.member.findMany({
      where: { isActive: true },
      select: { id: true, memberNumber: true, employeeNumber: true, name: true, employmentStatus: true },
    }),
    db.savingsTransaction.findMany({
      where: { savingsType: "WAJIB", transactionType: "SETORAN", periodKey: period, voidedAt: null },
      select: { memberId: true },
    }),
    db.loan.findMany({
      where: { status: "ACTIVE", monthlyPayment: { not: null }, member: { isActive: true } },
      select: {
        memberId: true,
        monthlyPayment: true,
        tenureMonths: true,
        payments: { select: { amount: true, periodKey: true } },
      },
    }),
  ]);

  return buildTagihanRows({
    members,
    wajibPaidMemberIds: new Set(wajibPaid.map((t) => t.memberId)),
    setting: {
      mandatoryPns: setting?.mandatoryPnsAmount.toNumber() ?? 300_000,
      mandatoryPppk: setting?.mandatoryPppkAmount.toNumber() ?? 200_000,
    },
    loans: loans.map((l) => ({
      memberId: l.memberId,
      monthlyPayment: l.monthlyPayment?.toNumber() ?? 0,
      tenureMonths: l.tenureMonths,
      paid: l.payments.reduce((s, p) => s + p.amount.toNumber(), 0),
      paidThisPeriod: l.payments.some((p) => p.periodKey === period),
    })),
  });
}
