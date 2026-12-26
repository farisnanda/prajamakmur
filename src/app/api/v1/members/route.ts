import { EmploymentStatus } from "@prisma/client";
import { STAFF_ROLES, ok, pageMeta, parseBool, parseEnum, parsePaging, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

const SELECT = {
  id: true,
  memberNumber: true,
  employeeNumber: true,
  name: true,
  employmentStatus: true,
  phone: true,
  address: true,
  joinedAt: true,
  isActive: true,
} as const;

/** GET /api/v1/members?q=&employmentStatus=&includeInactive=&page=&perPage= */
export const GET = route(STAFF_ROLES, async ({ sp }) => {
  const paging = parsePaging(sp);
  const q = sp.get("q")?.trim().slice(0, 100);
  const where = {
    ...(parseBool(sp, "includeInactive") ? {} : { isActive: true }),
    ...(parseEnum(sp, "employmentStatus", Object.values(EmploymentStatus)) ? { employmentStatus: sp.get("employmentStatus") as EmploymentStatus } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { memberNumber: { contains: q, mode: "insensitive" as const } },
            { employeeNumber: { contains: q } },
          ],
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.member.findMany({ where, select: SELECT, orderBy: [{ name: "asc" }, { id: "asc" }], skip: paging.skip, take: paging.perPage }),
    prisma.member.count({ where }),
  ]);
  return ok(rows, pageMeta(paging, total));
});
