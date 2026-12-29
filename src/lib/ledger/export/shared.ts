import type ExcelJS from "exceljs";

export type Money = { toFixed(dp: number): string };

export const KOPERASI_NAME = "Koperasi Praja Makmur";
export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
// shortcut: in-memory ExcelJS caps at 10,000 rows; switch to streaming workbook if koperasi needs larger full-history exports
export const MAX_EXPORT_ROWS = 10_000;

export const GREY = "FFE2E8F0";
export const THIN = { style: "thin" as const };
export const NO_STORE = { "Cache-Control": "no-store" };

export const dayFmt = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

const MAX_ABS = 1e13;
export function toExcelNumber(d: Money): number {
  const n = Number(d.toFixed(2));
  if (!Number.isFinite(n) || Math.abs(n) >= MAX_ABS) {
    throw new Error("Nominal di luar jangkauan ekspor Excel.");
  }
  return n;
}

/** Formula-injection guard: keep DB text as plain string with "@" format so Excel never evaluates it. */
export function setText(cell: ExcelJS.Cell, value: string) {
  cell.value = value;
  cell.numFmt = "@";
}

export function addBanner(
  ws: ExcelJS.Worksheet,
  row: number,
  cols: number,
  text: string,
  opts: { size?: number; bold?: boolean; db?: boolean } = {},
) {
  ws.mergeCells(row, 1, row, cols);
  const c = ws.getCell(row, 1);
  if (opts.db) setText(c, text);
  else c.value = text;
  c.font = { bold: opts.bold ?? false, size: opts.size ?? 11 };
  c.alignment = { horizontal: "center", vertical: "middle" };
}

export const failExport = (status: number, error: string) =>
  Response.json({ error }, { status, headers: NO_STORE });
