import ExcelJS from "exceljs";
import { type BalanceSheet, groupLines, type Line, MSG_OPENING_MISSING, MSG_OPENING_STALE, openingWarnings, SHU_ACCOUNT } from "./reports";
import { formatReportDate, parseReportDate } from "./period";

/*
 * Neraca -> .xlsx (single sheet). Static numbers only (no formulas). Pure: no DB, no session.
 * Money: Prisma.Decimal -> JS number via Number(d.toFixed(2)). Decimal(18,2) can exceed 2^53, so we refuse
 * anything >= 1e13 (a koperasi cannot hold 10 trillion rupiah; below that, a double holds cents exactly enough
 * that the rounded 2-dp value equals the Decimal) rather than silently losing precision.
 */

type Money = { toFixed(dp: number): string };

const MAX_ABS = 1e13;
export function toExcelNumber(d: Money): number {
  const n = Number(d.toFixed(2));
  if (!Number.isFinite(n) || Math.abs(n) >= MAX_ABS) throw new Error("Nominal di luar jangkauan ekspor Excel.");
  return n;
}

/**
 * Formula-injection guard for DB-sourced text (account code/name, koperasi): the original text is kept
 * unchanged, written as a string-typed cell (never a formula) with the Text number format "@", so Excel
 * will not evaluate or re-interpret it even if the user edits the cell.
 */
function setText(cell: ExcelJS.Cell, value: string) {
  cell.value = value;
  cell.numFmt = "@";
}

/** Fixed, server-built filename: never derived from free text (tanggal must already be a validated date). */
export function neracaFilename(tanggal: string): string {
  if (parseReportDate(tanggal) === null) throw new Error("Tanggal tidak valid.");
  return `neraca-${tanggal}.xlsx`;
}

/** ?tanggal= handling for the route: absent/empty -> today; present but invalid -> null (400). First value wins. */
export function resolveExportDate(raw: string | null, today: string): string | null {
  if (raw === null || raw === "") return today;
  return parseReportDate(raw);
}

export const NERACA_TITLE = "NERACA KOPERASI (UNIT SIMPAN PINJAM)";
export const WARN_UNBALANCED = "NERACA TIDAK SEIMBANG - selisih (aset dikurangi kewajiban dan ekuitas):";
export const WARN_OPENING = MSG_OPENING_MISSING;
export const WARN_OPENING_STALE = MSG_OPENING_STALE;
export const WARN_KAS_SELISIH = "Kas buku besar berbeda dari saldo rekening kas sebesar";
export const NOTE_KAS_SELISIH =
  "Wajar sebelum backfill jurnal dijalankan (transaksi lama belum terjurnal) atau bila ada rekening kas yang belum dipetakan.";
export const NOTE_SHU = "SHU Neraca dihitung dari jurnal dan mencakup kas manual masuk/keluar; Hasil Usaha dari pendapatan & belanja operasional.";

const RED = "FFC00000";
const ORANGE = "FFFFC000";
const GREY = "FFE2E8F0";
const THIN = { style: "thin" as const };

