import { OperationalExpenseCategory } from "@prisma/client";
import { STAFF_ROLES, ok, pageMeta, parseBool, parseDateRange, parseEnum, parsePaging, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/expenses?category=&from=&to=&includeVoided=&page=&perPage= (belanja operasional dan pemakaian dana) */
export const GET = route(STAFF_ROLES, async ({ sp }) => {
  const paging = parsePaging(sp);
  const range = parseDateRange(sp);
  const category = parseEnum(sp, "category", Object.values(OperationalExpenseCategory));
  const where = {
    ...(parseBool(sp, "includeVoided") ? {} : { voidedAt: null }),
    ...(category ? { category } : {}),
    ...(range ? { transactionDate: range } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.operationalExpense.findMany({
      where,
      select: {
        id: true, expenseNumber: true, category: true, amount: true, transactionDate: true,
        recipient: true, description: true, note: true, voidedAt: true,
        account: { select: { code: true, name: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { id: "desc" }],
      skip: paging.skip,
      take: paging.perPage,
    }),
    prisma.operationalExpense.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
