import { getServerSession } from "next-auth";
import type { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { authOptions } from "@/lib/auth";
import { handleNeracaExport } from "@/lib/ledger/exportNeraca";
import { jakartaDayEnd, todayJakarta } from "@/lib/ledger/period";
import { loadBalanceSheet } from "@/lib/ledger/reports";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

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
