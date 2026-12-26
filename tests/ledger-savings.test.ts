import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { DEFAULT_RULES } from "../src/server/ledger/defaults";
import { postSavingsTransaction, savingsEventType } from "../src/server/ledger/events";
import { recordPrincipalSavings } from "../src/server/principalSavings";

/* eslint-disable @typescript-eslint/no-explicit-any */
const D = (n: number | string) => new Prisma.Decimal(n);

function ledgerTx(extra: Record<string, any> = {}) {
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
    ...extra,
  };
  return { tx, journals };
}

describe("savingsEventType", () => {
  it("maps setoran by savings type", () => {
    assert.equal(savingsEventType("POKOK", "SETORAN"), "SETORAN_POKOK");
    assert.equal(savingsEventType("WAJIB", "SETORAN"), "SETORAN_WAJIB");
    assert.equal(savingsEventType("SUKARELA", "SETORAN"), "SETORAN_SUKARELA");
  });
  it("maps sukarela penarikan", () => {
    assert.equal(savingsEventType("SUKARELA", "PENARIKAN"), "PENARIKAN_SUKARELA");
  });
  it("rejects unsupported penarikan", () => {
    assert.throws(() => savingsEventType("WAJIB", "PENARIKAN"));
    assert.throws(() => savingsEventType("POKOK", "PENARIKAN"));
  });
});

describe("postSavingsTransaction", () => {
  const base = {
    id: "s1",
    memberName: "Budi",
    amount: D(500000),
    transactionDate: new Date("2026-12-03"),
  };
  it("pokok setoran: Dr kas 1101 / Cr 3101", async () => {
    const { tx, journals } = ledgerTx();
    await postSavingsTransaction(tx, { ...base, savingsType: "POKOK", transactionType: "SETORAN" }, "cash1");
    assert.equal(journals.length, 1);
    const j = journals[0];
    assert.equal(j.sourceType, "SIMPANAN");
    assert.equal(j.sourceId, "s1");
    assert.deepEqual(j.transactionDate, new Date("2026-12-03"));
    assert.equal(j.details.length, 2);
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    const pokok = j.details.find((d: any) => d.accountCode === "3101");
    assert.ok(kas.debit.equals(500000) && kas.credit.equals(0));
    assert.ok(pokok.credit.equals(500000) && pokok.debit.equals(0));
  });
  it("sukarela penarikan: Dr 2101 / Cr kas 1101", async () => {
    const { tx, journals } = ledgerTx();
    await postSavingsTransaction(
      tx,
      { ...base, id: "s2", amount: D(125000), savingsType: "SUKARELA", transactionType: "PENARIKAN" },
      "cash1",
    );
    const j = journals[0];
    assert.equal(j.sourceId, "s2");
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    const sukarela = j.details.find((d: any) => d.accountCode === "2101");
    assert.ok(kas.credit.equals(125000) && kas.debit.equals(0));
    assert.ok(sukarela.debit.equals(125000) && sukarela.credit.equals(0));
  });
  it("wajib setoran: Cr 3102", async () => {
    const { tx, journals } = ledgerTx();
    await postSavingsTransaction(tx, { ...base, id: "s3", savingsType: "WAJIB", transactionType: "SETORAN" }, "cash1");
    const w = journals[0].details.find((d: any) => d.accountCode === "3102");
    assert.ok(w.credit.equals(500000));
  });
});

describe("recordPrincipalSavings ledger", () => {
  function principalTx(paid: string[] = []) {
    const { tx, journals } = ledgerTx({
      savingsTransaction: {
        findMany: async () => paid.map((memberId) => ({ memberId })),
        createManyAndReturn: async ({ data }: any) =>
          data.map((row: any, i: number) => ({ ...row, id: `sv-${row.memberId}-${i}` })),
      },
      savingsSetting: { findUnique: async () => ({ principalAmount: D(500000) }) },
      cashTransaction: { createMany: async () => ({}) },
    });
    return { tx, journals };
  }
  const members = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
    { id: "c", name: "C" },
  ];

  it("posts exactly one SETORAN_POKOK journal per new member", async () => {
    const { tx, journals } = principalTx(["b"]);
    const r = await recordPrincipalSavings(tx, { members, createdById: "u1" });
    assert.equal(r.count, 2);
    assert.equal(journals.length, 2);
    assert.deepEqual(
      journals.map((j) => j.sourceId).sort(),
      ["sv-a-0", "sv-c-1"],
    );
    for (const j of journals) {
      assert.equal(j.sourceType, "SIMPANAN");
      const kas = j.details.find((d: any) => d.accountCode === "1101");
      const pokok = j.details.find((d: any) => d.accountCode === "3101");
      assert.ok(kas.debit.equals(500000));
      assert.ok(pokok.credit.equals(500000));
    }
  });
  it("posts no journal when everyone already paid", async () => {
    const { tx, journals } = principalTx(["a", "b", "c"]);
    await recordPrincipalSavings(tx, { members, createdById: "u1" });
    assert.equal(journals.length, 0);
  });
});
