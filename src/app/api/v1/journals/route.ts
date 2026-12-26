import { STAFF_ROLES, ok, pageMeta, parseDateRange, parsePaging, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/journals?sourceType=&accountCode=&from=&to=&page=&perPage= (jurnal beserta baris debit/kredit) */
export const GET = route(STAFF_ROLES, async ({ sp }) => {
  const paging = parsePaging(sp);
  const range = parseDateRange(sp);
  const where = {
    ...(sp.get("sourceType") ? { sourceType: sp.get("sourceType")!.slice(0, 40) } : {}),
    ...(sp.get("accountCode") ? { details: { some: { accountCode: sp.get("accountCode")!.slice(0, 10) } } } : {}),
    ...(range ? { transactionDate: range } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.journal.findMany({
      where,
      select: {
        id: true, referenceNo: true, transactionDate: true, description: true, sourceType: true, sourceId: true,
        details: { select: { accountCode: true, debit: true, credit: true, cashFlowCategory: true }, orderBy: { id: "asc" } },
      },
      orderBy: [{ transactionDate: "desc" }, { id: "desc" }],
      skip: paging.skip,
      take: paging.perPage,
    }),
    prisma.journal.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
