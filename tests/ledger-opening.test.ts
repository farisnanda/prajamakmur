import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { DEFAULT_ACCOUNTS } from "../src/server/ledger/defaults";
import { LedgerError } from "../src/server/ledger/errors";
import { computeOpening, openingDate, openingState, parseManualInputs, postOpening, voidOpening } from "../src/server/ledger/openingBalance";

/* eslint-disable @typescript-eslint/no-explicit-any */
const D = (n: number | string) => new Prisma.Decimal(n);
const iso = (s: string) => new Date(s);

function model(rows: any[]) {
  return {
    findMany: async (args: any = {}) => {
      let list = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      if (args.cursor) list = list.slice(list.findIndex((r) => r.id === args.cursor.id) + (args.skip ?? 0));
      if (args.take) list = list.slice(0, args.take);
      return list;
    },
  };
}

type Seed = { cash?: any[]; loans?: any[]; payments?: any[]; savings?: any[]; inactive?: string[] };

function fakeDb(seed: Seed = {}) {
  const journals: any[] = [];
  let n = 0;
  const accounts = DEFAULT_ACCOUNTS.map((a) => ({ ...a, isActive: !(seed.inactive ?? []).includes(a.code) }));
  return {
    journals,
    cashTransaction: model(seed.cash ?? []),
    loan: model(seed.loans ?? []),
    loanPayment: model(seed.payments ?? []),
    savingsTransaction: model(seed.savings ?? []),
    account: {
      findMany: async ({ where }: any) => accounts.filter((a) => where.code.in.includes(a.code)),
    },
    journal: {
      findMany: async ({ where }: any) => journals.filter((j) => j.sourceType === where.sourceType),
      findUnique: async ({ where }: any) => {
        if (where.id) {
          const j = journals.find((x) => x.id === where.id);
          return j ? { ...j, details: j.details.create ?? j.details } : null;
        }
        const k = where.sourceType_sourceId;
        return journals.find((j) => j.sourceType === k.sourceType && j.sourceId === k.sourceId) ?? null;
      },
      create: async ({ data }: any) => {
        if (journals.some((j) => j.sourceType === data.sourceType && j.sourceId === data.sourceId))
          throw Object.assign(new Error("dup"), { code: "P2002" });
        const row = { id: `J${++n}`, ...data, details: data.details.create };
        journals.push(row);
        return row;
      },
    },
  };
}

const cash = (reference: string, date: string, id = reference) => ({ id, reference, transactionDate: iso(date) });
const loan = (over: any = {}) => ({
  id: "L1",
  loanNumber: "PJM-1",
  principalAmount: D(12000000),
  status: "ACTIVE",
  disbursedAt: iso("2026-01-01T00:00:00Z"),
  ...over,
});
const pay = (id: string, loanId: string, principal: number, receipt = `MIG-${id}`) => ({
  id,
  receiptNumber: receipt,
  loanId,
  principalComponent: D(principal),
});
const sav = (over: any = {}) => ({
  id: "S1",
  receiptNumber: "SLD-1",
  savingsType: "SUKARELA",
  transactionType: "SETORAN",
  amount: D(5000000),
  ...over,
});
const m = (accountCode: string, amount: number) => ({ accountCode, amount: D(amount) });
const sum = (lines: any[], k: "debit" | "credit") => lines.reduce((s, l) => s.plus(l[k]), D(0));
const find = (lines: any[], code: string) => lines.filter((l) => l.accountCode === code);

