import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import ExcelJS from "exceljs";
import { DEFAULT_ACCOUNTS } from "../src/server/ledger/defaults";
import {
  buildNeracaWorkbook,
  handleNeracaExport,
  type ExportDeps,
  neracaFilename,
  resolveExportDate,
  toExcelNumber,
  NOTE_SHU,
  WARN_KAS_SELISIH,
  WARN_OPENING,
  WARN_OPENING_STALE,
  WARN_UNBALANCED,
} from "../src/server/ledger/exportNeraca";
import { formatReportDate, jakartaDayEnd } from "../src/server/ledger/period";
import { type AccountInfo, type BalanceRow, buildBalanceSheet, summarizeBalances } from "../src/server/ledger/reports";

const D = (n: number | string) => new Prisma.Decimal(n);
type L = { code: string; d?: number; k?: number };
const january: L[] = [
  { code: "1101", d: 10_000_000 },
  { code: "3101", k: 10_000_000 },
  { code: "1102", d: 5_000_000 },
  { code: "2201", k: 5_000_000 },
  { code: "1201", d: 4_000_000 },
  { code: "1101", k: 4_000_000 },
  { code: "1103", d: 6_000_000 },
  { code: "1101", k: 6_000_000 },
  { code: "1101", d: 1_300_000 },
  { code: "1103", k: 1_000_000 },
  { code: "4101", k: 300_000 },
];
function sheetOf(ls: L[], accounts: AccountInfo[] = DEFAULT_ACCOUNTS) {
  const asOf = jakartaDayEnd("2027-01-31");
  const rows: BalanceRow[] = ls.map((l) => ({ accountCode: l.code, debit: D(l.d ?? 0), credit: D(l.k ?? 0), date: new Date("2027-01-10T05:00:00Z") }));
  return buildBalanceSheet(summarizeBalances(rows, accounts, asOf), accounts);
}
const meta = { koperasi: "Koperasi Uji", tanggal: "2027-01-31" };

async function read(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb;
}
/** Find the cell whose text equals/starts with `text`. */
function find(ws: ExcelJS.Worksheet, pred: (v: unknown) => boolean) {
  let hit: ExcelJS.Cell | undefined;
  ws.eachRow((row) => row.eachCell((c) => {
    if (!hit && pred(c.value)) hit = c;
  }));
  return hit;
}
const startsWith = (s: string) => (v: unknown) => typeof v === "string" && v.startsWith(s);
const lastNumeric = (ws: ExcelJS.Worksheet, row: number) => {
  const r = ws.getRow(row);
  return [3, 7].map((c) => r.getCell(c));
};

