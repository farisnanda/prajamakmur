import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { DEFAULT_RULES } from "../src/server/ledger/defaults";
import { ledgerMessageByCode } from "../src/server/ledger/errors";
import { postLoanPayment } from "../src/server/ledger/events";
import { applyJournalForRebalance, rebalanceCorrection, type RebalanceChange } from "../src/server/loanRebalance";

/* eslint-disable @typescript-eslint/no-explicit-any */
const D = (n: number | string) => new Prisma.Decimal(n);
const angsuran = DEFAULT_RULES.find((r) => r.eventType === "ANGSURAN")!;

function fakeTx(seed: any[] = []) {
  const journals: any[] = [...seed];
  const tx: any = {
    postingRule: {
      findUnique: async () => ({ eventType: "ANGSURAN", cashFlowCategory: "OPERASI", lines: angsuran.lines, version: 1 }),
    },
    cashAccount: { findUnique: async () => ({ id: "c1", accountCode: "1101" }) },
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

const change = (over: Partial<RebalanceChange> = {}): RebalanceChange => ({
  paymentId: "p1",
  receiptNumber: "ANG-1",
  loanId: "l1",
  loanNumber: "PJM-1",
  memberName: "A",
  installmentNumber: 1,
  paymentDate: new Date("2026-12-01"),
  amount: 900000,
  oldInterest: 300000,
  newInterest: 900000,
  oldPrincipal: 600000,
  newPrincipal: 0,
  ...over,
});

describe("rebalanceCorrection", () => {
  it("pokok 600000->0 and bunga 300000->900000", () => {
    const c = rebalanceCorrection(change());
    assert.ok(c.pokok.equals(-600000));
    assert.ok(c.bunga.equals(600000));
    assert.ok(c.cash.equals(0));
  });
  it("zero change gives all zeros", () => {
    const c = rebalanceCorrection(change({ newInterest: 300000, newPrincipal: 600000 }));
    assert.ok(c.pokok.equals(0) && c.bunga.equals(0) && c.cash.equals(0));
  });
});

describe("applyJournalForRebalance", () => {
  it("posts one KOREKSI journal for a non-zero change", async () => {
    const { tx, journals } = fakeTx([{ id: "j0", sourceType: "ANGSURAN", sourceId: "p1" }]);
    await applyJournalForRebalance(tx, change(), "c1");
    assert.equal(journals.length, 2);
    const j = journals[1];
    assert.equal(j.sourceType, "KOREKSI");
    assert.ok(j.sourceId.startsWith("reb:p1:"));
    assert.equal(j.details.length, 2);
    const a = j.details.find((d: any) => d.accountCode === "1103");
    const b = j.details.find((d: any) => d.accountCode === "4101");
    assert.ok(a.debit.equals(600000) && a.credit.equals(0));
    assert.ok(b.credit.equals(600000) && b.debit.equals(0));
  });
  it("posts nothing when the payment has no ANGSURAN journal yet", async () => {
    const { tx, journals } = fakeTx();
    await applyJournalForRebalance(tx, change(), "c1");
    assert.equal(journals.length, 0);
  });
  it("posts nothing for a zero change", async () => {
    const { tx, journals } = fakeTx([{ id: "j0", sourceType: "ANGSURAN", sourceId: "p1" }]);
    await applyJournalForRebalance(tx, change({ newInterest: 300000, newPrincipal: 600000 }), "c1");
    assert.equal(journals.length, 1);
  });
});

describe("postLoanPayment", () => {
  it("posts ANGSURAN with exact amounts", async () => {
    const { tx, journals } = fakeTx();
    await postLoanPayment(
      tx,
      { id: "p9", receiptNumber: "ANG-9", amount: D(900000), principalComponent: D(600000), interestComponent: D(300000), paymentDate: new Date("2026-12-02") },
      "c1",
    );
    assert.equal(journals.length, 1);
    const j = journals[0];
    assert.equal(j.sourceType, "ANGSURAN");
    assert.equal(j.sourceId, "p9");
    assert.deepEqual(j.transactionDate, new Date("2026-12-02"));
    const by = (code: string) => j.details.find((d: any) => d.accountCode === code);
    assert.ok(by("1101").debit.equals(900000));
    assert.ok(by("1103").credit.equals(600000));
    assert.ok(by("4101").credit.equals(300000));
  });
  it("legit zero-pokok payment still posts", async () => {
    const { tx, journals } = fakeTx();
    await postLoanPayment(
      tx,
      { id: "p10", receiptNumber: "ANG-10", amount: D(900000), principalComponent: D(0), interestComponent: D(900000), paymentDate: new Date() },
      "c1",
    );
    const d = journals[0].details;
    assert.equal(d.length, 2);
    assert.ok(!d.some((x: any) => x.accountCode === "1103"));
    const kas = d.find((x: any) => x.accountCode === "1101");
    const bunga = d.find((x: any) => x.accountCode === "4101");
    assert.ok(kas.debit.equals(900000) && kas.credit.equals(0));
    assert.ok(bunga.credit.equals(900000) && bunga.debit.equals(0));
  });
});

describe("ledgerMessageByCode", () => {
  it("known codes only", () => {
    assert.ok(ledgerMessageByCode("RULE_MISSING"));
    assert.equal(ledgerMessageByCode("toString"), null);
    assert.equal(ledgerMessageByCode("<b>x</b>"), null);
    assert.equal(ledgerMessageByCode(undefined), null);
  });
});