describe("computeOpening", () => {
  it("migrated loan 12jt with two MIG- payments of 1jt principal → piutang 10jt", async () => {
    const db = fakeDb({ loans: [loan()], payments: [pay("P1", "L1", 1000000), pay("P2", "L1", 1000000)] });
    const r = await computeOpening(db, []);
    assert.ok(r.autoPiutang.equals(10000000));
    const l = find(r.lines, "1103");
    assert.equal(l.length, 1);
    assert.ok(l[0].debit.equals(10000000));
  });

  it("loan with a real disbursement cash row is excluded", async () => {
    const db = fakeDb({
      loans: [loan(), loan({ id: "L2", loanNumber: "PJM-2", principalAmount: D(7000000) })],
      cash: [cash("KAS-PENCAIRAN-PJM-2", "2026-02-01T00:00:00Z")],
      payments: [pay("P9", "L2", 500000, "ANG-1")],
    });
    const r = await computeOpening(db, []);
    assert.ok(r.autoPiutang.equals(12000000));
  });

  it("only MIG- payments reduce piutang; pending loan excluded", async () => {
    const db = fakeDb({
      loans: [loan(), loan({ id: "L3", loanNumber: "PJM-3", status: "PENDING", disbursedAt: null })],
      payments: [pay("P1", "L1", 1000000), pay("P2", "L1", 900000, "ANG-REAL")],
    });
    assert.ok((await computeOpening(db, [])).autoPiutang.equals(11000000));
  });

  it("SLD- savings without cash credit 2101 / 3101 / 3102; real savings and cash-backed SLD- ignored", async () => {
    const db = fakeDb({
      savings: [
        sav(),
        sav({ id: "S2", receiptNumber: "SLD-2", savingsType: "POKOK", amount: D(10000000) }),
        sav({ id: "S3", receiptNumber: "WJB-3", savingsType: "WAJIB", amount: D(300000) }),
        sav({ id: "S4", receiptNumber: "TRX-9", amount: D(999) }),
        sav({ id: "S5", receiptNumber: "SLD-5", amount: D(777) }),
      ],
      cash: [cash("KAS-SLD-5", "2026-03-01T00:00:00Z")],
    });
    const r = await computeOpening(db, []);
    assert.ok(r.autoSimpanan.SUKARELA.equals(5000000));
    assert.ok(r.autoSimpanan.POKOK.equals(10000000));
    assert.ok(r.autoSimpanan.WAJIB.equals(300000));
    assert.ok(find(r.lines, "2101")[0].credit.equals(5000000));
    assert.ok(find(r.lines, "3101")[0].credit.equals(10000000));
    assert.ok(find(r.lines, "3102")[0].credit.equals(300000));
  });

  it("old TRX- pokok with a cash row but no journal credits 3101; journaled, voided and non-pokok TRX- are ignored", async () => {
    const pokok = (id: string, over: any = {}) =>
      sav({ id, receiptNumber: `TRX-${id}`, savingsType: "POKOK", amount: D(500000), ...over });
    const db = fakeDb({
      savings: [
        pokok("A"),
        pokok("B"),
        pokok("C", { voidedAt: iso("2026-02-01T00:00:00Z") }),
        pokok("D"),
        sav({ id: "E", receiptNumber: "TRX-E", savingsType: "WAJIB", amount: D(300000) }),
      ],
      cash: ["A", "B", "C", "E"].map((x) => cash(`KAS-TRX-${x}`, "2026-03-01T00:00:00Z")),
    });
    db.journals.push({ id: "J0", sourceType: "SIMPANAN", sourceId: "B", details: [] });
    const r = await computeOpening(db, []);
    assert.ok(r.autoSimpanan.POKOK.equals(500000)); // only A: B journaled, C voided, D has no cash row
    assert.ok(r.autoSimpanan.WAJIB.isZero());
    assert.ok(find(r.lines, "3101")[0].credit.equals(500000));
  });

  it("migrated withdrawal reduces the balance", async () => {
    const db = fakeDb({ savings: [sav(), sav({ id: "S2", receiptNumber: "SLD-2", transactionType: "PENARIKAN", amount: D(1000000) })] });
    assert.ok((await computeOpening(db, [])).autoSimpanan.SUKARELA.equals(4000000));
  });

  it("manual kas 6.3jt + piutang 5jt + inventaris 4jt vs pokok 10jt + sukarela 5jt → plug 300rb credit 3106, balanced", async () => {
    const db = fakeDb({
      loans: [loan({ principalAmount: D(5000000) })],
      savings: [sav(), sav({ id: "S2", receiptNumber: "SLD-2", savingsType: "POKOK", amount: D(10000000) })],
    });
    const r = await computeOpening(db, [m("1101", 6300000), m("1201", 4000000)]);
    assert.ok(r.plug.equals(300000));
    const p = find(r.lines, "3106");
    assert.equal(p.length, 1);
    assert.ok(p[0].credit.equals(300000) && p[0].debit.equals(0));
    assert.ok(sum(r.lines, "debit").equals(sum(r.lines, "credit")));
  });

  it("negative plug debits 3106 and stays balanced", async () => {
    const db = fakeDb({ savings: [sav({ amount: D(1000000) })] });
    const r = await computeOpening(db, [m("1101", 200000)]);
    assert.ok(r.plug.equals(-800000));
    const p = find(r.lines, "3106")[0];
    assert.ok(p.debit.equals(800000) && p.credit.equals(0));
    assert.ok(sum(r.lines, "debit").equals(sum(r.lines, "credit")));
  });

  it("credit-normal manual account is credited; no plug line when already balanced", async () => {
    const db = fakeDb();
    const r = await computeOpening(db, [m("1101", 100), m("3103", 100)]);
    assert.ok(find(r.lines, "3103")[0].credit.equals(100));
    assert.equal(find(r.lines, "3106").length, 0);
    assert.ok(r.plug.isZero());
  });

  it("rejects non-positive, unknown and inactive manual accounts", async () => {
    const db = fakeDb({ inactive: ["1105"] });
    for (const [input, code] of [
      [[m("1101", 0)], "INVALID_AMOUNT"],
      [[m("1101", -5)], "INVALID_AMOUNT"],
      [[m("9999", 5)], "OPENING_ACCOUNT_INVALID"],
      [[m("4101", 5)], "OPENING_ACCOUNT_INVALID"],
      [[m("5201", 5)], "OPENING_ACCOUNT_INVALID"],
      [[m("1105", 5)], "ACCOUNT_INACTIVE"],
    ] as const)
      await assert.rejects(computeOpening(db, [...input]), (e: any) => e instanceof LedgerError && e.code === code);
  });

  it("rejects manual input on auto/plug accounts", async () => {
    const db = fakeDb();
    for (const code of ["1103", "3101", "3102", "2101", "3106"])
      await assert.rejects(computeOpening(db, [m(code, 5)]), (e: any) => e.code === "OPENING_ACCOUNT_RESERVED");
  });

  it("date = Jakarta day start before the oldest cash row", async () => {
    // 2026-03-10 02:00 UTC = 09:00 WIB on 10 Mar → opening 9 Mar 00:00 WIB = 8 Mar 17:00 UTC
    const db = fakeDb({ cash: [cash("A", "2026-05-01T00:00:00Z"), cash("B", "2026-03-10T02:00:00Z")] });
    assert.equal((await computeOpening(db, [])).date.toISOString(), "2026-03-08T17:00:00.000Z");
    // 2026-03-10 20:00 UTC = 03:00 WIB on 11 Mar → 10 Mar 00:00 WIB = 9 Mar 17:00 UTC
    assert.equal(openingDate(iso("2026-03-10T20:00:00Z")).toISOString(), "2026-03-09T17:00:00.000Z");
  });

  it("no cash rows: falls back to the day before today (Jakarta)", async () => {
    const now = iso("2026-12-07T10:00:00Z"); // 17:00 WIB 7 Dec → 6 Dec 00:00 WIB
    assert.equal((await computeOpening(fakeDb(), [], now)).date.toISOString(), "2026-12-05T17:00:00.000Z");
  });
});

