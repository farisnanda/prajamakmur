import type { NextRequest } from "next/server";
import { audit } from "@/lib/audit";
import { getCurrentSession } from "@/lib/auth";
import { KOPERASI_NAME, MAX_EXPORT_ROWS } from "@/lib/ledger/export/shared";
import {
  type ArusKasExportFilter,
  handleArusKasExport,
} from "@/lib/ledger/export/arusKas";
import { formatPeriodLabel } from "@/lib/ledger/export/jurnal";
import {
  jakartaDayEnd,
  jakartaDayStart,
  todayJakarta,
} from "@/lib/ledger/period";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { logError } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

async function loadArusKasForExport(filter: ArusKasExportFilter) {
  const transactionDate =
    filter.from || filter.to
      ? {
          gte: filter.from ? jakartaDayStart(filter.from) : undefined,
          lte: filter.to ? jakartaDayEnd(filter.to) : undefined,
        }
      : undefined;

  const [accounts, txs] = await Promise.all([
    prisma.cashAccount.findMany({
      select: { id: true, name: true, balance: true },
      orderBy: { name: "asc" },
    }),
    prisma.cashTransaction.findMany({
      where: {
        accountId: filter.accountId,
        type: filter.type,
        transactionDate,
        OR: filter.q
          ? [
              { description: { contains: filter.q, mode: "insensitive" } },
              { reference: { contains: filter.q, mode: "insensitive" } },
            ]
          : undefined,
      },
      select: {
        transactionDate: true,
        reference: true,
        type: true,
        description: true,
        amount: true,
        account: { select: { name: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      take: MAX_EXPORT_ROWS + 1,
    }),
  ]);

  return {
    accounts,
    txs: txs.map((t) => ({
      transactionDate: t.transactionDate,
      reference: t.reference,
      accountName: t.account.name,
      type: t.type,
      description: t.description,
      amount: t.amount,
    })),
  };
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  return handleArusKasExport(
    {
      q: sp.get("q"),
      from: sp.get("from"),
      to: sp.get("to"),
      accountId: sp.get("accountId"),
      type: sp.get("type"),
    },
    {
      getSession: () => getCurrentSession(),
      loadData: loadArusKasForExport,
      audit: (filter, count) =>
        audit({
          action: "ARUS_KAS_EXPORT",
          summary: `Unduh Arus Kas Tercatat (${formatPeriodLabel(filter.from, filter.to)}, ${count} transaksi)`,
          entity: "CashTransaction",
        }),
      today: todayJakarta,
      koperasi: KOPERASI_NAME,
      roles: REPORT_ROLES,
      onError: (error, filter) => logError("arus-kas-export", error, filter),
    },
  );
}