describe("neraca export workbook", () => {
  it("January example: totals are numbers, both sides equal, no warnings", async () => {
    const sheet = { ...sheetOf(january), openingPosted: true, incompleteOpening: false };
    const wb = await read(await buildNeracaWorkbook(sheet, meta));
    assert.equal(wb.worksheets.length, 1);
    const ws = wb.worksheets[0];
    const left = find(ws, (v) => v === "TOTAL ASET")!;
    assert.ok(left, "TOTAL ASET row");
    const [lv, rv] = lastNumeric(ws, Number(left.row));
    assert.equal(typeof lv.value, "number");
    assert.equal(lv.value, 15_300_000);
    assert.equal(ws.getCell(Number(left.row), 5).value, "TOTAL KEWAJIBAN & EKUITAS");
    assert.equal(typeof rv.value, "number");
    assert.equal(rv.value, 15_300_000);
    assert.equal(find(ws, startsWith("NERACA TIDAK SEIMBANG")), undefined);
    assert.equal(find(ws, startsWith("Saldo awal belum")), undefined);
    assert.equal(ws.getCell("A1").value, "NERACA KOPERASI (UNIT SIMPAN PINJAM)");
    assert.equal(ws.getCell("A3").value, `Per ${formatReportDate("2027-01-31")}`);
    assert.match(String(ws.getCell("A3").value), /31 Januari 2027/);
    assert.equal(ws.pageSetup.orientation, "landscape");
    assert.equal(ws.pageSetup.fitToWidth, 1);
  });

  it("every amount cell is a number with numFmt #,##0;[Red](#,##0); code and name present; SHU in 3105; contra negative", async () => {
    const acc: AccountInfo[] = [...DEFAULT_ACCOUNTS];
    const sheet = sheetOf([...january, { code: "1104", k: 100_000 }, { code: "1101", d: 100_000 }], acc);
    const ws = (await read(await buildNeracaWorkbook(sheet, meta))).worksheets[0];
    const code = (c: string) => find(ws, (v) => v === c)!;
    for (const c of ["1101", "1102", "1103", "1104", "2201", "3101", "3105"]) {
      const cell = code(c);
      assert.ok(cell, c);
      const amt = ws.getRow(Number(cell.row)).getCell(Number(cell.col) + 2);
      assert.equal(typeof amt.value, "number", c);
      assert.equal(amt.numFmt, "#,##0;[Red](#,##0)", c);
    }
    const shu = code("3105");
    assert.equal(ws.getRow(Number(shu.row)).getCell(Number(shu.col) + 2).value, 300_000);
    const contra = code("1104");
    assert.equal(ws.getRow(Number(contra.row)).getCell(Number(contra.col) + 2).value, -100_000);
  });

  it("unbalanced data: red warning row with selisih number", async () => {
    const sheet = sheetOf([{ code: "1101", d: 1_000_000 }, { code: "3101", k: 400_000 }]);
    assert.equal(sheet.seimbang, false);
    const ws = (await read(await buildNeracaWorkbook(sheet, meta))).worksheets[0];
    const w = find(ws, startsWith("NERACA TIDAK SEIMBANG"))!;
    assert.ok(w);
    assert.equal(w.value, WARN_UNBALANCED);
    assert.equal((w.fill as ExcelJS.FillPattern).fgColor?.argb, "FFC00000");
    const sel = ws.getRow(Number(w.row)).getCell(7);
    assert.equal(typeof sel.value, "number");
    assert.equal(sel.value, 600_000);
  });

  it("opening not posted / incomplete: orange warning row (and not when posted)", async () => {
    for (const flags of [{ openingPosted: false }, { openingPosted: true, incompleteOpening: true }]) {
      const ws = (await read(await buildNeracaWorkbook({ ...sheetOf(january), ...flags }, meta))).worksheets[0];
      const w = find(ws, startsWith("Saldo awal belum"))!;
      assert.ok(w, JSON.stringify(flags));
      assert.equal(w.value, WARN_OPENING);
      assert.equal((w.fill as ExcelJS.FillPattern).fgColor?.argb, "FFFFC000");
    }
    const ok = (await read(await buildNeracaWorkbook({ ...sheetOf(january), openingPosted: true, incompleteOpening: false }, meta))).worksheets[0];
    assert.equal(find(ok, startsWith("Saldo awal belum")), undefined);
  });

  it("opening stale: orange warning row with the exact message", async () => {
    const ws = (await read(await buildNeracaWorkbook({ ...sheetOf(january), openingPosted: true, incompleteOpening: false, openingStale: true }, meta))).worksheets[0];
    const w = find(ws, startsWith("Saldo awal sudah tidak sesuai"))!;
    assert.ok(w);
    assert.equal(w.value, WARN_OPENING_STALE);
    assert.equal(WARN_OPENING_STALE, "Saldo awal sudah tidak sesuai data migrasi — batalkan lalu posting ulang di Pengaturan > Akuntansi > Saldo Awal");
  });

  it("kas reconciliation: lines always shown when applicable, alert only when selisih != 0; SHU note present", async () => {
    const base = { ...sheetOf(january), openingPosted: true, incompleteOpening: false };
    const diff = { ...base, kasRekonsiliasi: { ledger: D(5_300_000), subledger: D(5_000_000), selisih: D(300_000), berlaku: true } };
    const ws = (await read(await buildNeracaWorkbook(diff, meta))).worksheets[0];
    const a = find(ws, startsWith(WARN_KAS_SELISIH))!;
    assert.ok(a);
    assert.equal(ws.getRow(Number(a.row)).getCell(7).value, 300_000);
    assert.ok(find(ws, startsWith("Rekonsiliasi kas: selisih")));
    assert.ok(find(ws, startsWith(NOTE_SHU)));
    const same = { ...base, kasRekonsiliasi: { ledger: D(5), subledger: D(5), selisih: D(0), berlaku: true } };
    const ws2 = (await read(await buildNeracaWorkbook(same, meta))).worksheets[0];
    assert.equal(find(ws2, startsWith(WARN_KAS_SELISIH)), undefined);
    assert.ok(find(ws2, startsWith("Rekonsiliasi kas: kas menurut buku besar")));
    const past = { ...base, kasRekonsiliasi: { ledger: D(5), subledger: D(9), selisih: D(-4), berlaku: false } };
    const ws3 = (await read(await buildNeracaWorkbook(past, meta))).worksheets[0];
    assert.equal(find(ws3, startsWith(WARN_KAS_SELISIH)), undefined);
  });

  it("formula injection: names and koperasi starting with = + - @ are stored as literal text", async () => {
    const evil = '=HYPERLINK("http://evil","x")';
    const acc = DEFAULT_ACCOUNTS.map((a) => (a.code === "1101" ? { ...a, name: evil } : a.code === "1102" ? { ...a, name: "@SUM(A1)" } : a.code === "1103" ? { ...a, name: "-2+3" } : a));
    const sheet = sheetOf(january, acc);
    const wb = await read(await buildNeracaWorkbook(sheet, { koperasi: "+cmd|' /C calc'!A0", tanggal: "2027-01-31" }));
    const ws = wb.worksheets[0];
    const texts: Record<string, string> = { [evil]: "1101", "@SUM(A1)": "1102", "-2+3": "1103", "+cmd|' /C calc'!A0": "koperasi" };
    for (const [text, what] of Object.entries(texts)) {
      const c = find(ws, (v) => v === text);
      assert.ok(c, `${what} stored unchanged`);
      assert.equal(c.value, text);
      assert.equal(c.type, ExcelJS.ValueType.String);
      assert.equal(c.numFmt, "@");
    }
    ws.eachRow((row) => row.eachCell((c) => assert.notEqual(c.type, ExcelJS.ValueType.Formula, c.address)));
  });

  it("cents: amounts keep exact value and format switches to 2 decimals", async () => {
    const sheet = sheetOf([{ code: "1101", d: 100.1 }, { code: "3101", k: 100.1 }]);
    const ws = (await read(await buildNeracaWorkbook(sheet, meta))).worksheets[0];
    const t = find(ws, (v) => v === "TOTAL ASET")!;
    const c = ws.getRow(Number(t.row)).getCell(3);
    assert.equal(c.value, 100.1);
    assert.equal(c.numFmt, "#,##0.00;[Red](#,##0.00)");
  });

  it("toExcelNumber: exact for 2dp decimals, refuses out-of-range", () => {
    assert.equal(toExcelNumber(D("1234567.89")), 1234567.89);
    assert.equal(toExcelNumber(D("-0.10")), -0.1);
    assert.throws(() => toExcelNumber(D("99999999999999.99")), /jangkauan/);
  });
});

