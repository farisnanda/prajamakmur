import { ApiError, STAFF_ROLES, ok, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/members/{id} — detail anggota + saldo simpanan per jenis (tanpa transaksi batal). */
export const GET = route<{ id: string }>(STAFF_ROLES, async ({ params }) => {
  const member = await prisma.member.findUnique({
    where: { id: params.id },
    select: {
      id: true, memberNumber: true, employeeNumber: true, name: true, employmentStatus: true,
      phone: true, address: true, joinedAt: true, isActive: true,
    },
  });
  if (!member) throw new ApiError(404, "NOT_FOUND", "Anggota tidak ditemukan.");
  const groups = await prisma.savingsTransaction.groupBy({
    by: ["savingsType", "transactionType"],
    where: { memberId: member.id, voidedAt: null },
    _sum: { amount: true },
  });
  const balance = { POKOK: 0, WAJIB: 0, SUKARELA: 0 } as Record<string, number>;
  for (const g of groups) {
    const v = g._sum.amount?.toNumber() ?? 0;
    balance[g.savingsType] += g.transactionType === "SETORAN" ? v : -v;
  }
  return ok({ ...member, savingsBalance: balance });
});
