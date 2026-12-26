import { Prisma } from "@prisma/client";
import { CUTOFF, IMPORT_DATE, type Balances, type MemberRef, type PlanRow } from "./compute";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export async function loadMembersByNip(db: Db, nips: string[]): Promise<MemberRef[]> {
  if (nips.length === 0) return [];
  return db.member.findMany({
    where: { employeeNumber: { in: nips } },
    select: { id: true, memberNumber: true, employeeNumber: true, name: true, isActive: true },
  });
}

/** Saldo bersih (setoran - penarikan) WAJIB/SUKARELA sebelum CUTOFF, per anggota. */
export async function loadBalances(db: Db, memberIds: string[]): Promise<Balances> {
  const out: Balances = new Map();
  if (memberIds.length === 0) return out;
  const groups: { memberId: string; savingsType: string; transactionType: string; _sum: { amount: unknown } }[] =
    await db.savingsTransaction.groupBy({
      by: ["memberId", "savingsType", "transactionType"],
      where: {
        memberId: { in: memberIds },
        savingsType: { in: ["WAJIB", "SUKARELA"] },
        transactionDate: { lt: CUTOFF },
        voidedAt: null,
      },
      _sum: { amount: true },
    });
  for (const g of groups) {
    const cur = out.get(g.memberId) ?? { wajib: 0, sukarela: 0 };
    const sign = g.transactionType === "PENARIKAN" ? -1 : 1;
    const v = Number(g._sum.amount ?? 0) * sign;
    if (g.savingsType === "WAJIB") cur.wajib += v;
    else cur.sukarela += v;
    out.set(g.memberId, cur);
  }
  for (const [k, v] of out) out.set(k, { wajib: Math.round(v.wajib * 100) / 100, sukarela: Math.round(v.sukarela * 100) / 100 });
  return out;
}

/** Menulis selisih positif. Satu $transaction; nomor bukti yang sudah ada dilewati dan dilaporkan. */
export async function writePlan(db: Db, plan: PlanRow[], userId: string): Promise<{ created: number; skippedExisting: string[] }> {
  const data: Prisma.SavingsTransactionUncheckedCreateInput[] = [];
  for (const p of plan) {
    if (!p.member || !p.receiptNumbers) continue;
    for (const kind of ["wajib", "sukarela"] as const) {
      const d = p[kind];
      if (!d || d.action !== "TAMBAH") continue;
      data.push({
        receiptNumber: p.receiptNumbers[kind],
        memberId: p.member.id,
        savingsType: kind === "wajib" ? "WAJIB" : "SUKARELA",
        transactionType: "SETORAN",
        amount: new Prisma.Decimal(d.delta),
        transactionDate: IMPORT_DATE,
        periodKey: null,
        note: "Saldo per 31 Des 2025 (impor Excel)",
        createdById: userId,
      });
    }
  }
  if (data.length === 0) return { created: 0, skippedExisting: [] };
  return db.$transaction(async (tx: Db) => {
    const existing: { receiptNumber: string }[] = await tx.savingsTransaction.findMany({
      where: { receiptNumber: { in: data.map((d) => d.receiptNumber) } },
      select: { receiptNumber: true },
    });
    const taken = new Set(existing.map((e) => e.receiptNumber));
    const fresh = data.filter((d) => !taken.has(d.receiptNumber));
    const res = fresh.length ? await tx.savingsTransaction.createMany({ data: fresh, skipDuplicates: true }) : { count: 0 };
    return { created: res.count as number, skippedExisting: [...taken] };
  });
}
