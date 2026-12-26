import { CashTransactionType } from "@prisma/client";
import { STAFF_ROLES, ok, pageMeta, parseDateRange, parseEnum, parsePaging, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/cash-transactions?type=INFLOW|OUTFLOW&accountId=&from=&to=&page=&perPage= (arus kas) */
export const GET = route(STAFF_ROLES, async ({ sp }) => {
  const paging = parsePaging(sp);
  const range = parseDateRange(sp);
  const type = parseEnum(sp, "type", Object.values(CashTransactionType));
  const where = {
    ...(type ? { type } : {}),
    ...(sp.get("accountId") ? { accountId: sp.get("accountId")! } : {}),
    ...(range ? { transactionDate: range } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.cashTransaction.findMany({
      where,
      select: {
        id: true, reference: true, type: true, amount: true, transactionDate: true, description: true, note: true,
        account: { select: { code: true, name: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { id: "desc" }],
      skip: paging.skip,
      take: paging.perPage,
    }),
    prisma.cashTransaction.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
