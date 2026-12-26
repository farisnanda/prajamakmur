import { SavingsTransactionType, SavingsType } from "@prisma/client";
import { ANY_ROLE, ok, pageMeta, parseBool, parseDateRange, parseEnum, parsePaging, route, scopedMemberId } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/**
 * GET /api/v1/savings?memberId=&type=&transactionType=&from=&to=&includeVoided=&page=&perPage=
 * Anggota biasa otomatis dibatasi ke simpanannya sendiri.
 */
export const GET = route(ANY_ROLE, async ({ user, sp }) => {
  const paging = parsePaging(sp);
  const own = await scopedMemberId(user);
  const range = parseDateRange(sp);
  const type = parseEnum(sp, "type", Object.values(SavingsType));
  const transactionType = parseEnum(sp, "transactionType", Object.values(SavingsTransactionType));
  const where = {
    ...(parseBool(sp, "includeVoided") ? {} : { voidedAt: null }),
    ...(own ? { memberId: own } : sp.get("memberId") ? { memberId: sp.get("memberId")! } : {}),
    ...(type ? { savingsType: type } : {}),
    ...(transactionType ? { transactionType } : {}),
    ...(range ? { transactionDate: range } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.savingsTransaction.findMany({
      where,
      select: {
        id: true, receiptNumber: true, memberId: true, savingsType: true, transactionType: true,
        amount: true, transactionDate: true, periodKey: true, note: true, voidedAt: true,
        member: { select: { name: true, memberNumber: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { id: "desc" }],
      skip: paging.skip,
      take: paging.perPage,
    }),
    prisma.savingsTransaction.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
