import { getServerSession } from "next-auth";
import type { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { authOptions } from "@/lib/auth";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";
import { handleTagihanExport } from "@/lib/tagihan/export";
import { loadTagihan } from "@/lib/tagihan/load";

const KOPERASI_NAME = "Koperasi Praja Makmur";

export async function GET(request: NextRequest) {
  return handleTagihanExport(request.nextUrl.searchParams.get("periode"), {
    getSession: () => getServerSession(authOptions),
    loadRows: (period) => loadTagihan(prisma, period),
    audit: (period, count) =>
      audit({ action: "TAGIHAN_EXPORT", summary: `Unduh tagihan potongan gaji ${period} (${count} anggota)`, entity: "Tagihan", entityId: period }),
    koperasi: KOPERASI_NAME,
    roles: REPORT_ROLES,
    onError: (error, period) => logError("tagihan-export", error, { period }),
  });
}
