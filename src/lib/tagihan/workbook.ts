import ExcelJS from "exceljs";
import { type TagihanRow, sumTagihan } from "./compute";

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

/** "2027-03" -> "Maret 2027". Caller passes a validated period. */
export function formatPeriod(period: string): string {
  const [y, m] = period.split("-");
  return `${BULAN[Number(m) - 1]} ${y}`;
}

export const tagihanFilename = (period: string) => `tagihan-${period}.xlsx`;

/** Text written as a string cell with the "@" format so Excel never evaluates DB text as a formula. */
function setText(cell: ExcelJS.Cell, value: string) {
  cell.value = value;
  cell.numFmt = "@";
}

const NUM_FMT = "#,##0;[Red](#,##0)";
const GREY = "FFE2E8F0";
const THIN = { style: "thin" as const };

export async function buildTagihanWorkbook(rows: TagihanRow[], meta: { koperasi: string; period: string }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Tagihan", {
    pageSetup: { orientation: "portrait", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [{ width: 6 }, { width: 14 }, { width: 24 }, { width: 38 }, { width: 18 }, { width: 18 }, { width: 18 }];

  let r = 1;
  const banner = (text: string, opts: { size?: number; bold?: boolean; db?: boolean } = {}) => {
    ws.mergeCells(r, 1, r, 7);
    const c = ws.getCell(r, 1);
    if (opts.db) setText(c, text);
    else c.value = text;
    c.font = { bold: opts.bold ?? false, size: opts.size ?? 11 };
    c.alignment = { horizontal: "center", vertical: "middle" };
    r += 1;
  };
  banner("TAGIHAN POTONGAN GAJI BULANAN", { size: 14, bold: true });
  banner(meta.koperasi, { bold: true, db: true });
  banner(`Periode ${formatPeriod(meta.period)}`);
  r += 1;

  ["No", "No. Anggota", "NIP", "Nama", "Simpanan Wajib (Rp)", "Angsuran Bulan Ini (Rp)", "Total Potongan (Rp)"].forEach((t, i) => {
    const c = ws.getCell(r, i + 1);
    c.value = t;
    c.font = { bold: true };
    c.alignment = { horizontal: i >= 4 ? "right" : "left", vertical: "middle", wrapText: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
    c.border = { bottom: THIN };
  });
  const headerRow = r;
  r += 1;

  rows.forEach((row, i) => {
    ws.getCell(r, 1).value = i + 1;
    setText(ws.getCell(r, 2), row.memberNumber);
    setText(ws.getCell(r, 3), row.nip);
    setText(ws.getCell(r, 4), row.name);
    [row.wajib, row.angsuran, row.total].forEach((v, j) => {
      const c = ws.getCell(r, 5 + j);
      c.value = v;
      c.numFmt = NUM_FMT;
    });
    r += 1;
  });

  const sum = sumTagihan(rows);
  ws.mergeCells(r, 1, r, 4);
  const label = ws.getCell(r, 1);
  label.value = `JUMLAH (${rows.length} anggota)`;
  label.alignment = { horizontal: "right" };
  [sum.wajib, sum.angsuran, sum.total].forEach((v, j) => {
    const c = ws.getCell(r, 5 + j);
    c.value = v;
    c.numFmt = NUM_FMT;
  });
  for (let col = 1; col <= 7; col += 1) {
    const c = ws.getCell(r, col);
    c.font = { bold: true };
    c.border = { top: THIN };
  }
  ws.views = [{ state: "frozen", ySplit: headerRow }];

  return Buffer.from(await wb.xlsx.writeBuffer());
}
