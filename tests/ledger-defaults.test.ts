import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OperationalExpenseCategory } from "@prisma/client";
import { DEFAULT_ACCOUNTS, DEFAULT_CASH_MAP, DEFAULT_RULES } from "../src/server/ledger/defaults";
import { ensureLedgerSeed, findUnmappedCash, unmappedCashWarning } from "../src/server/ledger/seed";

/* eslint-disable @typescript-eslint/no-explicit-any */

describe("ledger defaults", () => {
  it("has 33 unique 4-digit accounts including 3106 and the fund accounts", () => {
    assert.equal(DEFAULT_ACCOUNTS.length, 33);
    const codes = DEFAULT_ACCOUNTS.map((a) => a.code);
    assert.equal(new Set(codes).size, codes.length);
    for (const c of codes) assert.match(c, /^\d{4}$/);
    assert.ok(codes.includes("3106"));
  });

  it("rules only reference known accounts or KAS", () => {
    const codes = new Set(DEFAULT_ACCOUNTS.map((a) => a.code));
    for (const rule of DEFAULT_RULES)
      for (const line of rule.lines) assert.ok(line.account === "KAS" || codes.has(line.account), `${rule.eventType} ${line.account}`);
  });

  it("every rule balances for sample amounts", () => {
    const amounts = { pokok: 700, bunga: 300, total: 1000 };
    for (const rule of DEFAULT_RULES) {
      const sum = (side: string) =>
        rule.lines.filter((l) => l.side === side).reduce((s, l) => s + amounts[l.amountKey], 0);
      assert.equal(sum("DEBIT"), sum("CREDIT"), rule.eventType);
    }
  });

  it("has a BELANJA_* rule for each expense category", () => {
    const events = new Set(DEFAULT_RULES.map((r) => r.eventType as string));
    for (const cat of Object.values(OperationalExpenseCategory)) assert.ok(events.has(`BELANJA_${cat}`), cat);
  });

  it("maps default cash accounts", () => {
    assert.deepEqual(DEFAULT_CASH_MAP, { KAS_UMUM_TUNAI: "1101", KAS_UMUM_BANK: "1102" });
  });
});

describe("ensureLedgerSeed", () => {
  const fakeDb = () => {
    const accounts = new Map<string, any>();
    const rules = new Map<string, any>();
    const cash = new Map<string, any>([
      ["KAS_UMUM_TUNAI", { code: "KAS_UMUM_TUNAI", accountCode: null }],
      ["KAS_UMUM_BANK", { code: "KAS_UMUM_BANK", accountCode: "1102" }],
    ]);
    const db = {
      account: {
        upsert: async ({ where, create }: any) => {
          if (!accounts.has(where.code)) accounts.set(where.code, create);
        },
      },
      postingRule: {
        upsert: async ({ where, create }: any) => {
          if (!rules.has(where.eventType)) rules.set(where.eventType, create);
        },
      },
      cashAccount: {
        updateMany: async ({ where, data }: any) => {
          const row = cash.get(where.code);
          if (row && row.accountCode == null) row.accountCode = data.accountCode;
        },
      },
    };
    return { db: db as any, accounts, rules, cash };
  };

  it("is idempotent and fills only empty cash mappings", async () => {
    const { db, accounts, rules, cash } = fakeDb();
    await ensureLedgerSeed(db);
    await ensureLedgerSeed(db);
    assert.equal(accounts.size, 33);
    assert.equal(rules.size, DEFAULT_RULES.length);
    assert.equal(cash.get("KAS_UMUM_TUNAI").accountCode, "1101");
    assert.equal(cash.get("KAS_UMUM_BANK").accountCode, "1102");
  });
});

describe("unmapped cash warning", () => {
  const rows = [
    { code: "KAS_UTAMA", name: "Kas Utama", accountCode: "1101" },
    { code: "KAS_CADANGAN", name: "Kas Cadangan", accountCode: null },
  ];
  it("finds only rows without accountCode", () => {
    assert.deepEqual(findUnmappedCash(rows).map((r) => r.code), ["KAS_CADANGAN"]);
    assert.deepEqual(findUnmappedCash([rows[0]]), []);
  });
  it("warning lists them, null when none", () => {
    const w = unmappedCashWarning(findUnmappedCash(rows))!;
    assert.match(w, /^WARNING/);
    assert.match(w, /KAS_CADANGAN \(Kas Cadangan\)/);
    assert.equal(unmappedCashWarning([]), null);
  });
});
