import { getServerSession } from "next-auth";
import type { NextRequest } from "next/server";
import { audit } from "@/server/audit";
import { authOptions } from "@/server/auth";
import { handleNeracaExport } from "@/server/ledger/exportNeraca";
import { jakartaDayEnd, todayJakarta } from "@/server/ledger/period";
import { loadBalanceSheet } from "@/server/ledger/reports";
import { REPORT_ROLES } from "@/server/ledger/roles";
import { logError } from "@/server/logger";
import { prisma } from "@/server/prisma";

// The app has no per-tenant name setting; the UI uses this fixed name.
const KOPERASI_NAME = "Koperasi Praja Makmur";

export async function GET(request: NextRequest) {
  return handleNeracaExport(request.nextUrl.searchParams.get("tanggal"), {
    getSession: () => getServerSession(authOptions),
    loadSheet: (tanggal) => loadBalanceSheet(prisma, jakartaDayEnd(tanggal)),
    audit: (tanggal) =>
      audit({ action: "NERACA_EXPORT", summary: `Unduh Neraca per ${tanggal} (Excel)`, entity: "Neraca", entityId: tanggal }),
    today: todayJakarta,
    koperasi: KOPERASI_NAME,
    roles: REPORT_ROLES,
    onError: (error, tanggal) => logError("neraca-export", error, { tanggal }),
  });
}
