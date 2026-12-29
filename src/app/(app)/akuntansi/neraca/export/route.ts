import type { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { getCurrentSession } from "@/lib/auth";
import { KOPERASI_NAME } from "@/lib/ledger/export/shared";
import { handleNeracaExport } from "@/lib/ledger/export/neraca";
import { jakartaDayEnd, todayJakarta } from "@/lib/ledger/period";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { loadBalanceSheet } from "@/lib/ledger/reports";
import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  return handleNeracaExport(request.nextUrl.searchParams.get("tanggal"), {
    getSession: () => getCurrentSession(),
    loadSheet: (tanggal) => loadBalanceSheet(prisma, jakartaDayEnd(tanggal)),
    audit: (tanggal) =>
      audit({ action: "NERACA_EXPORT", summary: `Unduh Neraca per ${tanggal} (Excel)`, entity: "Neraca", entityId: tanggal }),
    today: todayJakarta,
    koperasi: KOPERASI_NAME,
    roles: REPORT_ROLES,
    onError: (error, tanggal) => logError("neraca-export", error, { tanggal }),
  });
}
