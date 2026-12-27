import ExcelJS from "exceljs";
import { toExcelNumber, XLSX_MIME } from "./exportNeraca";
import { formatReportDate, parseReportDate } from "./period";

/*
 * Jurnal Umum -> .xlsx (single sheet). Static numbers only (no formulas). Pure: no DB, no session.
 */

type Money = { toFixed(dp: number): string };

export type JurnalExportDetail = {
  accountCode: string;
  accountName: string;
  debit: Money;
  credit: Money;
};

export type JurnalExportRow = {
  transactionDate: Date;
  referenceNo: string;
  description: string;
  sourceType: string;
  details: JurnalExportDetail[];
};

export type JurnalExportFilter = {
  q?: string;
  from?: string;
  to?: string;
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

export function resolveRangeParams(
  rawFrom: string | null,
  rawTo: string | null,
): { ok: true; from?: string; to?: string } | { ok: false; error: string } {
  const fromTrim = rawFrom?.trim() ?? "";
  const toTrim = rawTo?.trim() ?? "";
  const from = fromTrim ? parseReportDate(fromTrim) : undefined;
  const to = toTrim ? parseReportDate(toTrim) : undefined;
  if (from === null || to === null) {
    return { ok: false, error: "Tanggal tidak valid (format YYYY-MM-DD)." };
  }
  if (from && to && from > to) {
    return {
      ok: false,
      error: "Tanggal mulai tidak boleh melebihi tanggal akhir.",
    };
  }
  return { ok: true, from, to };
}

export function rangeFilename(
  prefix: string,
  from: string | undefined,
  to: string | undefined,
  today: string,
): string {
  if (from && to) return `${prefix}-${from}_sd_${to}.xlsx`;
  if (from) return `${prefix}-dari-${from}.xlsx`;
  if (to) return `${prefix}-sampai-${to}.xlsx`;
  if (parseReportDate(today) === null) throw new Error("Tanggal tidak valid.");
  return `${prefix}-${today}.xlsx`;
}

export function formatPeriodLabel(from?: string, to?: string): string {
  if (from && to) return `Periode ${formatReportDate(from)} s.d. ${formatReportDate(to)}`;
  if (from) return `Mulai ${formatReportDate(from)}`;
  if (to) return `Sampai ${formatReportDate(to)}`;
  return "Semua Periode";
}

const GREY = "FFE2E8F0";
const THIN = { style: "thin" as const };

export async function buildJurnalWorkbook(
  journals: JurnalExportRow[],
  meta: { koperasi: string; filter: JurnalExportFilter },
): Promise<Buffer> {
  const allAmounts: number[] = [];
  let totalDebit = 0;
  let totalCredit = 0;
  let detailCount = 0;

  for (const j of journals) {
    for (const d of j.details) {
      const debit = toExcelNumber(d.debit);
      const credit = toExcelNumber(d.credit);
      allAmounts.push(debit, credit);
      totalDebit += debit;
      totalCredit += credit;
      detailCount += 1;
    }
  }

  const cents = allAmounts.some((n) => !Number.isInteger(n));
  const numFmt = cents ? "#,##0.00;[Red](#,##0.00)" : "#,##0;[Red](#,##0)";

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Jurnal Umum", {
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
    { width: 38 }, // C Keterangan
    { width: 12 }, // D Kode Akun
    { width: 32 }, // E Nama Akun
    { width: 18 }, // F Debit
    { width: 18 }, // G Kredit
    { width: 18 }, // H Sumber
  ];

  let r = 1;
  const banner = (
    text: string,
    opts: { size?: number; bold?: boolean; db?: boolean } = {},
  ) => {
    ws.mergeCells(r, 1, r, 8);
    const c = ws.getCell(r, 1);
    if (opts.db) setText(c, text);
    else c.value = text;
    c.font = { bold: opts.bold ?? false, size: opts.size ?? 11 };
    c.alignment = { horizontal: "center", vertical: "middle" };
    r += 1;
  };

  banner("JURNAL UMUM", { size: 14, bold: true });
  banner(meta.koperasi, { bold: true, db: true });

  const filterParts = [formatPeriodLabel(meta.filter.from, meta.filter.to)];
  if (meta.filter.q) filterParts.push(`Pencarian: "${meta.filter.q}"`);
  banner(filterParts.join(" | "), { db: true });
  r += 1;

  const headerRow = r;
  const headers = [
    "Tanggal",
    "Referensi",
    "Keterangan",
    "Kode Akun",
    "Nama Akun",
    "Debit (Rp)",
    "Kredit (Rp)",
    "Sumber",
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

  if (journals.length === 0) {
    ws.mergeCells(r, 1, r, 8);
    const empty = ws.getCell(r, 1);
    empty.value = "Tidak ada data jurnal untuk filter yang dipilih.";
    empty.font = { italic: true, color: { argb: "FF64748B" } };
    empty.alignment = { horizontal: "center" };
    r += 1;
  } else {
    for (const j of journals) {
      const dateStr = dayFmt.format(j.transactionDate);
      for (const d of j.details) {
        const debit = toExcelNumber(d.debit);
        const credit = toExcelNumber(d.credit);
        setText(ws.getCell(r, 1), dateStr);
        setText(ws.getCell(r, 2), j.referenceNo);
        setText(ws.getCell(r, 3), j.description);
        setText(ws.getCell(r, 4), d.accountCode);
        setText(ws.getCell(r, 5), d.accountName);

        const cDebit = ws.getCell(r, 6);
        if (debit !== 0) {
          cDebit.value = debit;
          cDebit.numFmt = numFmt;
        }
        cDebit.alignment = { horizontal: "right" };

        const cCredit = ws.getCell(r, 7);
        if (credit !== 0) {
          cCredit.value = credit;
          cCredit.numFmt = numFmt;
        }
        cCredit.alignment = { horizontal: "right" };

        setText(ws.getCell(r, 8), j.sourceType);
        r += 1;
      }
    }
  }

  ws.mergeCells(r, 1, r, 5);
  const lbl = ws.getCell(r, 1);
  lbl.value = `TOTAL (${journals.length} jurnal, ${detailCount} baris)`;
  const cTotDebit = ws.getCell(r, 6);
  cTotDebit.value = Number(totalDebit.toFixed(2));
  cTotDebit.numFmt = numFmt;
  cTotDebit.alignment = { horizontal: "right" };

  const cTotCredit = ws.getCell(r, 7);
  cTotCredit.value = Number(totalCredit.toFixed(2));
  cTotCredit.numFmt = numFmt;
  cTotCredit.alignment = { horizontal: "right" };

  for (let col = 1; col <= 8; col += 1) {
    const cell = ws.getCell(r, col);
    cell.font = { bold: true };
    cell.border = { top: THIN, bottom: { style: "double" } };
  }

  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: Math.max(headerRow, r - 1), column: 8 },
  };
  ws.pageSetup.printArea = `A1:H${r}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export type JurnalExportDeps = {
  getSession: () => Promise<{ user: { role: string } } | null>;
  loadJournals: (filter: JurnalExportFilter) => Promise<JurnalExportRow[]>;
  audit: (filter: JurnalExportFilter, count: number) => Promise<void>;
  today: () => string;
  koperasi: string;
  roles: readonly string[];
  onError?: (error: unknown, filter: JurnalExportFilter) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) =>
  Response.json({ error }, { status, headers: NO_STORE });

/** Request decision for GET /akuntansi/jurnal/export (all I/O injected so it is unit-testable). */
export async function handleJurnalExport(
  params: { q: string | null; from: string | null; to: string | null },
  deps: JurnalExportDeps,
): Promise<Response> {
  const session = await deps.getSession();
  if (!session) return fail(401, "Belum masuk.");
  if (!deps.roles.includes(session.user.role))
    return fail(403, "Tidak diizinkan.");

  const range = resolveRangeParams(params.from, params.to);
  if (!range.ok) return fail(400, range.error);

  const q = params.q?.trim() || undefined;
  const filter: JurnalExportFilter = { q, from: range.from, to: range.to };

  let rows: JurnalExportRow[];
  let file: Buffer;
  try {
    rows = await deps.loadJournals(filter);
    file = await buildJurnalWorkbook(rows, { koperasi: deps.koperasi, filter });
  } catch (error) {
    deps.onError?.(error, filter);
    return fail(500, "Gagal membuat file Excel.");
  }

  await deps.audit(filter, rows.length);
  const filename = rangeFilename("jurnal", filter.from, filter.to, deps.today());
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(file.length),
      ...NO_STORE,
    },
  });
}
