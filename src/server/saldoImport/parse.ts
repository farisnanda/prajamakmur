import ExcelJS from "exceljs";

export type SaldoRow = { line: number; name: string; nip: string; wajib: number; sukarela: number };
export type ParseResult = { rows: SaldoRow[]; errors: string[] };

export const MAX_DATA_ROWS = 1000;

type Cell = ExcelJS.CellValue;

function text(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("richText" in value) return value.richText.map((p) => p.text).join("").trim();
    if ("text" in value) return String(value.text).trim();
    if ("result" in value) return String(value.result ?? "").trim();
    return "";
  }
  return String(value).trim();
}

/** Amount cell: number (or formula result number) or blank = 0. null = not a valid non-negative amount. */
function amount(value: Cell): number | null {
  if (value === null || value === undefined || value === "") return 0;
  let v: unknown = value;
  if (typeof v === "object" && v !== null && "result" in v) v = (v as { result: unknown }).result;
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  return Math.round(v * 100) / 100;
}

/** Reads the first worksheet: columns Nama, NIP, Simpanan Wajib, Simpanan Sukarela (found by header text). */
export async function parseSaldoWorkbook(buffer: ArrayBuffer | Buffer): Promise<ParseResult> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as ArrayBuffer);
  } catch {
    return { rows: [], errors: ["File bukan Excel (.xlsx) yang valid."] };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { rows: [], errors: ["File tidak punya lembar kerja."] };

  const header = ws.getRow(1);
  const find = (word: string) => {
    for (let c = 1; c <= Math.max(header.cellCount, 8); c++) {
      if (text(header.getCell(c).value).toUpperCase().includes(word)) return c;
    }
    return 0;
  };
  const cols = { nama: find("NAMA"), nip: find("NIP"), wajib: find("WAJIB"), sukarela: find("SUKARELA") };
  const missing = (Object.entries({ Nama: cols.nama, NIP: cols.nip, "Simpanan Wajib": cols.wajib, "Simpanan Sukarela": cols.sukarela }) as [string, number][])
    .filter(([, c]) => !c)
    .map(([n]) => n);
  if (missing.length) return { rows: [], errors: [`Kolom tidak ditemukan di baris pertama: ${missing.join(", ")}.`] };

  const rows: SaldoRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  let dataRows = 0;

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const rawNip = row.getCell(cols.nip).value;
    const name = text(row.getCell(cols.nama).value);
    const rawW = row.getCell(cols.wajib).value;
    const rawS = row.getCell(cols.sukarela).value;
    if (!name && text(rawNip) === "" && text(rawW) === "" && text(rawS) === "") continue;
    dataRows++;
    if (dataRows > MAX_DATA_ROWS) {
      return { rows: [], errors: [`Maksimal ${MAX_DATA_ROWS} baris data.`] };
    }
    if (typeof rawNip === "number") {
      errors.push(`Baris ${r}: NIP bertipe angka. Ubah kolom NIP menjadi format Teks agar 18 digit tidak terpotong.`);
      continue;
    }
    const nip = text(rawNip).replace(/\s+/g, "");
    if (!nip) {
      errors.push(`Baris ${r}: NIP kosong.`);
      continue;
    }
    const wajib = amount(rawW);
    const sukarela = amount(rawS);
    if (wajib === null || sukarela === null) {
      errors.push(`Baris ${r}: nilai simpanan harus angka dan tidak negatif.`);
      continue;
    }
    if (seen.has(nip)) {
      errors.push(`Baris ${r}: NIP ganda dalam file (${nip}).`);
      continue;
    }
    seen.add(nip);
    rows.push({ line: r, name, nip, wajib, sukarela });
  }
  return { rows, errors };
}
