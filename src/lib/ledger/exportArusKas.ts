import ExcelJS from "exceljs";
import { toExcelNumber, XLSX_MIME } from "./exportNeraca";
import {
  formatPeriodLabel,
  rangeFilename,
  resolveRangeParams,
} from "./exportJurnal";

/*
 * Riwayat Arus Kas Tercatat -> .xlsx (single sheet). Static numbers only (no formulas). Pure: no DB, no session.
 */

type Money = { toFixed(dp: number): string };

export type CashFlowType = "INFLOW" | "OUTFLOW";

export type ArusKasExportTx = {
  transactionDate: Date;
  reference: string;
  accountName: string;
  type: CashFlowType;
  description: string;
  amount: Money;
};

export type ArusKasAccountSummary = {
  id: string;
  name: string;
  balance: Money;
};

export type ArusKasExportData = {
  txs: ArusKasExportTx[];
  accounts: ArusKasAccountSummary[];
};

export type ArusKasExportFilter = {
  q?: string;
  from?: string;
  to?: string;
  accountId?: string;
  type?: CashFlowType;
};

const dayFmt = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

function setText(cell: ExcelJS.Cell, value: string) {
  cell.value = value;
  cell.numFmt = "@";
}

const GREY = "FFE2E8F0";
const THIN = { style: "thin" as const };

