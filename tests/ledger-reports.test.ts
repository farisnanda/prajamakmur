/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { DEFAULT_ACCOUNTS } from "../src/server/ledger/defaults";
import { jakartaDayEnd, jakartaDayStart, parseReportDate } from "../src/server/ledger/period";
import {
  buildBalanceSheet,
  buildCashFlow,
  crossCheck,
  loadBalanceSheet,
  loadCashFlow,
  summarizeBalances,
  type BalanceRow,
  type CashRow,
} from "../src/server/ledger/reports";

const D = (n: number | string) => new Prisma.Decimal(n);
const accounts = DEFAULT_ACCOUNTS;
const eq = (a: Prisma.Decimal, n: number | string) => assert.equal(a.toString(), D(n).toString());

type Line = { j: string; date: string; code: string; d?: number; k?: number; cat?: CashRow["cashFlowCategory"] };
// Guide January example. Dates are 05:00Z (12:00 WIB), well inside each day.
const january: Line[] = [
  // modal: simpanan pokok 10jt (PENDANAAN)
  { j: "1", date: "2027-01-02T05:00:00Z", code: "1101", d: 10_000_000, cat: "PENDANAAN" },
  { j: "1", date: "2027-01-02T05:00:00Z", code: "3101", k: 10_000_000 },
  // pinjaman modal 5jt (PENDANAAN)
  { j: "2", date: "2027-01-03T05:00:00Z", code: "1102", d: 5_000_000, cat: "PENDANAAN" },
  { j: "2", date: "2027-01-03T05:00:00Z", code: "2201", k: 5_000_000 },
  // beli inventaris 4jt (INVESTASI)
  { j: "3", date: "2027-01-05T05:00:00Z", code: "1201", d: 4_000_000 },
  { j: "3", date: "2027-01-05T05:00:00Z", code: "1101", k: 4_000_000, cat: "INVESTASI" },
  // pencairan pinjaman 6jt (OPERASI)
  { j: "4", date: "2027-01-10T05:00:00Z", code: "1103", d: 6_000_000 },
  { j: "4", date: "2027-01-10T05:00:00Z", code: "1101", k: 6_000_000, cat: "OPERASI" },
  // angsuran 1.3jt: pokok 1jt + bunga 300rb (OPERASI)
  { j: "5", date: "2027-01-20T05:00:00Z", code: "1101", d: 1_300_000, cat: "OPERASI" },
  { j: "5", date: "2027-01-20T05:00:00Z", code: "1103", k: 1_000_000 },
  { j: "5", date: "2027-01-20T05:00:00Z", code: "4101", k: 300_000 },
];
const bRows = (ls: Line[]): BalanceRow[] =>
  ls.map((l) => ({ accountCode: l.code, debit: D(l.d ?? 0), credit: D(l.k ?? 0), date: new Date(l.date) }));
const cRows = (ls: Line[]): CashRow[] =>
  ls.map((l) => ({ journalId: l.j, accountCode: l.code, debit: D(l.d ?? 0), credit: D(l.k ?? 0), date: new Date(l.date), cashFlowCategory: l.cat ?? null }));
const sheetAt = (ls: Line[], day: string) => {
  const asOf = jakartaDayEnd(day);
  return buildBalanceSheet(summarizeBalances(bRows(ls), accounts, asOf), accounts);
};
const amt = (ls: { code: string; amount: Prisma.Decimal }[], code: string) => ls.find((l) => l.code === code)?.amount;

describe("period", () => {
  it("Jakarta day start/end", () => {
    assert.equal(jakartaDayEnd("2027-01-31").toISOString(), "2027-01-31T16:59:59.999Z");
    assert.equal(jakartaDayStart("2027-02-01").toISOString(), "2027-01-31T17:00:00.000Z");
  });
  it("parseReportDate is strict and safe; jakartaDay* throw on invalid", () => {
    assert.equal(parseReportDate("2027-01-31"), "2027-01-31");
    for (const bad of ["2027-02-30", "2027-13-01", "2027-1-1", "", "abc", "2027-01-31T00:00", undefined, null, 20270131]) {
      assert.equal(parseReportDate(bad), null, String(bad));
    }
    assert.equal(parseReportDate("2028-02-29"), "2028-02-29");
    assert.equal(parseReportDate("2027-02-29"), null);
    assert.throws(() => jakartaDayEnd("nope"), /tidak valid/);
  });
});

