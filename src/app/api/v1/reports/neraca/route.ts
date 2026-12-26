import { ApiError, STAFF_ROLES, ok, route } from "@/server/api/http";
import { jakartaDayEnd, parseReportDate, todayJakarta } from "@/server/ledger/period";
import { loadBalanceSheet } from "@/server/ledger/reports";
import { prisma } from "@/server/prisma";

/** GET /api/v1/reports/neraca?tanggal=YYYY-MM-DD (kosong = hari ini) */
export const GET = route(STAFF_ROLES, async ({ sp }) => {
  const raw = sp.get("tanggal");
  const tanggal = raw ? parseReportDate(raw) : todayJakarta();
  if (!tanggal) throw new ApiError(400, "BAD_REQUEST", "Parameter tanggal harus YYYY-MM-DD.");
  const sheet = await loadBalanceSheet(prisma, jakartaDayEnd(tanggal));
  return ok({ tanggal, ...sheet });
});
