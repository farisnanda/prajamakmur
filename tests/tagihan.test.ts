import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { buildTagihanRows, parsePeriod, sumTagihan, type TagihanMember } from "../src/server/tagihan/compute";
import { handleTagihanExport, resolvePeriod } from "../src/server/tagihan/export";
import { buildTagihanWorkbook, formatPeriod } from "../src/server/tagihan/workbook";

const setting = { mandatoryPns: 300_000, mandatoryPppk: 200_000 };
const m = (id: string, name: string, status = "PNS", nip: string | null = null): TagihanMember => ({
  id,
  memberNumber: `A-${id}`,
  employeeNumber: nip,
  name,
  employmentStatus: status,
});
const loan = (memberId: string, over: Partial<{ monthlyPayment: number; tenureMonths: number; paid: number; paidThisPeriod: boolean }> = {}) => ({
  memberId,
  monthlyPayment: 1_000_000,
  tenureMonths: 12,
  paid: 0,
  paidThisPeriod: false,
  ...over,
});

describe("parsePeriod", () => {
  it("accepts real YYYY-MM only", () => {
    assert.equal(parsePeriod("2027-03"), "2027-03");
    for (const bad of ["2027-13", "2027-00", "2027-3", "202703", "", null, undefined, 5, "2027-03-01"]) assert.equal(parsePeriod(bad), null);
  });
  it("resolvePeriod defaults to the current month", () => {
    assert.equal(resolvePeriod(null, "2027-03-15"), "2027-03");
    assert.equal(resolvePeriod("", "2027-03-15"), "2027-03");
    assert.equal(resolvePeriod("x", "2027-03-15"), null);
  });
});

describe("buildTagihanRows", () => {
  it("bills wajib by status and angsuran per loan, sorted by name", () => {
    const rows = buildTagihanRows({
      members: [m("2", "Budi", "PPPK", "198"), m("1", "Ani", "PNS"), m("3", "Citra", "PPPK_PARUH_WAKTU")],
      loans: [loan("1")],
      wajibPaidMemberIds: new Set(),
      setting,
    });
    assert.deepEqual(
      rows.map((r) => [r.name, r.nip, r.wajib, r.angsuran, r.total]),
      [
        ["Ani", "", 300_000, 1_000_000, 1_300_000],
        ["Budi", "198", 200_000, 0, 200_000],
        ["Citra", "", 200_000, 0, 200_000],
      ],
    );
  });

  it("skips wajib already paid and loans already paid this period", () => {
    const rows = buildTagihanRows({
      members: [m("1", "Ani"), m("2", "Budi")],
      loans: [loan("1", { paidThisPeriod: true }), loan("2")],
      wajibPaidMemberIds: new Set(["1"]),
      setting,
    });
    assert.deepEqual(rows.map((r) => r.name), ["Budi"]); // Ani owes nothing and is dropped
    assert.equal(rows[0].total, 1_300_000);
  });

  it("caps the last installment at the remaining balance and ignores finished loans", () => {
    const rows = buildTagihanRows({
      members: [m("1", "Ani"), m("2", "Budi")],
      loans: [loan("1", { paid: 11_400_000 }), loan("2", { paid: 12_000_000 })],
      wajibPaidMemberIds: new Set(["1", "2"]),
      setting,
    });
    assert.deepEqual(rows.map((r) => [r.name, r.angsuran]), [["Ani", 600_000]]);
  });

  it("adds up several loans of one member", () => {
    const rows = buildTagihanRows({
      members: [m("1", "Ani")],
      loans: [loan("1"), loan("1", { monthlyPayment: 500_000 })],
      wajibPaidMemberIds: new Set(["1"]),
      setting,
    });
    assert.equal(rows[0].angsuran, 1_500_000);
  });

  it("returns nothing when nobody owes", () => {
    assert.deepEqual(buildTagihanRows({ members: [m("1", "Ani")], loans: [], wajibPaidMemberIds: new Set(["1"]), setting }), []);
  });

  it("sums the totals", () => {
    const rows = buildTagihanRows({ members: [m("1", "Ani"), m("2", "Budi", "PPPK")], loans: [loan("1")], wajibPaidMemberIds: new Set(), setting });
    assert.deepEqual(sumTagihan(rows), { wajib: 500_000, angsuran: 1_000_000, total: 1_500_000 });
  });
});

describe("buildTagihanWorkbook", () => {
  it("writes the header, one row per member and a total row", async () => {
    const rows = buildTagihanRows({ members: [m("1", "=CMD()", "PNS", "1980")], loans: [loan("1")], wajibPaidMemberIds: new Set(), setting });
    const buf = await buildTagihanWorkbook(rows, { koperasi: "Koperasi X", period: "2027-03" });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet("Tagihan")!;
    assert.equal(ws.getCell(1, 1).value, "TAGIHAN POTONGAN GAJI BULANAN");
    assert.equal(ws.getCell(3, 1).value, `Periode ${formatPeriod("2027-03")}`);
    assert.deepEqual([1, 2, 3, 4].map((c) => ws.getCell(5, c).value), ["No", "No. Anggota", "NIP", "Nama"]);
    assert.equal(ws.getCell(6, 4).value, "=CMD()"); // stored as text, not a formula
    assert.equal(ws.getCell(6, 4).numFmt, "@");
    assert.equal(ws.getCell(6, 7).value, 1_300_000);
    assert.equal(ws.getCell(7, 7).value, 1_300_000);
  });
});

describe("handleTagihanExport", () => {
  const deps = (role: string | null) => {
    const calls: string[] = [];
    return {
      calls,
      d: {
        getSession: async () => (role ? { user: { role } } : null),
        loadRows: async () => {
          calls.push("load");
          return [];
        },
        audit: async (p: string, n: number) => {
          calls.push(`audit:${p}:${n}`);
        },
        today: () => "2027-03-15",
        koperasi: "K",
        roles: ["BENDAHARA"],
      },
    };
  };
  it("401 without session, 403 wrong role, 400 bad period, no data loaded", async () => {
    for (const [role, raw, status] of [[null, null, 401], ["MEMBER", null, 403], ["BENDAHARA", "2027-99", 400]] as const) {
      const { d, calls } = deps(role);
      assert.equal((await handleTagihanExport(raw, d)).status, status);
      assert.deepEqual(calls, []);
    }
  });
  it("returns an xlsx and audits it", async () => {
    const { d, calls } = deps("BENDAHARA");
    const res = await handleTagihanExport("2027-02", d);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-disposition")!, /tagihan-2027-02\.xlsx/);
    assert.deepEqual(calls, ["load", "audit:2027-02:0"]);
  });
});