describe("balance sheet", () => {
  it("guide January example balances", () => {
    const s = sheetAt(january, "2027-01-31");
    eq(amt(s.aset, "1101")!.plus(amt(s.aset, "1102")!), 6_300_000); // Kas = tunai 1.3jt + bank 5jt
    eq(amt(s.aset, "1103")!, 5_000_000);
    eq(amt(s.aset, "1201")!, 4_000_000);
    eq(s.totalAset, 15_300_000);
    eq(amt(s.kewajiban, "2201")!, 5_000_000);
    eq(amt(s.ekuitas, "3101")!, 10_000_000);
    eq(s.shu, 300_000);
    eq(amt(s.ekuitas, "3105")!, 300_000);
    eq(s.totalKewajibanEkuitas, 15_300_000);
    assert.equal(s.seimbang, true);
    eq(s.selisih, 0);
    assert.equal(s.aset.find((l) => l.code === "1101")!.group, "ASET");
  });

  it("cash flow of the guide example and crossCheck ok", () => {
    const cf = buildCashFlow(cRows(january), { from: jakartaDayStart("2027-01-01"), to: jakartaDayEnd("2027-01-31"), accounts });
    eq(cf.operasi, -4_700_000);
    eq(cf.investasi, -4_000_000);
    eq(cf.pendanaan, 15_000_000);
    eq(cf.kenaikan, 6_300_000);
    eq(cf.saldoAwal, 0);
    eq(cf.saldoAkhir, 6_300_000);
    eq(cf.tanpaKategori, 0);
    const cc = crossCheck(sheetAt(january, "2027-01-31"), cf);
    assert.equal(cc.ok, true);
    eq(cc.selisih, 0);
  });

  it("Jakarta day boundary on the balance sheet", () => {
    const rows: Line[] = [
      { j: "a", date: "2027-01-31T17:30:00Z", code: "1101", d: 100 },
      { j: "a", date: "2027-01-31T17:30:00Z", code: "3106", k: 100 },
      { j: "b", date: "2027-01-31T16:30:00Z", code: "1101", d: 7 },
      { j: "b", date: "2027-01-31T16:30:00Z", code: "3106", k: 7 },
    ];
    eq(amt(sheetAt(rows, "2027-01-31").aset, "1101")!, 7);
    eq(amt(sheetAt(rows, "2027-02-01").aset, "1101")!, 107);
  });

  it("imbalance is surfaced, not hidden (opening journal missing its lines)", () => {
    // Journals are individually balanced, so an imbalance means lines are missing (e.g. an opening
    // journal whose credit side / plug is absent). It must show as seimbang=false + selisih.
    const rows: Line[] = [{ j: "op", date: "2027-01-01T05:00:00Z", code: "1101", d: 2_000_000 }];
    const s = sheetAt(rows, "2027-01-31");
    assert.equal(s.seimbang, false);
    eq(s.selisih, 2_000_000);
    eq(s.totalAset, 2_000_000);
    eq(s.totalKewajibanEkuitas, 0);
  });

  it("contra accounts show negative and reduce the total", () => {
    const rows: Line[] = [
      { j: "1", date: "2027-01-02T05:00:00Z", code: "1103", d: 1_000_000 },
      { j: "1", date: "2027-01-02T05:00:00Z", code: "1104", k: 100_000 },
      { j: "1", date: "2027-01-02T05:00:00Z", code: "3106", k: 900_000 },
      { j: "2", date: "2027-01-03T05:00:00Z", code: "1201", d: 500_000 },
      { j: "2", date: "2027-01-03T05:00:00Z", code: "1202", k: 200_000 },
      { j: "2", date: "2027-01-03T05:00:00Z", code: "3106", k: 300_000 },
    ];
    const s = sheetAt(rows, "2027-01-31");
    eq(amt(s.aset, "1104")!, -100_000);
    eq(amt(s.aset, "1202")!, -200_000);
    eq(s.totalAset, 1_200_000);
    assert.equal(s.seimbang, true);
  });

  it("reversal nets to zero (both journals counted)", () => {
    const orig: Line[] = [
      { j: "o", date: "2027-01-05T05:00:00Z", code: "1101", d: 500, cat: "OPERASI" },
      { j: "o", date: "2027-01-05T05:00:00Z", code: "4101", k: 500 },
    ];
    const rev: Line[] = [
      { j: "r", date: "2027-01-06T05:00:00Z", code: "1101", k: 500, cat: "OPERASI" },
      { j: "r", date: "2027-01-06T05:00:00Z", code: "4101", d: 500 },
    ];
    const s = sheetAt([...orig, ...rev], "2027-01-31");
    eq(s.shu, 0);
    assert.equal(amt(s.aset, "1101")?.isZero() ?? true, true);
    const cf = buildCashFlow(cRows([...orig, ...rev]), { from: jakartaDayStart("2027-01-01"), to: jakartaDayEnd("2027-01-31"), accounts });
    eq(cf.operasi, 0);
    eq(cf.saldoAkhir, 0);
    assert.deepEqual(cf.detail.operasi, []); // 4101 +500 and -500 cancel
  });

  it("SHU is cumulative (income minus expenses) across periods", () => {
    const rows: Line[] = [
      { j: "1", date: "2027-01-05T05:00:00Z", code: "1101", d: 1_000, cat: "OPERASI" },
      { j: "1", date: "2027-01-05T05:00:00Z", code: "4101", k: 1_000 },
      { j: "2", date: "2027-02-05T05:00:00Z", code: "5201", d: 400 },
      { j: "2", date: "2027-02-05T05:00:00Z", code: "1101", k: 400, cat: "OPERASI" },
    ];
    eq(sheetAt(rows, "2027-01-31").shu, 1_000);
    const feb = sheetAt(rows, "2027-02-28");
    eq(feb.shu, 600);
    assert.equal(feb.seimbang, true);
  });
});

