import { STAFF_ROLES, ok, route } from "@/server/api/http";
import { prisma } from "@/server/prisma";

/** GET /api/v1/accounts — bagan akun (tanpa paginasi; jumlahnya kecil). ?includeInactive=true untuk semua. */
export const GET = route(STAFF_ROLES, async ({ sp }) => {
  const rows = await prisma.account.findMany({
    where: sp.get("includeInactive") === "true" ? {} : { isActive: true },
    select: { code: true, name: true, category: true, normalBalance: true, reportType: true, isActive: true },
    orderBy: { code: "asc" },
  });
  return ok(rows);
});
