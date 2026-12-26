import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { DEFAULT_RULES } from "../src/server/ledger/defaults";
import { LedgerError, ledgerMessageByCode } from "../src/server/ledger/errors";
import {
  expensePostInput,
  loanDisbursementPostInput,
  loanPaymentPostInput,
  manualCashPostInput,
  postExpense,
  postLoanDisbursement,
  postLoanPayment,
  postManualCash,
  postSavingsTransaction,
  savingsPostInput,
} from "../src/server/ledger/events";
import { applyBackfill, planBackfill } from "../src/server/ledger/backfill";

/* eslint-disable @typescript-eslint/no-explicit-any */
const D = (n: number | string) => new Prisma.Decimal(n);
const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

/** Fake Prisma model: findMany with id-cursor pagination (take/skip/cursor), ignores select. */
function model(rows: any[], calls?: any[]) {
  return {
    findMany: async (args: any = {}) => {
      calls?.push(args);
      let list = [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      if (args.cursor) {
        const i = list.findIndex((r) => r.id === args.cursor.id);
        list = list.slice(i + (args.skip ?? 0));
      } else if (args.skip) list = list.slice(args.skip);
      if (args.take) list = list.slice(0, args.take);
      return list;
    },
    count: async () => rows.length,
  };
}

const CASH_ACCOUNTS = [
  { id: "bank", code: "KAS_UMUM_BANK", accountCode: "1102" },
  { id: "tunai", code: "KAS_UMUM_TUNAI", accountCode: "1101" },
  { id: "cad", code: "KAS_CADANGAN", accountCode: null },
];
const RULES = DEFAULT_RULES.map((r) => ({ ...r, version: 1 }));

type Seed = {
  loans?: any[];
  payments?: any[];
  savings?: any[];
  requests?: any[];
  cash?: any[];
  expenses?: any[];
  journals?: any[];
  rules?: any[];
  cashAccounts?: any[];
};

function fakeDb(seed: Seed = {}, calls?: any[]) {
  return {
    loan: model(seed.loans ?? [], calls),
    loanPayment: model(seed.payments ?? [], calls),
    savingsTransaction: model(seed.savings ?? [], calls),
    savingsWithdrawalRequest: model(seed.requests ?? [], calls),
    cashTransaction: model(seed.cash ?? [], calls),
    cashAccount: model(seed.cashAccounts ?? CASH_ACCOUNTS, calls),
    operationalExpense: model(seed.expenses ?? [], calls),
    journal: model(seed.journals ?? [], calls),
    postingRule: model((seed.rules ?? RULES).map((r: any, i: number) => ({ id: `r${i}`, ...r })), calls),
  };
}

let seq = 0;
const cashRow = (reference: string, over: any = {}) => ({
  id: `ct${++seq}`,
  reference,
  accountId: "bank",
  type: "INFLOW",
  amount: D(0),
  transactionDate: day("2026-07-10"),
  description: reference,
  note: null,
  ...over,
});
const loan = (over: any = {}) => ({
  id: "L1",
  loanNumber: "PJM-1783331813790-BA43",
  principalAmount: D(20000000),
  status: "ACTIVE",
  disbursedAt: new Date("2026-07-06T03:07:01.040Z"),
  note: null,
  ...over,
});
const payment = (over: any = {}) => ({
  id: "P1",
  receiptNumber: "ANG-1783332435074-0-1E8C8",
  loanId: "L1",
  amount: D(2092808),
  principalComponent: D("1926141.33"),
  interestComponent: D("166666.67"),
  paymentDate: day("2026-07-05"),
  ...over,
});
const saving = (over: any = {}) => ({
  id: "S1",
  receiptNumber: "TRX-1783311474253-52538C",
  memberId: "M1",
  member: { name: "Rafif" },
  savingsType: "SUKARELA",
  transactionType: "SETORAN",
  amount: D(200000),
  transactionDate: day("2026-07-05"),
  periodKey: null,
  note: null,
  ...over,
});

const keys = (plan: any) => plan.journals.map((j: any) => `${j.sourceType}:${j.sourceId}`);
const unclassifiedIds = (plan: any) => plan.unclassified.map((u: any) => `${u.kind}:${u.id}`);

describe("planBackfill: pinjaman (pencairan)", () => {
  it("loan with KAS-PENCAIRAN row → one PENCAIRAN_PINJAMAN input matching the live builder", async () => {
    const l = loan();
    const db = fakeDb({
      loans: [l],
      cash: [cashRow(`KAS-PENCAIRAN-${l.loanNumber}`, { type: "OUTFLOW", amount: D(20000000), accountId: "tunai" })],
    });
    const plan = await planBackfill(db);
    assert.equal(plan.journals.length, 1);
    const j = plan.journals[0];
    assert.equal(j.eventType, "PENCAIRAN_PINJAMAN");
    assert.equal(j.sourceType, "PINJAMAN");
    assert.equal(j.sourceId, "L1");
    assert.equal(j.cashAccountId, "tunai");
    assert.equal(j.date.getTime(), l.disbursedAt.getTime());
    assert.ok(j.amounts.total.equals(20000000));
    assert.deepEqual(j, loanDisbursementPostInput(l, "tunai"));
    assert.deepEqual(plan.unclassified, []);
  });

  it("loan without cash row but with MIG- payments → migrated: no journal, not unclassified", async () => {
    const l = loan({ loanNumber: "PJM-9-AAAA" });
    const db = fakeDb({
      loans: [l],
      payments: [payment({ id: "P9", receiptNumber: "MIG-PJM-9-AAAA-1" })],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(plan.unclassified, []);
    assert.equal(plan.migrated.loans, 1);
    assert.equal(plan.migrated.loanPayments, 1);
  });

  it("loan without cash row whose note marks Excel migration → migrated", async () => {
    const db = fakeDb({ loans: [loan({ note: "Dicatat manual dari data Excel sebelum aplikasi dipakai.", status: "LUNAS" })] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(plan.unclassified, []);
    assert.equal(plan.migrated.loans, 1);
  });

  it("disbursed loan without cash row, no MIG, no Excel note → unclassified", async () => {
    const db = fakeDb({ loans: [loan()] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan), ["loan:L1"]);
    assert.equal(plan.unclassified[0].reason, "pinjaman tanpa baris kas pencairan dan bukan migrasi");
  });

  it("LUNAS loan without disbursedAt and without cash row → unclassified (status says money moved)", async () => {
    const db = fakeDb({ loans: [loan({ status: "LUNAS", disbursedAt: null })] });
    const plan = await planBackfill(db);
    assert.deepEqual(unclassifiedIds(plan), ["loan:L1"]);
  });

  it("not-yet-disbursed loans (SUBMITTED/REJECTED, no disbursedAt) are ignored", async () => {
    const db = fakeDb({
      loans: [loan({ id: "L1", status: "SUBMITTED", disbursedAt: null }), loan({ id: "L2", loanNumber: "PJM-2", status: "REJECTED", disbursedAt: null })],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(plan.unclassified, []);
  });

  it("pencairan cash row with an amount different from principalAmount → unclassified", async () => {
    const l = loan();
    const db = fakeDb({
      loans: [l],
      cash: [cashRow(`KAS-PENCAIRAN-${l.loanNumber}`, { type: "OUTFLOW", amount: D(19000000) })],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan), ["loan:L1"]);
  });
});

describe("planBackfill: angsuran", () => {
  it("MIG- payment → no journal", async () => {
    const db = fakeDb({ payments: [payment({ receiptNumber: "MIG-PJM-1-1" })] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(plan.unclassified, []);
  });

  it("real payment with KAS-POKOK/KAS-BUNGA rows → ANGSURAN with stored components (live builder)", async () => {
    const p = payment();
    const db = fakeDb({
      payments: [p],
      cash: [
        cashRow(`KAS-POKOK-${p.receiptNumber}`, { amount: p.principalComponent }),
        cashRow(`KAS-BUNGA-${p.receiptNumber}`, { amount: p.interestComponent }),
      ],
    });
    const plan = await planBackfill(db);
    assert.equal(plan.journals.length, 1);
    const j = plan.journals[0];
    assert.equal(j.eventType, "ANGSURAN");
    assert.equal(j.sourceType, "ANGSURAN");
    assert.equal(j.sourceId, "P1");
    assert.ok(j.amounts.pokok!.equals("1926141.33"));
    assert.ok(j.amounts.bunga!.equals("166666.67"));
    assert.ok(j.amounts.total.equals(2092808));
    assert.deepEqual(j, loanPaymentPostInput(p, "bank"));
  });

  it("interest-first payment (pokok 0, only KAS-BUNGA row) → ANGSURAN with pokok 0", async () => {
    const p = payment({ amount: D(900000), principalComponent: D(0), interestComponent: D(900000) });
    const db = fakeDb({ payments: [p], cash: [cashRow(`KAS-BUNGA-${p.receiptNumber}`, { amount: D(900000) })] });
    const plan = await planBackfill(db);
    assert.equal(plan.journals.length, 1);
    assert.ok(plan.journals[0].amounts.pokok!.equals(0));
    assert.ok(plan.totals.debit.equals(900000) && plan.totals.credit.equals(900000));
  });

  it("migrated loan + real payment (has cash rows) → payment still journaled", async () => {
    const l = loan({ note: "Dicatat manual dari data Excel sebelum aplikasi dipakai." });
    const p = payment();
    const db = fakeDb({
      loans: [l],
      payments: [payment({ id: "P0", receiptNumber: `MIG-${l.loanNumber}-1` }), p],
      cash: [
        cashRow(`KAS-POKOK-${p.receiptNumber}`, { amount: p.principalComponent }),
        cashRow(`KAS-BUNGA-${p.receiptNumber}`, { amount: p.interestComponent }),
      ],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(keys(plan), ["ANGSURAN:P1"]);
    assert.deepEqual(plan.unclassified, []);
  });

  it("non-MIG payment without cash rows → unclassified", async () => {
    const db = fakeDb({ payments: [payment()] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan), ["loanPayment:P1"]);
  });

  it("cash row amount disagreeing with the stored component → unclassified", async () => {
    const p = payment();
    const db = fakeDb({
      payments: [p],
      cash: [
        cashRow(`KAS-POKOK-${p.receiptNumber}`, { amount: D(1) }),
        cashRow(`KAS-BUNGA-${p.receiptNumber}`, { amount: p.interestComponent }),
      ],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan), ["loanPayment:P1"]);
  });

  it("legacy single KAS-<receipt> row, even with the full amount → unclassified, not journaled (rebalance cannot correct it)", async () => {
    const p = payment({ receiptNumber: "ANG-1783319140944-0833D" });
    const row = cashRow(`KAS-${p.receiptNumber}`, { amount: p.amount, accountId: "tunai" });
    const db = fakeDb({ payments: [p], cash: [row] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    // the payment is listed once; its legacy cash row is not double-listed as orphan cash
    assert.deepEqual(unclassifiedIds(plan), ["loanPayment:P1"]);
    assert.match(plan.unclassified[0].reason, /format lama/);
  });

  it("legacy KAS-<receipt> row whose amount differs from the payment → unclassified", async () => {
    const p = payment({ receiptNumber: "ANG-1783319140944-0833D" });
    const db = fakeDb({ payments: [p], cash: [cashRow(`KAS-${p.receiptNumber}`, { amount: D(100000) })] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan).sort(), ["loanPayment:P1"]);
  });

  it("legacy batch rows KAS-ANGSURAN-… are not guessed: payments and the row are unclassified", async () => {
    const p = payment({ receiptNumber: "ANG-1783314283961-0-33F50", amount: D(544900), principalComponent: D("461566.67"), interestComponent: D("83333.33") });
    const batch = cashRow("KAS-ANGSURAN-2026-07-1783314283976", { amount: D(544900) });
    const db = fakeDb({ payments: [p], cash: [batch] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan).sort(), [`cash:${batch.id}`, "loanPayment:P1"]);
  });
});

describe("planBackfill: simpanan", () => {
  it("SLD- and WJB- savings (migration) → no journal, not unclassified", async () => {
    const db = fakeDb({
      savings: [
        saving({ id: "S1", receiptNumber: "SLD-1-AAAAAA" }),
        saving({ id: "S2", receiptNumber: "WJB-1-0-AAAAA", savingsType: "WAJIB", periodKey: "2025-01" }),
      ],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(plan.unclassified, []);
    assert.equal(plan.migrated.savings, 2);
  });

  it("old TRX- pokok with cash row and no journal → covered by Saldo Awal (no journal, cash claimed); a journaled one is untouched", async () => {
    const p1 = saving({ id: "P1", receiptNumber: "TRX-P1", savingsType: "POKOK" });
    const p2 = saving({ id: "P2", receiptNumber: "TRX-P2", savingsType: "POKOK" });
    const db = fakeDb({
      savings: [p1, p2],
      cash: [
        cashRow("KAS-TRX-P1", { amount: p1.amount, accountId: "bank" }),
        cashRow("KAS-TRX-P2", { amount: p2.amount, accountId: "bank" }),
      ],
      journals: [{ id: "J1", sourceType: "SIMPANAN", sourceId: "P2" }],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(plan.unclassified, []);
    assert.equal(plan.migrated.savings, 1); // P1 only; P2 already has its journal
  });

  it("TRX- savings with KAS-<receipt> → SIMPANAN journal on that row's account", async () => {
    const s = saving();
    const db = fakeDb({ savings: [s], cash: [cashRow(`KAS-${s.receiptNumber}`, { amount: s.amount, accountId: "tunai" })] });
    const plan = await planBackfill(db);
    assert.equal(plan.journals.length, 1);
    const j = plan.journals[0];
    assert.equal(j.eventType, "SETORAN_SUKARELA");
    assert.equal(j.sourceType, "SIMPANAN");
    assert.equal(j.sourceId, "S1");
    assert.equal(j.cashAccountId, "tunai");
    assert.deepEqual(
      j,
      savingsPostInput(
        { id: s.id, memberName: "Rafif", savingsType: "SUKARELA", transactionType: "SETORAN", amount: s.amount, transactionDate: s.transactionDate },
        "tunai",
      ),
    );
  });

  it("TRX- savings whose KAS-<receipt> direction does not match → unclassified", async () => {
    const s = saving();
    const db = fakeDb({ savings: [s], cash: [cashRow(`KAS-${s.receiptNumber}`, { amount: s.amount, type: "OUTFLOW" })] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan), ["savings:S1"]);
  });

  it("bulk wajib TRX- receipts with only the batch row KAS-WAJIB-… → journaled on the batch account", async () => {
    const date = day("2026-08-01");
    const s1 = saving({ id: "S1", receiptNumber: "TRX-1783000000000-0-AAAAAA", savingsType: "WAJIB", periodKey: "2026-08", amount: D(300000), transactionDate: date });
    const s2 = saving({ id: "S2", receiptNumber: "TRX-1783000000001-1-BBBBBB", savingsType: "WAJIB", periodKey: "2026-08", amount: D(200000), transactionDate: date });
    const batch = cashRow("KAS-WAJIB-2026-08-1783000000005", {
      amount: D(500000),
      transactionDate: date,
      accountId: "tunai",
      description: "Setoran Simpanan Wajib serentak 2026-08 (2 anggota)",
    });
    const db = fakeDb({ savings: [s1, s2], cash: [batch] });
    const plan = await planBackfill(db);
    assert.deepEqual(keys(plan), ["SIMPANAN:S1", "SIMPANAN:S2"]);
    assert.ok(plan.journals.every((j: any) => j.cashAccountId === "tunai" && j.eventType === "SETORAN_WAJIB"));
    assert.deepEqual(plan.unclassified, []);
  });

  it("two bulk wajib batches on the same date/period are split by timestamp", async () => {
    const date = day("2026-08-01");
    const w = (id: string, ms: number, amount: number) =>
      saving({ id, receiptNumber: `TRX-${ms}-0-${id}XXXX`, savingsType: "WAJIB", periodKey: "2026-08", amount: D(amount), transactionDate: date });
    const db = fakeDb({
      savings: [w("SA", 1783000000000, 300000), w("SB", 1783000009000, 200000)],
      cash: [
        cashRow("KAS-WAJIB-2026-08-1783000000002", { amount: D(300000), transactionDate: date, accountId: "bank", description: "Setoran Simpanan Wajib serentak 2026-08 (1 anggota)" }),
        cashRow("KAS-WAJIB-2026-08-1783000009003", { amount: D(200000), transactionDate: date, accountId: "tunai", description: "Setoran Simpanan Wajib serentak 2026-08 (1 anggota)" }),
      ],
    });
    const plan = await planBackfill(db);
    const byId = Object.fromEntries(plan.journals.map((j: any) => [j.sourceId, j.cashAccountId]));
    assert.deepEqual(byId, { SA: "bank", SB: "tunai" });
  });

  it("bulk wajib batch whose total does not match its receipts → all unclassified", async () => {
    const date = day("2026-08-01");
    const s1 = saving({ id: "S1", receiptNumber: "TRX-1783000000000-0-AAAAAA", savingsType: "WAJIB", periodKey: "2026-08", amount: D(300000), transactionDate: date });
    const batch = cashRow("KAS-WAJIB-2026-08-1783000000005", { amount: D(999), transactionDate: date, description: "Setoran Simpanan Wajib serentak 2026-08 (1 anggota)" });
    const db = fakeDb({ savings: [s1], cash: [batch] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan).sort(), [`cash:${batch.id}`, "savings:S1"]);
  });

  it("TRX- withdrawal linked to KAS-<requestNumber> → PENARIKAN_SUKARELA", async () => {
    const s = saving({
      id: "S5",
      receiptNumber: "TRX-1782998862269-DBA17",
      transactionType: "PENARIKAN",
      note: "Penarikan PS-1782997721021-957B2 · Transfer Sudah",
    });
    const db = fakeDb({
      savings: [s],
      requests: [{ id: "R1", requestNumber: "PS-1782997721021-957B2", memberId: "M1", amount: D(200000), status: "TRANSFERRED" }],
      cash: [cashRow("KAS-PS-1782997721021-957B2", { type: "OUTFLOW", amount: D(200000) })],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(keys(plan), ["SIMPANAN:S5"]);
    assert.equal(plan.journals[0].eventType, "PENARIKAN_SUKARELA");
    assert.equal(plan.journals[0].cashAccountId, "bank");
    assert.deepEqual(plan.unclassified, []);
  });

  it("TRX- withdrawal whose request has no cash row → unclassified", async () => {
    const s = saving({ transactionType: "PENARIKAN", note: "Penarikan PS-1-AAAAA · Transfer X" });
    const db = fakeDb({
      savings: [s],
      requests: [{ id: "R1", requestNumber: "PS-1-AAAAA", memberId: "M1", amount: D(200000), status: "TRANSFERRED" }],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan), ["savings:S1"]);
  });

  it("TRX- setoran without any cash link → unclassified", async () => {
    const db = fakeDb({ savings: [saving()] });
    const plan = await planBackfill(db);
    assert.deepEqual(unclassifiedIds(plan), ["savings:S1"]);
  });

  it("unknown receipt prefix → unclassified", async () => {
    const s = saving({ receiptNumber: "XYZ-1" });
    const db = fakeDb({ savings: [s], cash: [cashRow("KAS-XYZ-1", { amount: s.amount })] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.ok(unclassifiedIds(plan).includes("savings:S1"));
  });
});

describe("planBackfill: belanja dan kas manual", () => {
  it("expense → BELANJA_<category> on its own account; its KAS-BO mirror row is not manual cash", async () => {
    const e = { id: "E1", expenseNumber: "BO-1783000464243-D1352", category: "MAKAN_MINUM", accountId: "bank", amount: D(100000), transactionDate: day("2026-07-02"), description: "Souvenir" };
    const db = fakeDb({ expenses: [e], cash: [cashRow("KAS-BO-1783000464243-D1352", { type: "OUTFLOW", amount: D(100000) })] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, [expensePostInput(e as any, "bank")]);
    assert.equal(plan.journals[0].eventType, "BELANJA_MAKAN_MINUM");
    assert.deepEqual(plan.unclassified, []);
  });

  it("manual cash KAS-<ms>-<5> → KAS_MANUAL_MASUK / KELUAR with sourceId = cash row id", async () => {
    const inflow = cashRow("KAS-1782998575423-C29A1", { amount: D(2000000), description: "Dana Cadangan" });
    const outflow = cashRow("KAS-1782998614295-FA94F", { amount: D(1000), type: "OUTFLOW", accountId: "tunai", transactionDate: day("2026-07-11") });
    const db = fakeDb({ cash: [inflow, outflow] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, [
      manualCashPostInput({ id: inflow.id, type: "INFLOW", amount: inflow.amount, transactionDate: inflow.transactionDate, description: inflow.description }, "bank"),
      manualCashPostInput({ id: outflow.id, type: "OUTFLOW", amount: outflow.amount, transactionDate: outflow.transactionDate, description: outflow.description }, "tunai"),
    ]);
    assert.equal(plan.journals[0].sourceType, "KAS_MANUAL");
    assert.equal(plan.journals[0].eventType, "KAS_MANUAL_MASUK");
    assert.equal(plan.journals[1].eventType, "KAS_MANUAL_KELUAR");
  });

  it("cash rows with unknown references or orphaned flow references → unclassified", async () => {
    const rek = cashRow("KAS-REKONSILIASI-SIMPANAN-AWAL", { amount: D(1000000) });
    const orphan = cashRow("KAS-PENCAIRAN-PJM-NOPE", { type: "OUTFLOW", amount: D(5) });
    const orphanSaving = cashRow("KAS-TRX-1-NOPE", { amount: D(5) });
    const db = fakeDb({ cash: [rek, orphan, orphanSaving] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.deepEqual(unclassifiedIds(plan).sort(), [`cash:${rek.id}`, `cash:${orphan.id}`, `cash:${orphanSaving.id}`].sort());
  });
});

describe("planBackfill: plan-level", () => {
  it("existing journal → excluded from journals and counted in skippedExisting", async () => {
    const s = saving();
    const db = fakeDb({
      savings: [s],
      cash: [cashRow(`KAS-${s.receiptNumber}`, { amount: s.amount })],
      journals: [{ id: "j1", sourceType: "SIMPANAN", sourceId: "S1" }],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.journals, []);
    assert.equal(plan.skippedExisting, 1);
  });

  it("cash account with null accountCode → its code is in unmappedCash (deduped); journal still planned", async () => {
    const a = cashRow("KAS-1782998575423-C29A1", { amount: D(10), accountId: "cad" });
    const b = cashRow("KAS-1782998575424-C29A2", { amount: D(20), accountId: "cad" });
    const db = fakeDb({ cash: [a, b] });
    const plan = await planBackfill(db);
    assert.deepEqual(plan.unmappedCash, ["KAS_CADANGAN"]);
    assert.equal(plan.journals.length, 2);
  });

  it("mixed set: totals debit == credit, countsByEvent, ordered by date ascending", async () => {
    const l = loan({ disbursedAt: day("2026-07-03") });
    const p = payment({ paymentDate: day("2026-07-20") });
    const s = saving({ transactionDate: day("2026-07-01") });
    const e = { id: "E1", expenseNumber: "BO-1-AAAAA", category: "HONORARIUM_SIDANG", accountId: "tunai", amount: D(75000), transactionDate: day("2026-07-15"), description: "Sidang" };
    const m = cashRow("KAS-1782998575423-C29A1", { amount: D(1000000), transactionDate: day("2026-07-02") });
    const db = fakeDb({
      loans: [l],
      payments: [p],
      savings: [s],
      expenses: [e],
      cash: [
        cashRow(`KAS-PENCAIRAN-${l.loanNumber}`, { type: "OUTFLOW", amount: l.principalAmount }),
        cashRow(`KAS-POKOK-${p.receiptNumber}`, { amount: p.principalComponent }),
        cashRow(`KAS-BUNGA-${p.receiptNumber}`, { amount: p.interestComponent }),
        cashRow(`KAS-${s.receiptNumber}`, { amount: s.amount }),
        cashRow(`KAS-${e.expenseNumber}`, { type: "OUTFLOW", amount: e.amount }),
        m,
      ],
    });
    const plan = await planBackfill(db);
    assert.deepEqual(keys(plan), ["SIMPANAN:S1", `KAS_MANUAL:${m.id}`, "PINJAMAN:L1", "BELANJA:E1", "ANGSURAN:P1"]);
    assert.ok(plan.totals.debit.equals(plan.totals.credit));
    // 200000 + 1000000 + 20000000 + 75000 + 2092808
    assert.ok(plan.totals.debit.equals(23367808));
    assert.deepEqual(plan.countsByEvent, {
      SETORAN_SUKARELA: 1,
      KAS_MANUAL_MASUK: 1,
      PENCAIRAN_PINJAMAN: 1,
      BELANJA_HONORARIUM_SIDANG: 1,
      ANGSURAN: 1,
    });
    assert.deepEqual(plan.unclassified, []);
  });

  it("reads in pages (take + cursor) and gives the same plan for any page size", async () => {
    const rows = Array.from({ length: 5 }, (_, i) =>
      cashRow(`KAS-178299857542${i}-C29A${i}`, { id: `cm${i}`, amount: D(10 + i), transactionDate: day(`2026-07-1${i}`) }),
    );
    const calls: any[] = [];
    const small = await planBackfill(fakeDb({ cash: rows }, calls), { pageSize: 2 });
    const big = await planBackfill(fakeDb({ cash: rows }));
    assert.deepEqual(keys(small), keys(big));
    assert.equal(small.journals.length, 5);
    assert.ok(calls.every((c) => c.take === 2));
    assert.ok(calls.some((c) => c.cursor));
  });

  it("is read-only: the fake db has no write methods and planning succeeds", async () => {
    const db = fakeDb({ cash: [cashRow("KAS-1782998575423-C29A1", { amount: D(10) })] });
    await planBackfill(db);
  });
});

/** Fake transaction for postJournal (writes journals). */
function fakeTx(seedJournals: any[] = []) {
  const journals: any[] = [...seedJournals];
  const tx: any = {
    postingRule: {
      findUnique: async ({ where }: any) => {
        const r = RULES.find((x) => x.eventType === where.eventType);
        return r ? { ...r } : null;
      },
    },
    cashAccount: { findUnique: async ({ where }: any) => CASH_ACCOUNTS.find((c) => c.id === where.id) ?? null },
    account: { findMany: async ({ where }: any) => where.code.in.map((code: string) => ({ code, isActive: true })) },
    journal: {
      findUnique: async ({ where }: any) => {
        const k = where.sourceType_sourceId;
        return journals.find((j) => j.sourceType === k.sourceType && j.sourceId === k.sourceId) ?? null;
      },
      create: async ({ data }: any) => {
        const j = { id: `j${journals.length + 1}`, ...data, details: data.details.create };
        journals.push(j);
        return j;
      },
    },
  };
  return { tx, journals };
}

describe("applyBackfill", () => {
  const db = () =>
    fakeDb({
      cash: [
        cashRow("KAS-1782998575423-C29A1", { id: "m1", amount: D(10) }),
        cashRow("KAS-1782998575424-C29A2", { id: "m2", amount: D(20), type: "OUTFLOW" }),
        cashRow("KAS-1782998575425-C29A3", { id: "m3", amount: D(30) }),
      ],
    });

  it("writes every planned journal; re-applying the same plan skips them all", async () => {
    const plan = await planBackfill(db());
    const { tx, journals } = fakeTx();
    assert.deepEqual(await applyBackfill(tx, plan, { batchSize: 2 }), { written: 3, skipped: 0 });
    assert.equal(journals.length, 3);
    assert.deepEqual(await applyBackfill(tx, plan), { written: 0, skipped: 3 });
    assert.equal(journals.length, 3);
  });

  it("runs batches in separate $transaction calls when given a client", async () => {
    const plan = await planBackfill(db());
    const { tx, journals } = fakeTx();
    let txCalls = 0;
    const client = { ...tx, $transaction: async (fn: any) => { txCalls++; return fn(tx); } };
    assert.deepEqual(await applyBackfill(client, plan, { batchSize: 2 }), { written: 3, skipped: 0 });
    assert.equal(txCalls, 2);
    assert.equal(journals.length, 3);
  });

  it("refuses a plan with unmapped cash accounts", async () => {
    const plan = await planBackfill(fakeDb({ cash: [cashRow("KAS-1782998575423-C29A1", { amount: D(10), accountId: "cad" })] }));
    const { tx, journals } = fakeTx();
    await assert.rejects(applyBackfill(tx, plan), (e: unknown) => e instanceof LedgerError && e.code === "CASH_MAPPING_MISSING");
    assert.equal(journals.length, 0);
  });

  it("refuses a plan with unclassified items unless allowUnclassified", async () => {
    const plan = await planBackfill(
      fakeDb({ cash: [cashRow("KAS-1782998575423-C29A1", { amount: D(10) }), cashRow("KAS-REKONSILIASI-X", { amount: D(1) })] }),
    );
    const { tx, journals } = fakeTx();
    await assert.rejects(
      applyBackfill(tx, plan),
      (e: unknown) => e instanceof LedgerError && e.code === "BACKFILL_UNCLASSIFIED" && /tidak terklasifikasi/.test(e.message),
    );
    assert.ok(ledgerMessageByCode("BACKFILL_UNCLASSIFIED"));
    assert.equal(journals.length, 0);
    assert.deepEqual(await applyBackfill(tx, plan, { allowUnclassified: true }), { written: 1, skipped: 0 });
  });
});

describe("live key parity: live helpers post exactly the pure builder's input", () => {
  const created = async (run: (tx: any) => Promise<unknown>) => {
    const { tx, journals } = fakeTx();
    await run(tx);
    assert.equal(journals.length, 1);
    const j = journals[0];
    return { sourceType: j.sourceType, sourceId: j.sourceId, date: j.transactionDate.getTime(), description: j.description };
  };
  const expected = (i: any) => ({ sourceType: i.sourceType, sourceId: i.sourceId, date: i.date.getTime(), description: i.description });

  it("pencairan", async () => {
    const l = loan();
    assert.deepEqual(await created((tx) => postLoanDisbursement(tx, l, "bank")), expected(loanDisbursementPostInput(l, "bank")));
  });
  it("angsuran", async () => {
    const p = payment();
    assert.deepEqual(await created((tx) => postLoanPayment(tx, p, "bank")), expected(loanPaymentPostInput(p, "bank")));
  });
  it("simpanan", async () => {
    const s = { id: "S1", memberName: "A", savingsType: "WAJIB" as const, transactionType: "SETORAN" as const, amount: D(1), transactionDate: day("2026-01-01") };
    assert.deepEqual(await created((tx) => postSavingsTransaction(tx, s, "bank")), expected(savingsPostInput(s, "bank")));
  });
  it("belanja", async () => {
    const e = { id: "E1", category: "MAKAN_MINUM" as const, amount: D(1), transactionDate: day("2026-01-01"), description: "x" };
    assert.deepEqual(await created((tx) => postExpense(tx, e, "bank")), expected(expensePostInput(e, "bank")));
  });
  it("kas manual", async () => {
    const c = { id: "C1", type: "OUTFLOW" as const, amount: D(1), transactionDate: day("2026-01-01"), description: "x" };
    assert.deepEqual(await created((tx) => postManualCash(tx, c, "bank")), expected(manualCashPostInput(c, "bank")));
  });
});