describe("cash flow", () => {
  const range = { from: jakartaDayStart("2027-01-01"), to: jakartaDayEnd("2027-01-31"), accounts };

  it("detail lines by counter-account for ANGSURAN", () => {
    const cf = buildCashFlow(cRows(january.filter((l) => l.j === "5")), range);
    assert.deepEqual(
      cf.detail.operasi.map((d) => [d.accountCode, d.amount.toString(), d.name]),
      [
        ["1103", "1000000", "Piutang Pinjaman Anggota"],
        ["4101", "300000", "Pendapatan Jasa / Bunga Pinjaman"],
      ],
    );
    eq(cf.operasi, 1_300_000);
  });

  it("cash-to-cash transfer nets to zero", () => {
    const rows: Line[] = [
      { j: "t", date: "2027-01-05T05:00:00Z", code: "1102", d: 500 },
      { j: "t", date: "2027-01-05T05:00:00Z", code: "1101", k: 500, cat: "OPERASI" },
    ];
    const cf = buildCashFlow(cRows(rows), range);
    eq(cf.operasi, 0);
    eq(cf.tanpaKategori, 0);
    eq(cf.kenaikan, 0);
    eq(cf.saldoAkhir, 0);
  });

  it("saldoAwal is cash before `from`; later rows ignored", () => {
    const cf = buildCashFlow(cRows(january), { from: jakartaDayStart("2027-01-10"), to: jakartaDayEnd("2027-01-15"), accounts });
    eq(cf.saldoAwal, 10_000_000 + 5_000_000 - 4_000_000);
    eq(cf.operasi, -6_000_000);
    eq(cf.saldoAkhir, 5_000_000);
    const upTo = buildCashFlow(cRows(january), { from: jakartaDayStart("2027-01-10"), to: jakartaDayEnd("2027-01-31"), accounts });
    eq(upTo.saldoAkhir, 6_300_000);
  });

  // An opening (SALDO_AWAL) journal dated inside the period has no cash category, so its cash shows as
  // tanpaKategori (and in kenaikan) rather than saldoAwal. Deferred: no openingInPeriod hint yet.
  it("uncategorised cash movement is shown, not dropped", () => {
    const rows: Line[] = [
      { j: "o", date: "2027-01-05T05:00:00Z", code: "1101", d: 900 },
      { j: "o", date: "2027-01-05T05:00:00Z", code: "3106", k: 900 },
    ];
    const cf = buildCashFlow(cRows(rows), range);
    eq(cf.tanpaKategori, 900);
    eq(cf.kenaikan, 900);
    eq(cf.saldoAkhir, 900);
  });

  it("mixed-category journal gets CAMPURAN detail summing to category totals", () => {
    const rows: Line[] = [
      { j: "m", date: "2027-01-05T05:00:00Z", code: "1101", d: 300, cat: "OPERASI" },
      { j: "m", date: "2027-01-05T05:00:00Z", code: "1102", d: 200, cat: "PENDANAAN" },
      { j: "m", date: "2027-01-05T05:00:00Z", code: "3106", k: 500 },
    ];
    const cf = buildCashFlow(cRows(rows), range);
    eq(cf.operasi, 300);
    eq(cf.pendanaan, 200);
    assert.equal(cf.detail.operasi[0].accountCode, "CAMPURAN");
    assert.equal(cf.detail.pendanaan[0].accountCode, "CAMPURAN");
    eq(cf.detail.operasi[0].amount, 300);
    eq(cf.detail.pendanaan[0].amount, 200);
  });

  it("custom cashCodes (mapped cash account)", () => {
    const rows: Line[] = [
      { j: "x", date: "2027-01-05T05:00:00Z", code: "1103", d: 50 },
      { j: "x", date: "2027-01-05T05:00:00Z", code: "1105", k: 50, cat: "OPERASI" },
    ];
    const cf = buildCashFlow(cRows(rows), { ...range, cashCodes: ["1105"] });
    eq(cf.operasi, -50);
  });

  it("crossCheck mismatch is reported", () => {
    const sheet = sheetAt(january, "2027-01-31");
    const cf = buildCashFlow(cRows(january.filter((l) => l.j !== "4")), range); // drop pencairan -> cash 12.3jt
    const cc = crossCheck(sheet, cf);
    assert.equal(cc.ok, false);
    eq(cc.selisih, 6_000_000);
  });
});

