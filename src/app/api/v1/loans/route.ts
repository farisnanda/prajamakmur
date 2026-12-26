import { LoanStatus } from "@prisma/client";
import { ANY_ROLE, ok, pageMeta, parseEnum, parsePaging, route, scopedMemberId } from "@/server/api/http";
import { prisma } from "@/server/prisma";

export const LOAN_SELECT = {
  id: true, loanNumber: true, memberId: true, principalAmount: true, interestRate: true, tenureMonths: true,
  monthlyPayment: true, purpose: true, status: true, applicationDate: true, disbursedAt: true,
  startDate: true, dueDate: true, rejectionNote: true,
  member: { select: { name: true, memberNumber: true } },
} as const;

/** GET /api/v1/loans?memberId=&status=&page=&perPage= — anggota biasa dibatasi ke pinjamannya sendiri. */
export const GET = route(ANY_ROLE, async ({ user, sp }) => {
  const paging = parsePaging(sp);
  const own = await scopedMemberId(user);
  const status = parseEnum(sp, "status", Object.values(LoanStatus));
  const where = {
    ...(own ? { memberId: own } : sp.get("memberId") ? { memberId: sp.get("memberId")! } : {}),
    ...(status ? { status } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.loan.findMany({ where, select: LOAN_SELECT, orderBy: [{ applicationDate: "desc" }, { id: "desc" }], skip: paging.skip, take: paging.perPage }),
    prisma.loan.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