describe("export route helpers", () => {
  it("filename is built only from a validated date", () => {
    assert.equal(neracaFilename("2027-01-31"), "neraca-2027-01-31.xlsx");
    for (const bad of ['2027-01-31"; x=', "../../etc", "", "2027-02-30"]) assert.throws(() => neracaFilename(bad), /tidak valid/);
  });
  it("resolveExportDate: missing/empty -> today, invalid -> null", () => {
    assert.equal(resolveExportDate(null, "2027-03-01"), "2027-03-01");
    assert.equal(resolveExportDate("", "2027-03-01"), "2027-03-01");
    assert.equal(resolveExportDate("2027-01-31", "2027-03-01"), "2027-01-31");
    for (const bad of ["abc", "2027-13-01", "2027-1-1", "2027-01-31 ", "<script>"]) assert.equal(resolveExportDate(bad, "2027-03-01"), null);
  });
});

describe("export route handler", () => {
  const sheet = { ...sheetOf(january), openingPosted: true, incompleteOpening: false };
  function deps(over: Partial<ExportDeps> = {}) {
    const calls = { audit: [] as string[], loaded: [] as string[], errors: 0 };
    const d: ExportDeps = {
      getSession: async () => ({ user: { role: "BENDAHARA" } }),
      loadSheet: async (t) => (calls.loaded.push(t), sheet),
      audit: async (t) => void calls.audit.push(t),
      today: () => "2027-03-01",
      koperasi: "Koperasi Uji",
      roles: ["BENDAHARA", "AUDITOR"],
      onError: () => void (calls.errors += 1),
      ...over,
    };
    return { d, calls };
  }

  it("401 without session, 403 for other roles, 400 for bad date: no load, no audit, no-store", async () => {
    const cases: [Partial<ExportDeps>, string | null, number][] = [
      [{ getSession: async () => null }, "2027-01-31", 401],
      [{ getSession: async () => ({ user: { role: "ANGGOTA" } }) }, "2027-01-31", 403],
      [{}, "2027-02-30", 400],
      [{}, '2027-01-31"; x', 400],
    ];
    for (const [over, tgl, status] of cases) {
      const { d, calls } = deps(over);
      const res = await handleNeracaExport(tgl, d);
      assert.equal(res.status, status);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      assert.match(res.headers.get("Content-Type") ?? "", /json/);
      assert.deepEqual(calls.loaded, []);
      assert.deepEqual(calls.audit, []);
    }
  });

  it("200: xlsx headers, safe filename, valid workbook body, audit once", async () => {
    const { d, calls } = deps();
    const res = await handleNeracaExport("2027-01-31", d);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.equal(res.headers.get("Content-Disposition"), 'attachment; filename="neraca-2027-01-31.xlsx"');
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(calls.audit, ["2027-01-31"]);
    const ws = (await read(Buffer.from(await res.arrayBuffer()))).worksheets[0];
    assert.equal(find(ws, (v) => v === "TOTAL ASET")?.value, "TOTAL ASET");
  });

  it("missing/empty tanggal uses today", async () => {
    for (const raw of [null, ""]) {
      const { d, calls } = deps();
      const res = await handleNeracaExport(raw, d);
      assert.equal(res.status, 200);
      assert.deepEqual(calls.loaded, ["2027-03-01"]);
      assert.match(res.headers.get("Content-Disposition") ?? "", /neraca-2027-03-01\.xlsx/);
    }
  });

  it("load failure: generic 500, no internals, no audit", async () => {
    const { d, calls } = deps({ loadSheet: async () => { throw new Error("secret db password"); } });
    const res = await handleNeracaExport("2027-01-31", d);
    assert.equal(res.status, 500);
    assert.doesNotMatch(await res.text(), /secret/);
    assert.equal(calls.errors, 1);
    assert.deepEqual(calls.audit, []);
  });
});
