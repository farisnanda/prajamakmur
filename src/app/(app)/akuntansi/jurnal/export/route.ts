import type { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { getCurrentSession } from "@/lib/auth";
import { KOPERASI_NAME, MAX_EXPORT_ROWS } from "@/lib/ledger/export/shared";
import {
  formatPeriodLabel,
  handleJurnalExport,
  type JurnalExportFilter,
} from "@/lib/ledger/export/jurnal";
import { jakartaDayEnd, jakartaDayStart, todayJakarta } from "@/lib/ledger/period";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

async function loadJournalsForExport(filter: JurnalExportFilter) {
  const transactionDate =
    filter.from || filter.to
      ? {
          gte: filter.from ? jakartaDayStart(filter.from) : undefined,
          lte: filter.to ? jakartaDayEnd(filter.to) : undefined,
        }
      : undefined;

  const journals = await prisma.journal.findMany({
    where: {
      transactionDate,
      OR: filter.q
        ? [
            { referenceNo: { contains: filter.q, mode: "insensitive" } },
            { description: { contains: filter.q, mode: "insensitive" } },
          ]
        : undefined,
    },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    take: MAX_EXPORT_ROWS + 1,
    include: {
      details: {
        include: { account: { select: { name: true } } },
        orderBy: [{ debit: "desc" }, { accountCode: "asc" }],
      },
    },
  });

  return journals.map((j) => ({
    transactionDate: j.transactionDate,
    referenceNo: j.referenceNo,
    description: j.description,
    sourceType: j.sourceType,
    details: j.details.map((d) => ({
      accountCode: d.accountCode,
      accountName: d.account.name,
      debit: d.debit,
      credit: d.credit,
    })),
  }));
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  return handleJurnalExport(
    {
      q: sp.get("q"),
      from: sp.get("from"),
      to: sp.get("to"),
    },
    {
      getSession: () => getCurrentSession(),
      loadJournals: loadJournalsForExport,
      audit: (filter, count) =>
        audit({
          action: "JURNAL_EXPORT",
          summary: `Unduh Jurnal Umum (${formatPeriodLabel(filter.from, filter.to)}, ${count} jurnal)`,
          entity: "Journal",
        }),
      today: todayJakarta,
      koperasi: KOPERASI_NAME,
      roles: REPORT_ROLES,
      onError: (error, filter) => logError("jurnal-export", error, filter),
    },
  );
}