export async function buildArusKasWorkbook(
  data: ArusKasExportData,
  meta: { koperasi: string; filter: ArusKasExportFilter },
): Promise<Buffer> {
  const allAmounts: number[] = [];
  let totalInflow = 0;
  let totalOutflow = 0;

  for (const tx of data.txs) {
    const amount = toExcelNumber(tx.amount);
    allAmounts.push(amount);
    if (tx.type === "INFLOW") totalInflow += amount;
    else totalOutflow += amount;
  }

  let totalBalance = 0;
  for (const acc of data.accounts) {
    const bal = toExcelNumber(acc.balance);
    allAmounts.push(bal);
    totalBalance += bal;
  }

  const cents = allAmounts.some((n) => !Number.isInteger(n));
  const numFmt = cents ? "#,##0.00;[Red](#,##0.00)" : "#,##0;[Red](#,##0)";

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Arus Kas Tercatat", {
    pageSetup: {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
    },
  });

  ws.columns = [
    { width: 14 }, // A Tanggal
    { width: 22 }, // B Referensi
    { width: 24 }, // C Rekening Kas
    { width: 12 }, // D Jenis
    { width: 42 }, // E Keterangan
    { width: 18 }, // F Kas Masuk
    { width: 18 }, // G Kas Keluar
  ];

  let r = 1;
  const banner = (
    text: string,
    opts: { size?: number; bold?: boolean; db?: boolean } = {},
  ) => {
    ws.mergeCells(r, 1, r, 7);
    const c = ws.getCell(r, 1);
    if (opts.db) setText(c, text);
    else c.value = text;
    c.font = { bold: opts.bold ?? false, size: opts.size ?? 11 };
    c.alignment = { horizontal: "center", vertical: "middle" };
    r += 1;
  };

  banner("RIWAYAT ARUS KAS TERCATAT", { size: 14, bold: true });
  banner(meta.koperasi, { bold: true, db: true });

  const filterParts = [formatPeriodLabel(meta.filter.from, meta.filter.to)];
  if (meta.filter.accountId) {
    const matched = data.accounts.find((a) => a.id === meta.filter.accountId);
    filterParts.push(`Rekening: ${matched?.name ?? meta.filter.accountId}`);
  }
  if (meta.filter.type) {
    filterParts.push(
      `Jenis: ${meta.filter.type === "INFLOW" ? "Kas Masuk" : "Kas Keluar"}`,
    );
  }
  if (meta.filter.q) filterParts.push(`Pencarian: "${meta.filter.q}"`);
  banner(filterParts.join(" | "), { db: true });
  r += 1;

  const headerRow = r;
  const headers = [
    "Tanggal",
    "Referensi",
    "Rekening Kas",
    "Jenis",
    "Keterangan",
    "Kas Masuk (Rp)",
    "Kas Keluar (Rp)",
  ];
  headers.forEach((title, idx) => {
    const cell = ws.getCell(headerRow, idx + 1);
    cell.value = title;
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
    cell.alignment = {
      horizontal: idx === 5 || idx === 6 ? "right" : "left",
      vertical: "middle",
    };
    cell.border = { top: THIN, bottom: THIN };
  });
  ws.views = [{ state: "frozen", ySplit: headerRow }];
  r += 1;

  if (data.txs.length === 0) {
    ws.mergeCells(r, 1, r, 7);
    const empty = ws.getCell(r, 1);
    empty.value = "Tidak ada transaksi arus kas untuk filter yang dipilih.";
    empty.font = { italic: true, color: { argb: "FF64748B" } };
    empty.alignment = { horizontal: "center" };
    r += 1;
  } else {
    for (const tx of data.txs) {
      const amount = toExcelNumber(tx.amount);
      setText(ws.getCell(r, 1), dayFmt.format(tx.transactionDate));
      setText(ws.getCell(r, 2), tx.reference);
      setText(ws.getCell(r, 3), tx.accountName);
      setText(ws.getCell(r, 4), tx.type === "INFLOW" ? "Masuk" : "Keluar");
      setText(ws.getCell(r, 5), tx.description);

      const cIn = ws.getCell(r, 6);
      const cOut = ws.getCell(r, 7);
      if (tx.type === "INFLOW") {
        cIn.value = amount;
        cIn.numFmt = numFmt;
      } else {
        cOut.value = amount;
        cOut.numFmt = numFmt;
      }
      cIn.alignment = { horizontal: "right" };
      cOut.alignment = { horizontal: "right" };
      r += 1;
    }
  }

  const lastDataRow = Math.max(headerRow, r - 1);

  ws.mergeCells(r, 1, r, 5);
  ws.getCell(r, 1).value = `TOTAL (${data.txs.length} transaksi)`;
  const cTotIn = ws.getCell(r, 6);
  cTotIn.value = Number(totalInflow.toFixed(2));
  cTotIn.numFmt = numFmt;
  cTotIn.alignment = { horizontal: "right" };

  const cTotOut = ws.getCell(r, 7);
  cTotOut.value = Number(totalOutflow.toFixed(2));
  cTotOut.numFmt = numFmt;
  cTotOut.alignment = { horizontal: "right" };

  for (let col = 1; col <= 7; col += 1) {
    const cell = ws.getCell(r, col);
    cell.font = { bold: true };
    cell.border = { top: THIN, bottom: { style: "double" } };
  }
  r += 1;

  ws.mergeCells(r, 1, r, 5);
  ws.getCell(r, 1).value = "SELISIH BERSIH (MASUK - KELUAR)";
  ws.mergeCells(r, 6, r, 7);
  const cNet = ws.getCell(r, 6);
  cNet.value = Number((totalInflow - totalOutflow).toFixed(2));
  cNet.numFmt = numFmt;
  cNet.alignment = { horizontal: "right" };
  ws.getCell(r, 1).font = { bold: true };
  cNet.font = { bold: true };
  r += 2;

  if (data.accounts.length > 0) {
    ws.mergeCells(r, 1, r, 7);
    const sec = ws.getCell(r, 1);
    sec.value = "RINGKASAN SALDO REKENING KAS SAAT INI";
    sec.font = { bold: true };
    for (let col = 1; col <= 7; col += 1) {
      ws.getCell(r, col).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: GREY },
      };
    }
    r += 1;

    for (const acc of data.accounts) {
      ws.mergeCells(r, 1, r, 5);
      setText(ws.getCell(r, 1), acc.name);
      ws.mergeCells(r, 6, r, 7);
      const cBal = ws.getCell(r, 6);
      cBal.value = toExcelNumber(acc.balance);
      cBal.numFmt = numFmt;
      cBal.alignment = { horizontal: "right" };
      r += 1;
    }

    ws.mergeCells(r, 1, r, 5);
    ws.getCell(r, 1).value = "TOTAL SALDO KAS";
    ws.mergeCells(r, 6, r, 7);
    const cTotBal = ws.getCell(r, 6);
    cTotBal.value = Number(totalBalance.toFixed(2));
    cTotBal.numFmt = numFmt;
    cTotBal.alignment = { horizontal: "right" };
    for (let col = 1; col <= 7; col += 1) {
      const cell = ws.getCell(r, col);
      cell.font = { bold: true };
      cell.border = { top: THIN, bottom: { style: "double" } };
    }
  }

  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: lastDataRow, column: 7 },
  };
  ws.pageSetup.printArea = `A1:G${r}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type ArusKasExportDeps = {
  getSession: () => Promise<{ user: { role: string } } | null>;
  loadData: (filter: ArusKasExportFilter) => Promise<ArusKasExportData>;
  audit: (filter: ArusKasExportFilter, count: number) => Promise<void>;
  today: () => string;
  koperasi: string;
  roles: readonly string[];
  onError?: (error: unknown, filter: ArusKasExportFilter) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) =>
  Response.json({ error }, { status, headers: NO_STORE });

/** Request decision for GET /akuntansi/arus-kas/export (all I/O injected so it is unit-testable). */
export async function handleArusKasExport(
  params: {
    q: string | null;
    from: string | null;
    to: string | null;
    accountId: string | null;
    type: string | null;
  },
  deps: ArusKasExportDeps,
): Promise<Response> {
  const session = await deps.getSession();
  if (!session) return fail(401, "Belum masuk.");
  if (!deps.roles.includes(session.user.role))
    return fail(403, "Tidak diizinkan.");

  const range = resolveRangeParams(params.from, params.to);
  if (!range.ok) return fail(400, range.error);

  const rawType = params.type?.trim() ?? "";
  let type: CashFlowType | undefined;
  if (rawType) {
    if (rawType !== "INFLOW" && rawType !== "OUTFLOW") {
      return fail(400, "Jenis transaksi tidak valid.");
    }
    type = rawType;
  }

  const filter: ArusKasExportFilter = {
    q: params.q?.trim() || undefined,
    from: range.from,
    to: range.to,
    accountId: params.accountId?.trim() || undefined,
    type,
  };

  let data: ArusKasExportData;
  let file: Buffer;
  try {
    data = await deps.loadData(filter);
    file = await buildArusKasWorkbook(data, { koperasi: deps.koperasi, filter });
  } catch (error) {
    deps.onError?.(error, filter);
    return fail(500, "Gagal membuat file Excel.");
  }

  await deps.audit(filter, data.txs.length);
  const filename = rangeFilename(
    "arus-kas",
    filter.from,
    filter.to,
    deps.today(),
  );
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(file.length),
      ...NO_STORE,
    },
  });
}