export async function buildNeracaWorkbook(sheet: BalanceSheet, meta: { koperasi: string; tanggal: string }): Promise<Buffer> {
  const all = [...sheet.aset, ...sheet.kewajiban, ...sheet.ekuitas];
  // Whole-rupiah display unless some figure carries cents (then every amount shows 2 decimals).
  const rekFigs = sheet.kasRekonsiliasi ? [sheet.kasRekonsiliasi.ledger, sheet.kasRekonsiliasi.subledger, sheet.kasRekonsiliasi.selisih] : [];
  const figures = [...all.map((l) => l.amount), sheet.totalAset, sheet.totalKewajibanEkuitas, sheet.selisih, ...rekFigs];
  const cents = figures.some((d) => !Number.isInteger(toExcelNumber(d)));
  const numFmt = cents ? "#,##0.00;[Red](#,##0.00)" : "#,##0;[Red](#,##0)";

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Neraca", {
    pageSetup: { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true },
  });
  ws.columns = [
    { width: 9 }, // A kode
    { width: 40 }, // B nama
    { width: 20 }, // C jumlah
    { width: 3 }, // D spacer
    { width: 9 }, // E kode
    { width: 40 }, // F nama
    { width: 20 }, // G jumlah
  ];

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
  banner(NERACA_TITLE, { size: 14, bold: true });
  banner(meta.koperasi, { bold: true, db: true });
  banner(`Per ${formatReportDate(meta.tanggal)}`);
  r += 1;

  const warn = (text: string, fill: string, fontColor: string, value?: number) => {
    ws.mergeCells(r, 1, r, value === undefined ? 7 : 6);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
    ws.getRow(r).height = 30;
    const cells = [c];
    if (value !== undefined) {
      const v = ws.getCell(r, 7);
      v.value = value;
      v.numFmt = numFmt;
      v.alignment = { horizontal: "right", vertical: "middle" };
      cells.push(v);
    }
    for (const x of cells) {
      x.font = { bold: true, color: { argb: fontColor } };
      x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    }
    r += 1;
  };
  for (const w of openingWarnings(sheet)) warn(w.message, ORANGE, "FF000000");
  const rek = sheet.kasRekonsiliasi;
  if (rek?.berlaku && !rek.selisih.isZero()) warn(`${WARN_KAS_SELISIH} (buku besar dikurangi rekening kas). ${NOTE_KAS_SELISIH}`, ORANGE, "FF000000", toExcelNumber(rek.selisih));
  if (!sheet.seimbang) warn(WARN_UNBALANCED, RED, "FFFFFFFF", toExcelNumber(sheet.selisih));
  if (r > 5) r += 1;

  // Block headers
  const head = (col: number, text: string) => {
    ws.mergeCells(r, col, r, col + 2);
    const c = ws.getCell(r, col);
    c.value = text;
    c.font = { bold: true, size: 12 };
    c.alignment = { horizontal: "center" };
    for (let i = 0; i < 3; i += 1) ws.getCell(r, col + i).fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
  };
  head(1, "ASET");
  head(5, "KEWAJIBAN & EKUITAS");
  r += 1;
  for (const col of [1, 5]) {
    ["Kode", "Nama Akun", "Jumlah (Rp)"].forEach((t, i) => {
      const c = ws.getCell(r, col + i);
      c.value = t;
      c.font = { bold: true };
      c.alignment = { horizontal: i === 2 ? "right" : "left" };
      c.border = { bottom: THIN };
    });
  }
  r += 1;

  const fillSide = (col: number, lines: Line[]): number => {
    let row = r;
    for (const g of groupLines(lines)) {
      ws.mergeCells(row, col, row, col + 2);
      const h = ws.getCell(row, col);
      h.value = g.title;
      h.font = { bold: true, italic: true, color: { argb: "FF475569" } };
      row += 1;
      for (const l of g.lines) {
        setText(ws.getCell(row, col), l.code);
        setText(ws.getCell(row, col + 1), l.name + (l.code === SHU_ACCOUNT ? " (berjalan sampai tanggal ini)" : ""));
        const m = ws.getCell(row, col + 2);
        m.value = toExcelNumber(l.amount);
        m.numFmt = numFmt;
        row += 1;
      }
    }
    return row;
  };
  const endLeft = fillSide(1, sheet.aset);
  const endRight = fillSide(5, [...sheet.kewajiban, ...sheet.ekuitas]);
  r = Math.max(endLeft, endRight);

  const total = (col: number, label: string, value: number) => {
    ws.mergeCells(r, col, r, col + 1);
    const l = ws.getCell(r, col);
    l.value = label;
    const v = ws.getCell(r, col + 2);
    v.value = value;
    v.numFmt = numFmt;
    for (let i = 0; i < 3; i += 1) {
      const c = ws.getCell(r, col + i);
      c.font = { bold: true };
      c.border = { top: THIN, bottom: { style: "double" } };
    }
    v.alignment = { horizontal: "right" };
  };
  total(1, "TOTAL ASET", toExcelNumber(sheet.totalAset));
  total(5, "TOTAL KEWAJIBAN & EKUITAS", toExcelNumber(sheet.totalKewajibanEkuitas));

  r += 2;
  const noteRow = (text: string) => {
    ws.mergeCells(r, 1, r, 7);
    const c = ws.getCell(r, 1);
    c.value = text;
    c.font = { italic: true, color: { argb: "FF475569" } };
    c.alignment = { wrapText: true, vertical: "top" };
    r += 1;
  };
  const moneyRow = (label: string, value: number) => {
    ws.mergeCells(r, 1, r, 6);
    ws.getCell(r, 1).value = label;
    const v = ws.getCell(r, 7);
    v.value = value;
    v.numFmt = numFmt;
    v.alignment = { horizontal: "right" };
    r += 1;
  };
  if (rek) {
    if (rek.berlaku) {
      moneyRow("Rekonsiliasi kas: kas menurut buku besar (1101/1102 + akun terpetakan)", toExcelNumber(rek.ledger));
      moneyRow("Rekonsiliasi kas: jumlah saldo rekening kas (buku pembantu)", toExcelNumber(rek.subledger));
      moneyRow("Rekonsiliasi kas: selisih (buku besar dikurangi rekening kas)", toExcelNumber(rek.selisih));
    } else {
      noteRow("Rekonsiliasi kas dengan saldo rekening kas hanya ditampilkan untuk tanggal hari ini atau setelahnya.");
    }
  }
  noteRow(NOTE_SHU);

  ws.pageSetup.printArea = `A1:G${r}`;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export type ExportDeps = {
  getSession: () => Promise<{ user: { role: string } } | null>;
  loadSheet: (tanggal: string) => Promise<BalanceSheet>;
  audit: (tanggal: string) => Promise<void>;
  today: () => string;
  koperasi: string;
  roles: readonly string[];
  onError?: (error: unknown, tanggal: string) => void;
};

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

/** Request decision for GET /akuntansi/neraca/export (all I/O injected so it is unit-testable). */
export async function handleNeracaExport(rawTanggal: string | null, deps: ExportDeps): Promise<Response> {
  const session = await deps.getSession();
  if (!session) return fail(401, "Belum masuk.");
  if (!deps.roles.includes(session.user.role)) return fail(403, "Tidak diizinkan.");
  const tanggal = resolveExportDate(rawTanggal, deps.today());
  if (tanggal === null) return fail(400, "Tanggal tidak valid (format YYYY-MM-DD).");

  let file: Buffer;
  try {
    file = await buildNeracaWorkbook(await deps.loadSheet(tanggal), { koperasi: deps.koperasi, tanggal });
  } catch (error) {
    deps.onError?.(error, tanggal);
    return fail(500, "Gagal membuat file Excel.");
  }
  await deps.audit(tanggal);
  return new Response(new Uint8Array(file), { // Buffer is not a type-safe BodyInit
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${neracaFilename(tanggal)}"`,
      "Content-Length": String(file.length),
      ...NO_STORE,
    },
  });
}
