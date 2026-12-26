import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OperationalExpenseCategory, Prisma } from "@prisma/client";
import { DEFAULT_RULES } from "../src/server/ledger/defaults";
import { expenseEventType, postExpense, postManualCash } from "../src/server/ledger/events";

/* eslint-disable @typescript-eslint/no-explicit-any */
const D = (n: number | string) => new Prisma.Decimal(n);

function ledgerTx() {
  const journals: any[] = [];
  const tx: any = {
    postingRule: {
      findUnique: async ({ where }: any) => {
        const r = DEFAULT_RULES.find((x) => x.eventType === where.eventType);
        return r ? { eventType: r.eventType, cashFlowCategory: r.cashFlowCategory, lines: r.lines, version: 1 } : null;
      },
    },
    cashAccount: {
      findUnique: async () => ({ id: "cash1", name: "Kas Bank", accountCode: "1101" }),
      update: async () => ({}),
    },
    account: { findMany: async ({ where }: any) => where.code.in.map((code: string) => ({ code, isActive: true })) },
    journal: {
      findUnique: async () => null,
      create: async ({ data }: any) => {
        const j = { id: `j${journals.length + 1}`, ...data, details: data.details.create };
        journals.push(j);
        return j;
      },
    },
  };
  return { tx, journals };
}

describe("expenseEventType", () => {
  it("prefixes the category with BELANJA_", () => {
    assert.equal(expenseEventType("MAKAN_MINUM"), "BELANJA_MAKAN_MINUM");
  });
  it("every category maps to a rule in DEFAULT_RULES", () => {
    const cats = Object.values(OperationalExpenseCategory);
    assert.ok(cats.length > 0);
    for (const c of cats) {
      assert.ok(
        DEFAULT_RULES.some((r) => r.eventType === expenseEventType(c)),
        `no rule for ${c}`,
      );
    }
  });
});

describe("postExpense", () => {
  const base = {
    id: "e1",
    amount: D(250000),
    transactionDate: new Date("2026-12-05"),
    description: "Konsumsi rapat",
  };
  it("MAKAN_MINUM: Dr 5102 / Cr kas 1101", async () => {
    const { tx, journals } = ledgerTx();
    await postExpense(tx, { ...base, category: "MAKAN_MINUM" }, "cash1");
    assert.equal(journals.length, 1);
    const j = journals[0];
    assert.equal(j.sourceType, "BELANJA");
    assert.equal(j.sourceId, "e1");
    assert.deepEqual(j.transactionDate, new Date("2026-12-05"));
    assert.equal(j.details.length, 2);
    const beban = j.details.find((d: any) => d.accountCode === "5102");
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    assert.ok(beban.debit.equals(250000) && beban.credit.equals(0));
    assert.ok(kas.credit.equals(250000) && kas.debit.equals(0));
  });
  it("HONORARIUM_SIDANG: Dr 5201", async () => {
    const { tx, journals } = ledgerTx();
    await postExpense(tx, { ...base, id: "e2", category: "HONORARIUM_SIDANG" }, "cash1");
    const j = journals[0];
    assert.equal(j.sourceId, "e2");
    const beban = j.details.find((d: any) => d.accountCode === "5201");
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    assert.ok(beban.debit.equals(250000));
    assert.ok(kas.credit.equals(250000));
  });
});

describe("postManualCash", () => {
  const base = {
    id: "k1",
    amount: D(100000),
    transactionDate: new Date("2026-12-06"),
    description: "Kas manual",
  };
  it("INFLOW: Dr kas 1101 / Cr 4201", async () => {
    const { tx, journals } = ledgerTx();
    await postManualCash(tx, { ...base, type: "INFLOW" }, "cash1");
    const j = journals[0];
    assert.equal(j.sourceType, "KAS_MANUAL");
    assert.equal(j.sourceId, "k1");
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    const pend = j.details.find((d: any) => d.accountCode === "4201");
    assert.ok(kas.debit.equals(100000) && kas.credit.equals(0));
    assert.ok(pend.credit.equals(100000) && pend.debit.equals(0));
  });
  it("OUTFLOW: Dr 5205 / Cr kas 1101", async () => {
    const { tx, journals } = ledgerTx();
    await postManualCash(tx, { ...base, id: "k2", type: "OUTFLOW" }, "cash1");
    const j = journals[0];
    assert.equal(j.sourceId, "k2");
    const beban = j.details.find((d: any) => d.accountCode === "5205");
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    assert.ok(beban.debit.equals(100000) && beban.credit.equals(0));
    assert.ok(kas.credit.equals(100000) && kas.debit.equals(0));
  });
});