describe("postOpening / voidOpening", () => {
  const preview = async (db: any) => computeOpening(db, [m("1101", 6300000)]);

  it("posts SALDO_AWAL opening-n balanced; duplicate active opening refused", async () => {
    const db: any = fakeDb({ savings: [sav({ amount: D(1000000) })] });
    const p = await preview(db);
    const { journalId } = await postOpening(db, p, 1);
    const j = db.journals.find((x: any) => x.id === journalId);
    assert.equal(j.sourceType, "SALDO_AWAL");
    assert.equal(j.sourceId, "opening-1");
    await assert.rejects(postOpening(db, p, 2), (e: any) => e instanceof LedgerError && e.code === "DUPLICATE");
  });

  it("void then repost uses n+1", async () => {
    const db: any = fakeDb({ savings: [sav({ amount: D(1000000) })] });
    const p = await preview(db);
    const { journalId } = await postOpening(db, p, 1);
    const rev = await voidOpening(db, journalId);
    const reversed = db.journals.find((x: any) => x.id === rev.journalId);
    assert.equal(reversed.sourceType, "KOREKSI");
    assert.ok(reversed.details.every((d: any, i: number) => d.debit.equals(db.journals[0].details[i].credit)));
    await postOpening(db, p, 2);
    assert.ok(db.journals.some((x: any) => x.sourceId === "opening-2"));
    await assert.rejects(voidOpening(db, "nope"), (e: any) => e.code === "JOURNAL_NOT_FOUND");
  });

  it("void reverses at the opening date; net as of that date after void+repost equals one opening", async () => {
    const db: any = fakeDb({ savings: [sav({ amount: D(1000000) })], cash: [cash("A", "2026-03-10T02:00:00Z")] });
    const p = await preview(db);
    const { journalId } = await postOpening(db, p, 1);
    const rev = await voidOpening(db, journalId);
    await postOpening(db, p, 2);
    const reversal = db.journals.find((x: any) => x.id === rev.journalId);
    assert.equal(reversal.transactionDate.getTime(), p.date.getTime());
    let net = D(0);
    for (const j of db.journals.filter((x: any) => x.transactionDate <= p.date))
      for (const d of j.details) if (d.accountCode === "1101") net = net.plus(d.debit).minus(d.credit);
    assert.ok(net.equals(6300000));
  });

  it("refuses an empty opening", async () => {
    const db: any = fakeDb();
    await assert.rejects(postOpening(db, await computeOpening(db, []), 1), (e: any) => e.code === "INVALID_AMOUNT");
  });

  it("refuses posting when an account became inactive", async () => {
    const db: any = fakeDb({ inactive: ["1101"] });
    const p = await computeOpening(fakeDb(), [m("1101", 100)]);
    await assert.rejects(postOpening(db, p, 1), (e: any) => e.code === "ACCOUNT_INACTIVE");
  });

  it("openingState: next counts all openings, active is the non-reversed one", async () => {
    const db: any = fakeDb({ savings: [sav({ amount: D(1000000) })] });
    assert.deepEqual(await openingState(db), { activeJournalId: null, next: 1 });
    const p = await preview(db);
    const a = await postOpening(db, p, 1);
    assert.deepEqual(await openingState(db), { activeJournalId: a.journalId, next: 2 });
    await voidOpening(db, a.journalId);
    assert.deepEqual(await openingState(db), { activeJournalId: null, next: 2 });
    const b = await postOpening(db, p, 2);
    assert.deepEqual(await openingState(db), { activeJournalId: b.journalId, next: 3 });
  });
});

