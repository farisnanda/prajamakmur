import { getServerSession } from "next-auth";
import type { NextRequest } from "next/server";
import { audit } from "@/server/audit";
import { authOptions } from "@/server/auth";
import { REPORT_ROLES } from "@/server/ledger/roles";
import { logError } from "@/server/logger";
import { prisma } from "@/server/prisma";
import { handleTagihanExport } from "@/server/tagihan/export";
import { loadTagihan } from "@/server/tagihan/load";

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
