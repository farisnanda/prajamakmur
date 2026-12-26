import { VoidStatus, VoidTarget } from "@prisma/client";
import { VOID_VIEW_ROLES, ok, pageMeta, parseEnum, parsePaging, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/void-requests?status=MENUNGGU|DISETUJUI|DITOLAK&targetType=&page=&perPage= */
export const GET = route(VOID_VIEW_ROLES, async ({ sp }) => {
  const paging = parsePaging(sp);
  const status = parseEnum(sp, "status", Object.values(VoidStatus));
  const targetType = parseEnum(sp, "targetType", Object.values(VoidTarget));
  const where = { ...(status ? { status } : {}), ...(targetType ? { targetType } : {}) };
  const [rows, total] = await Promise.all([
    prisma.voidRequest.findMany({
      where,
      select: {
        id: true, targetType: true, targetId: true, reason: true, status: true,
        requestedById: true, requestedAt: true, decidedById: true, decidedAt: true, decisionNote: true,
      },
      orderBy: [{ requestedAt: "desc" }, { id: "desc" }],
      skip: paging.skip,
      take: paging.perPage,
    }),
    prisma.voidRequest.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