describe("parseManualInputs", () => {
  const get = (o: Record<string, string>) => (k: string) => o[k];
  it("parses fixed and free rows, skips empty", () => {
    const r = parseManualInputs(get({ "amt-1101": "6300000", "amt-1102": "", "xc-0": "1201", "xa-0": "4.000.000" }), ["1101", "1102"]);
    assert.deepEqual(r.map((x) => [x.accountCode, x.amount.toString()]), [["1101", "6300000"], ["1201", "4000000"]]);
  });
  it("accepts Indonesian separators", () => {
    const one = (v: string) => parseManualInputs(get({ "amt-1101": v }), ["1101"])[0].amount.toString();
    assert.equal(one("1.500.000,50"), "1500000.5");
    assert.equal(one("1500000.25"), "1500000.25");
    assert.equal(one("12,5"), "12.5");
  });
  it("bad amount format → OPENING_AMOUNT_FORMAT", () => {
    for (const v of ["abc", "1,2,3", "1.5.5", "-5", "1e5"])
      assert.throws(() => parseManualInputs(get({ "amt-1101": v }), ["1101"]), (e: any) => e.code === "OPENING_AMOUNT_FORMAT");
  });
  it("bad/reserved account code and amount without account", () => {
    assert.throws(() => parseManualInputs(get({ "xc-0": "12", "xa-0": "5" }), []), (e: any) => e.code === "OPENING_ACCOUNT_INVALID");
    assert.throws(() => parseManualInputs(get({ "xa-0": "5" }), []), (e: any) => e.code === "OPENING_ACCOUNT_INVALID");
    assert.throws(() => parseManualInputs(get({ "xc-0": "3106", "xa-0": "5" }), []), (e: any) => e.code === "OPENING_ACCOUNT_RESERVED");
    assert.throws(() => parseManualInputs(get({}), ["2101"]), (e: any) => e.code === "OPENING_ACCOUNT_RESERVED");
  });
});
