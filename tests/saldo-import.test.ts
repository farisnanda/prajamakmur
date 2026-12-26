import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { parseSaldoWorkbook } from "../src/server/saldoImport/parse";
import {
  CUTOFF,
  IMPORT_DATE,
  planSaldoImport,
  summarizePlan,
  type MemberRef,
} from "../src/server/saldoImport/compute";
import { loadBalances, writePlan } from "../src/server/saldoImport/db";

const HEADER = ["Nama", "NIP", "JUMLAH SIMPANANWAJIB  S/D DESEMBER 2025", "SIMPANAN SUKARELA S/D 2025"];

async function book(rows: unknown[][], header: unknown[] = HEADER): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.addRow(header);
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("parseSaldoWorkbook", () => {
  it("membaca baris valid dengan NIP utuh sebagai teks", async () => {
    const r = await parseSaldoWorkbook(
      await book([
        ["ADITIYA", "199001010000000001", 17_500_000, 0],
        ["AHMAD", "199001010000000002", 20_600_000, 35_350],
      ]),
    );
    assert.deepEqual(r.errors, []);
    assert.equal(r.rows.length, 2);
    assert.deepEqual(r.rows[1], { line: 3, name: "AHMAD", nip: "199001010000000002", wajib: 20_600_000, sukarela: 35_350 });
  });

  it("menolak NIP bertipe angka", async () => {
    const r = await parseSaldoWorkbook(await book([["A", 199001010000000001, 1, 0]]));
    assert.equal(r.rows.length, 0);
    assert.match(r.errors[0], /NIP/);
    assert.match(r.errors[0], /2/);
  });

  it("merapikan spasi pada NIP", async () => {
    const r = await parseSaldoWorkbook(await book([["A", " 1985 0412 ", 1, 0]]));
    assert.equal(r.rows[0].nip, "19850412");
  });

  it("header salah menyebut kolom yang hilang", async () => {
    const r = await parseSaldoWorkbook(await book([["A", "1", 1, 0]], ["Nama", "NIP", "Wajib"]));
    assert.equal(r.rows.length, 0);
    assert.match(r.errors[0], /SUKARELA/i);
  });

  it("nilai teks atau negatif jadi error per baris; sel kosong = 0", async () => {
    const r = await parseSaldoWorkbook(
      await book([
        ["A", "1", "abc", 0],
        ["B", "2", -5, 0],
        ["C", "3", null, null],
      ]),
    );
    assert.equal(r.errors.length, 2);
    assert.equal(r.rows.length, 1);
    assert.deepEqual([r.rows[0].wajib, r.rows[0].sukarela], [0, 0]);
  });

  it("melewati baris kosong dan menolak NIP ganda", async () => {
    const r = await parseSaldoWorkbook(await book([["A", "1", 1, 0], [null, null, null, null], ["B", "1", 2, 0]]));
    assert.equal(r.rows.length, 1);
    assert.match(r.errors[0], /NIP ganda/);
  });

  it("menolak lebih dari 1000 baris data", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => [`N${i}`, String(1000 + i), 1, 0]);
    const r = await parseSaldoWorkbook(await book(rows));
    assert.equal(r.rows.length, 0);
    assert.match(r.errors[0], /1000/);
  });
});

const member = (id: string, nip: string | null, no = `PM-${id}`): MemberRef => ({
  id,
  memberNumber: no,
  employeeNumber: nip,
  name: `Anggota ${id}`,
  isActive: true,
});

describe("planSaldoImport", () => {
  const row = (line: number, nip: string, wajib: number, sukarela = 0) => ({ line, name: `N${line}`, nip, wajib, sukarela });

  it("selisih positif = TAMBAH, sama = SAMA, negatif = CEK", () => {
    const members = [member("1", "A"), member("2", "B"), member("3", "C")];
    const balances = new Map([
      ["1", { wajib: 4_000_000, sukarela: 0 }],
      ["2", { wajib: 5_000_000, sukarela: 0 }],
      ["3", { wajib: 12_000_000, sukarela: 0 }],
    ]);
    const plan = planSaldoImport([row(2, "A", 10_000_000), row(3, "B", 5_000_000), row(4, "C", 10_000_000)], members, balances);
    assert.deepEqual([plan[0].status, plan[0].wajib?.delta, plan[0].wajib?.action], ["SIAP", 6_000_000, "TAMBAH"]);
    assert.equal(plan[1].status, "SAMA");
    assert.deepEqual([plan[2].status, plan[2].wajib?.delta, plan[2].wajib?.action], ["CEK", -2_000_000, "CEK"]);
  });

  it("satu jenis positif dan lain negatif: baris CEK tapi jenis positif tetap TAMBAH", () => {
    const plan = planSaldoImport([row(2, "A", 100, 10)], [member("1", "A")], new Map([["1", { wajib: 0, sukarela: 50 }]]));
    assert.equal(plan[0].status, "CEK");
    assert.equal(plan[0].wajib?.action, "TAMBAH");
    assert.equal(plan[0].sukarela?.action, "CEK");
  });

  it("NIP tak dikenal dan anggota tanpa saldo", () => {
    const plan = planSaldoImport([row(2, "X", 1), row(3, "A", 7)], [member("1", "A", "PM-034")], new Map());
    assert.equal(plan[0].status, "NIP_TIDAK_ADA");
    assert.equal(plan[0].member, null);
    assert.equal(plan[1].wajib?.existing, 0);
    assert.equal(plan[1].receiptNumbers?.wajib, "WJB-IMP2025-PM-034");
    assert.equal(plan[1].receiptNumbers?.sukarela, "SLD-IMP2025-PM-034");
  });

  it("pecahan dibulatkan 2 desimal", () => {
    const plan = planSaldoImport([row(2, "A", 0.3)], [member("1", "A")], new Map([["1", { wajib: 0.1 + 0.2 - 0.1, sukarela: 0 }]]));
    assert.equal(plan[0].wajib?.delta, 0.1);
  });

  it("summarizePlan menjumlah hanya selisih TAMBAH", () => {
    const plan = planSaldoImport(
      [row(2, "A", 10, 5), row(3, "B", 1), row(4, "Z", 9)],
      [member("1", "A"), member("2", "B")],
      new Map([["2", { wajib: 5, sukarela: 0 }]]),
    );
    assert.deepEqual(summarizePlan(plan), { siap: 1, sama: 0, cek: 1, tidakAda: 1, totalWajib: 10, totalSukarela: 5 });
  });
});

