import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OperationalExpenseCategory, Prisma } from "@prisma/client";
import { DEFAULT_ACCOUNTS, DEFAULT_RULES } from "../src/server/ledger/defaults";
import { FUNDS, FUND_CATEGORIES, fundBalance, isFundCategory } from "../src/server/ledger/funds";

/* eslint-disable @typescript-eslint/no-explicit-any */
const D = (n: number | string) => new Prisma.Decimal(n);

describe("dana koperasi", () => {
  it("setiap kategori dana ada di enum Prisma dan bukan kategori beban", () => {
    for (const c of FUND_CATEGORIES) assert.ok(Object.values(OperationalExpenseCategory).includes(c as any), c);
    assert.equal(isFundCategory("DANA_SOSIAL"), true);
    assert.equal(isFundCategory("MAKAN_MINUM"), false);
  });

  it("akun dana: kredit-normal, modal, laporan neraca, kode unik", () => {
    for (const c of FUND_CATEGORIES) {
      const acc = DEFAULT_ACCOUNTS.find((a) => a.code === FUNDS[c].accountCode);
      assert.ok(acc, c);
      assert.equal(acc!.category, "EKUITAS");
      assert.equal(acc!.normalBalance, "KREDIT");
      assert.equal(acc!.reportType, "NERACA");
    }
    assert.equal(new Set(FUND_CATEGORIES.map((c) => FUNDS[c].accountCode)).size, FUND_CATEGORIES.length);
  });

  it("aturan belanja dana: debit akun dana, kredit kas (bukan beban 5xxx)", () => {
    for (const c of FUND_CATEGORIES) {
      const rule = DEFAULT_RULES.find((r) => r.eventType === `BELANJA_${c}`);
      assert.ok(rule, c);
      const debit = rule!.lines.find((l) => l.side === "DEBIT")!;
      assert.equal(debit.account, FUNDS[c].accountCode);
      assert.ok(!debit.account.startsWith("5"));
      assert.equal(rule!.lines.find((l) => l.side === "CREDIT")!.account, "KAS");
    }
  });

  it("fundBalance = kredit - debit, nol bila belum ada jurnal", async () => {
    const mk = (credit: unknown, debit: unknown) => ({
      journalDetail: { aggregate: async () => ({ _sum: { credit, debit } }) },
    });
    assert.equal((await fundBalance(mk(D(26189933), D(10000000)), "3107")).toString(), "16189933");
    assert.equal((await fundBalance(mk(null, null), "3107")).toString(), "0");
  });
});