describe("loaders", () => {
  const iso = (d: string) => new Date(d);
  function fakeDb(
    lines: Line[],
    opts: { opening?: boolean; loans?: any[]; savings?: any[]; payments?: any[]; openingLines?: { code: string; d?: number; k?: number }[]; cashAccounts?: any[] } = {},
  ) {
    const details = [
      ...lines,
      ...(opts.openingLines ?? []).map((o) => ({ j: "op1", code: o.code, d: o.d, k: o.k, date: "2026-12-31T00:00:00Z" }) as Line),
    ].map((l, i) => ({
      id: `d${String(i).padStart(3, "0")}`,
      journalId: l.j,
      accountCode: l.code,
      debit: D(l.d ?? 0),
      credit: D(l.k ?? 0),
      cashFlowCategory: l.cat ?? null,
      journal: { transactionDate: iso(l.date) },
    }));
    const journals = opts.opening ? [{ id: "op1", sourceType: "SALDO_AWAL", sourceId: "opening-1" }] : [];
    const dateOk = (r: any, f: any) => {
      const t = r.journal.transactionDate.getTime();
      return (!f.lte || t <= f.lte.getTime()) && (!f.lt || t < f.lt.getTime()) && (!f.gte || t >= f.gte.getTime());
    };
    const matches = (r: any, where: any = {}) => {
      if (where.accountCode?.in && !where.accountCode.in.includes(r.accountCode)) return false;
      if (where.journalId && r.journalId !== where.journalId) return false;
      const j = where.journal;
      if (!j) return true;
      if (j.transactionDate && !dateOk(r, j.transactionDate)) return false;
      if (j.details?.some) {
        const codes = j.details.some.accountCode.in;
        if (!details.some((d) => d.journalId === r.journalId && codes.includes(d.accountCode))) return false;
      }
      return true;
    };
    const model = (rows: any[]) => ({ findMany: async () => rows });
    return {
      account: { findMany: async () => accounts.map((a) => ({ ...a, isActive: true })) },
      cashAccount: { findMany: async () => opts.cashAccounts ?? [] },
      journalDetail: {
        findMany: async (args: any) => {
          let list = details.filter((r) => matches(r, args.where));
          if (args.cursor) list = list.slice(list.findIndex((r) => r.id === args.cursor.id) + 1);
          return list.slice(0, args.take ?? list.length);
        },
        groupBy: async (args: any) => {
          const m = new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();
          for (const r of details.filter((x) => matches(x, args.where))) {
            const g = m.get(r.accountCode) ?? { debit: D(0), credit: D(0) };
            m.set(r.accountCode, { debit: g.debit.plus(r.debit), credit: g.credit.plus(r.credit) });
          }
          return [...m].map(([accountCode, g]) => ({ accountCode, _sum: g }));
        },
      },
      journal: {
        findMany: async ({ where }: any) => journals.filter((j) => j.sourceType === where.sourceType),
        findUnique: async () => null,
      },
      cashTransaction: model([]),
      loan: model(opts.loans ?? []),
      loanPayment: model(opts.payments ?? []),
      savingsTransaction: model(opts.savings ?? []),
    };
  }

  it("loadBalanceSheet + loadCashFlow on the January example (DB aggregates)", async () => {
    const db = fakeDb(january, { opening: true });
    const s = await loadBalanceSheet(db, jakartaDayEnd("2027-01-31"));
    eq(s.totalAset, 15_300_000);
    assert.equal(s.seimbang, true);
    assert.equal(s.openingPosted, true);
    assert.equal(s.incompleteOpening, false);
    const cf = await loadCashFlow(db, jakartaDayStart("2027-01-01"), jakartaDayEnd("2027-01-31"));
    eq(cf.saldoAkhir, 6_300_000);
    assert.deepEqual([...cf.cashCodes].sort(), ["1101", "1102"]);
    assert.equal(crossCheck(s, cf).ok, true);
  });

  it("loadCashFlow takes saldoAwal from the pre-period aggregate", async () => {
    const cf = await loadCashFlow(fakeDb(january), jakartaDayStart("2027-01-10"), jakartaDayEnd("2027-01-15"));
    eq(cf.saldoAwal, 11_000_000);
    eq(cf.operasi, -6_000_000);
    eq(cf.saldoAkhir, 5_000_000);
  });

  it("no journals: zeros, openingPosted=false, incompleteOpening=false", async () => {
    const s = await loadBalanceSheet(fakeDb([]), jakartaDayEnd("2027-01-31"));
    assert.equal(s.openingPosted, false);
    assert.equal(s.incompleteOpening, false);
  });

  const loan5 = [{ id: "l1", loanNumber: "PJ-1", principalAmount: D(5_000_000), status: "ACTIVE", disbursedAt: iso("2026-01-01T00:00:00Z") }];
  const asOf = jakartaDayEnd("2027-01-31");

  it("incompleteOpening=true for migrated loan without opening; matching opening clears both flags", async () => {
    const s = await loadBalanceSheet(fakeDb([], { loans: loan5 }), asOf);
    assert.equal(s.openingPosted, false);
    assert.equal(s.incompleteOpening, true);
    const s2 = await loadBalanceSheet(fakeDb([], { loans: loan5, opening: true, openingLines: [{ code: "1103", d: 5_000_000 }, { code: "3106", k: 5_000_000 }] }), asOf);
    assert.equal(s2.openingPosted, true);
    assert.equal(s2.incompleteOpening, false);
    assert.equal(s2.openingStale, false);
  });

  it("opening posted, then a new migrated loan appears -> openingStale", async () => {
    const more = [...loan5, { id: "l2", loanNumber: "PJ-2", principalAmount: D(1_000_000), status: "ACTIVE", disbursedAt: iso("2026-02-01T00:00:00Z") }];
    const s = await loadBalanceSheet(
      fakeDb([], { loans: more, opening: true, openingLines: [{ code: "1103", d: 5_000_000 }, { code: "3106", k: 5_000_000 }] }),
      asOf,
    );
    assert.equal(s.openingStale, true);
  });

  it("opening posted, then new SLD- savings -> openingStale", async () => {
    const savings = [{ id: "s1", receiptNumber: "SLD-1", savingsType: "POKOK", transactionType: "SETORAN", amount: D(100_000) }];
    const s = await loadBalanceSheet(fakeDb([], { savings, opening: true, openingLines: [{ code: "1101", d: 1 }, { code: "3106", k: 1 }] }), asOf);
    assert.equal(s.openingStale, true);
    const ok = await loadBalanceSheet(
      fakeDb([], { savings, opening: true, openingLines: [{ code: "1101", d: 100_000 }, { code: "3101", k: 100_000 }] }),
      asOf,
    );
    assert.equal(ok.openingStale, false);
  });

  it("opening posted, MIG- payment principal changed -> openingStale; manual lines and the 3106 plug are ignored", async () => {
    const pay = [{ id: "p1", receiptNumber: "MIG-1", loanId: "l1", principalComponent: D(1_000_000) }];
    const lines = [{ code: "1103", d: 5_000_000 }, { code: "3106", k: 5_000_000 }];
    const stale = await loadBalanceSheet(fakeDb([], { loans: loan5, payments: pay, opening: true, openingLines: lines }), asOf);
    assert.equal(stale.openingStale, true);
    const fresh = await loadBalanceSheet(
      fakeDb([], { loans: loan5, payments: pay, opening: true, openingLines: [{ code: "1103", d: 4_000_000 }, { code: "1101", d: 7 }, { code: "3106", k: 4_000_007 }] }),
      asOf,
    );
    assert.equal(fresh.openingStale, false);
  });

  it("kasRekonsiliasi: ledger cash (incl. mapped codes) vs sum of cash_accounts.balance", async () => {
    const cashAccounts = [
      { accountCode: "1101", balance: D(1_000) },
      { accountCode: null, balance: D(250) },
    ];
    const s = await loadBalanceSheet(fakeDb([{ j: "z", code: "1101", d: 1_000, date: "2026-01-01T00:00:00Z" }, { j: "z", code: "3106", k: 1_000, date: "2026-01-01T00:00:00Z" }], { cashAccounts }), new Date(Date.now() + 86_400_000));
    eq(s.kasRekonsiliasi!.ledger, 1_000);
    eq(s.kasRekonsiliasi!.subledger, 1_250);
    eq(s.kasRekonsiliasi!.selisih, -250);
    assert.equal(s.kasRekonsiliasi!.berlaku, true);
    const past = await loadBalanceSheet(fakeDb([], { cashAccounts }), jakartaDayEnd("2020-01-01"));
    assert.equal(past.kasRekonsiliasi!.berlaku, false);
  });

  it("incompleteOpening=true for migrated SLD- savings", async () => {
    const savings = [{ id: "s1", receiptNumber: "SLD-1", savingsType: "POKOK", transactionType: "SETORAN", amount: D(100_000) }];
    const s = await loadBalanceSheet(fakeDb([], { savings }), jakartaDayEnd("2027-01-31"));
    assert.equal(s.incompleteOpening, true);
  });
});