// ---- db palsu ----
type Saving = {
  receiptNumber: string;
  memberId: string;
  savingsType: string;
  transactionType: string;
  amount: unknown;
  transactionDate: Date;
  periodKey: string | null;
  note?: string;
  createdById: string;
};

function fakeDb(existing: Saving[] = []) {
  const rows = [...existing];
  return {
    rows,
    savingsTransaction: {
      groupBy: async (args: { where: { memberId?: { in: string[] }; savingsType?: { in: string[] }; transactionDate: { lt: Date } } }) => {
        const out = new Map<string, { memberId: string; savingsType: string; transactionType: string; sum: number }>();
        for (const r of rows) {
          if (r.transactionDate >= args.where.transactionDate.lt) continue;
          if (args.where.memberId && !args.where.memberId.in.includes(r.memberId)) continue;
          if (args.where.savingsType && !args.where.savingsType.in.includes(r.savingsType)) continue;
          const k = `${r.memberId}|${r.savingsType}|${r.transactionType}`;
          const cur = out.get(k) ?? { memberId: r.memberId, savingsType: r.savingsType, transactionType: r.transactionType, sum: 0 };
          cur.sum += Number(r.amount);
          out.set(k, cur);
        }
        return [...out.values()].map((v) => ({
          memberId: v.memberId,
          savingsType: v.savingsType,
          transactionType: v.transactionType,
          _sum: { amount: v.sum },
        }));
      },
      findMany: async (args: { where: { receiptNumber: { in: string[] } } }) =>
        rows.filter((r) => args.where.receiptNumber.in.includes(r.receiptNumber)).map((r) => ({ receiptNumber: r.receiptNumber })),
      createMany: async (args: { data: Saving[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const d of args.data) {
          if (rows.some((r) => r.receiptNumber === d.receiptNumber)) continue;
          rows.push(d);
          count++;
        }
        return { count };
      },
    },
    get $transaction() { return async <T>(fn: (tx: unknown) => Promise<T>) => fn(this); },
  };
}

describe("loadBalances & writePlan", () => {
  const sv = (memberId: string, savingsType: string, transactionType: string, amount: number, date: string): Saving => ({
    receiptNumber: `R-${Math.random()}`,
    memberId,
    savingsType,
    transactionType,
    amount,
    transactionDate: new Date(date),
    periodKey: null,
    createdById: "u",
  });

  it("loadBalances mengabaikan data 2026 dan mengurangi penarikan", async () => {
    const db = fakeDb([
      sv("1", "WAJIB", "SETORAN", 1000, "2025-06-01T00:00:00Z"),
      sv("1", "WAJIB", "SETORAN", 500, "2026-01-05T00:00:00Z"),
      sv("1", "SUKARELA", "SETORAN", 300, "2025-02-01T00:00:00Z"),
      sv("1", "SUKARELA", "PENARIKAN", 100, "2025-03-01T00:00:00Z"),
      sv("1", "POKOK", "SETORAN", 500_000, "2025-01-01T00:00:00Z"),
    ]);
    const b = await loadBalances(db as never, ["1"]);
    assert.deepEqual(b.get("1"), { wajib: 1000, sukarela: 200 });
  });

  it("writePlan hanya menulis TAMBAH, sesuai field; run kedua melewati", async () => {
    const db = fakeDb();
    const plan = planSaldoImport(
      [
        { line: 2, name: "A", nip: "A", wajib: 100, sukarela: 5 },
        { line: 3, name: "B", nip: "B", wajib: 1, sukarela: 0 },
      ],
      [member("1", "A", "PM-001"), member("2", "B", "PM-002")],
      new Map([["2", { wajib: 9, sukarela: 0 }]]),
    );
    const first = await writePlan(db as never, plan, "admin1");
    assert.equal(first.created, 2);
    assert.deepEqual(first.skippedExisting, []);
    const w = db.rows.find((r) => r.receiptNumber === "WJB-IMP2025-PM-001")!;
    assert.equal(w.savingsType, "WAJIB");
    assert.equal(w.transactionType, "SETORAN");
    assert.equal(w.periodKey, null);
    assert.equal(w.createdById, "admin1");
    assert.equal(w.transactionDate.getTime(), IMPORT_DATE.getTime());
    assert.equal(Number(w.amount), 100);
    assert.ok(db.rows.some((r) => r.receiptNumber === "SLD-IMP2025-PM-001"));
    assert.ok(!db.rows.some((r) => r.memberId === "2"));

    const second = await writePlan(db as never, plan, "admin1");
    assert.equal(second.created, 0);
    assert.deepEqual(second.skippedExisting.sort(), ["SLD-IMP2025-PM-001", "WJB-IMP2025-PM-001"]);
  });

  it("CUTOFF = akhir 31 Des 2025 WIB", () => {
    assert.equal(CUTOFF.toISOString(), "2025-12-31T17:00:00.000Z");
    assert.ok(IMPORT_DATE < CUTOFF);
  });
});
