import { ANY_ROLE, ApiError, ok, route, scopedMemberId } from "@/server/api/http";
import { prisma } from "@/server/prisma";
import { LOAN_SELECT } from "../route";

/** GET /api/v1/loans/{id} — detail pinjaman + riwayat angsuran. Anggota biasa hanya miliknya (selain itu 404). */
export const GET = route<{ id: string }>(ANY_ROLE, async ({ user, params }) => {
  const own = await scopedMemberId(user);
  const loan = await prisma.loan.findFirst({
    where: { id: params.id, ...(own ? { memberId: own } : {}) },
    select: {
      ...LOAN_SELECT,
      payments: {
        select: {
          id: true, receiptNumber: true, installmentNumber: true, amount: true,
          principalComponent: true, interestComponent: true, paymentDate: true, periodKey: true,
        },
        orderBy: { installmentNumber: "asc" },
      },
    },
  });
  if (!loan) throw new ApiError(404, "NOT_FOUND", "Pinjaman tidak ditemukan.");
  return ok(loan);
});
