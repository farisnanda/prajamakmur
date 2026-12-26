import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { DEFAULT_RULES } from "../src/server/ledger/defaults";
import { LedgerError } from "../src/server/ledger/errors";
import { buildLines, ledgerMessage, postCorrection, postJournal, reverseJournal } from "../src/server/ledger/post";

/* eslint-disable @typescript-eslint/no-explicit-any */

const D = (n: number | string) => new Prisma.Decimal(n);
const angsuran = DEFAULT_RULES.find((r) => r.eventType === "ANGSURAN")!;

const codeOf = (e: unknown) => (e instanceof LedgerError ? e.code : null);

describe("buildLines", () => {
  it("drops zero-valued lines (bunga only)", () => {
    const lines = buildLines(angsuran, { total: D(900000), pokok: D(0), bunga: D(900000) }, "1101");
    assert.equal(lines.length, 2);
    assert.ok(!lines.some((l) => l.accountCode === "1103"));
    assert.equal(lines[0].accountCode, "1101");
    assert.ok(lines[0].debit.equals(900000));
    assert.equal(lines[1].accountCode, "4101");
    assert.ok(lines[1].credit.equals(900000));
  });

  it("builds a balanced 3-line journal", () => {
    const lines = buildLines(angsuran, { total: D(900000), pokok: D(600000), bunga: D(300000) }, "1101");
    assert.equal(lines.length, 3);
    const d = lines.reduce((s, l) => s.plus(l.debit), D(0));
    const c = lines.reduce((s, l) => s.plus(l.credit), D(0));
    assert.ok(d.equals(c));
  });

  it("rejects pokok + bunga != total", () => {
    assert.throws(
      () => buildLines(angsuran, { total: D(900000), pokok: D(600000), bunga: D(200000) }, "1101"),
      (e) => codeOf(e) === "AMOUNT_MISMATCH",
    );
  });

  it("puts cashFlowCategory only on the cash line", () => {
    const lines = buildLines(angsuran, { total: D(900000), pokok: D(600000), bunga: D(300000) }, "1101");
    for (const l of lines) {
      if (l.accountCode === "1101") assert.equal(l.cashFlowCategory, "OPERASI");
      else assert.equal(l.cashFlowCategory, null);
    }
  });

  it("throws UNBALANCED for an unbalanced rule", () => {
    const bad = {
      eventType: "KAS_MANUAL_MASUK",
      cashFlowCategory: null,
      lines: [{ side: "DEBIT", account: "KAS", amountKey: "total" }],
    } as any;
    assert.throws(() => buildLines(bad, { total: D(100) }, "1101"), (e) => codeOf(e) === "UNBALANCED");
  });
});

type Opts = { rule?: boolean; inactive?: string[]; cashCode?: string | null; cash?: boolean };
function fakeTx(o: Opts = {}) {
  const journals: any[] = [];
  let n = 0;
  const tx: any = {
    postingRule: {
      findUnique: async () =>
        o.rule === false
          ? null
          : { eventType: "ANGSURAN", cashFlowCategory: "OPERASI", lines: angsuran.lines, version: 3 },
    },
    cashAccount: {
      findUnique: async () =>
        o.cash === false ? null : { id: "c1", accountCode: o.cashCode === undefined ? "1101" : o.cashCode },
    },
    account: {
      findMany: async ({ where }: any) =>
        (where.code.in as string[]).map((code) => ({ code, isActive: !(o.inactive ?? []).includes(code) })),
    },
    journal: {
      findUnique: async ({ where }: any) => {
        if (where.sourceType_sourceId) {
          const { sourceType, sourceId } = where.sourceType_sourceId;
          return journals.find((j) => j.sourceType === sourceType && j.sourceId === sourceId) ?? null;
        }
        return journals.find((j) => j.id === where.id) ?? null;
      },
      create: async ({ data }: any) => {
        const j = { id: `j${++n}`, ...data, details: data.details.create };
        journals.push(j);
        return j;
      },
    },
  };
  return { tx, journals };
}

const input = (over: any = {}) => ({
  eventType: "ANGSURAN" as const,
  sourceType: "ANGSURAN",
  sourceId: "p1",
  date: new Date("2026-12-01"),
  description: "Angsuran",
  cashAccountId: "c1",
  amounts: { total: D(900000), pokok: D(600000), bunga: D(300000) },
  ...over,
});

describe("postJournal", () => {
  it("creates journal with deterministic reference and rule version", async () => {
    const { tx, journals } = fakeTx();
    const r: any = await postJournal(tx, input());
    assert.equal(r.journalId, "j1");
    assert.equal(journals[0].referenceNo, "JR-ANGSURAN-p1");
    assert.equal(journals[0].ruleVersion, 3);
    assert.equal(journals[0].details.length, 3);
  });

  it("RULE_MISSING", async () => {
    const { tx } = fakeTx({ rule: false });
    await assert.rejects(postJournal(tx, input()), (e) => codeOf(e) === "RULE_MISSING");
  });

  it("ACCOUNT_INACTIVE", async () => {
    const { tx } = fakeTx({ inactive: ["4101"] });
    await assert.rejects(postJournal(tx, input()), (e) => codeOf(e) === "ACCOUNT_INACTIVE");
  });

  it("CASH_MAPPING_MISSING when accountCode null or cash missing", async () => {
    await assert.rejects(postJournal(fakeTx({ cashCode: null }).tx, input()), (e) => codeOf(e) === "CASH_MAPPING_MISSING");
    await assert.rejects(postJournal(fakeTx({ cash: false }).tx, input()), (e) => codeOf(e) === "CASH_MAPPING_MISSING");
  });

  it("is idempotent per (sourceType, sourceId)", async () => {
    const { tx, journals } = fakeTx();
    await postJournal(tx, input());
    const r2 = await postJournal(tx, input());
    assert.deepEqual(r2, { skipped: true });
    assert.equal(journals.length, 1);
  });
});

describe("reverseJournal", () => {
  it("swaps debit and credit", async () => {
    const { tx, journals } = fakeTx();
    const r: any = await postJournal(tx, input());
    const rev: any = await reverseJournal(tx, r.journalId, "salah input");
    const j = journals.find((x) => x.id === rev.journalId);
    assert.equal(j.sourceType, "KOREKSI");
    assert.equal(j.sourceId, `rev:${r.journalId}`);
    const kas = j.details.find((d: any) => d.accountCode === "1101");
    assert.ok(kas.credit.equals(900000) && kas.debit.equals(0));
  });
});

describe("postCorrection", () => {
  it("moves pokok to bunga", async () => {
    const { tx, journals } = fakeTx();
    const r: any = await postCorrection(tx, {
      sourceId: "p1:1",
      date: new Date(),
      description: "koreksi",
      cashAccountId: "c1",
      deltas: { kas: D(0), pokok: D(-600000), bunga: D(600000) },
    });
    const j = journals.find((x) => x.id === r.journalId);
    assert.equal(j.sourceType, "KOREKSI");
    assert.equal(j.details.length, 2);
    const a = j.details.find((d: any) => d.accountCode === "1103");
    const b = j.details.find((d: any) => d.accountCode === "4101");
    assert.ok(a.debit.equals(600000) && a.credit.equals(0));
    assert.ok(b.credit.equals(600000) && b.debit.equals(0));
  });

  it("kas up with matching pokok credit", async () => {
    const { tx, journals } = fakeTx();
    const r: any = await postCorrection(tx, {
      sourceId: "p1:2", date: new Date(), description: "k", cashAccountId: "c1",
      deltas: { kas: D(100), pokok: D(100), bunga: D(0) },
    });
    const j = journals.find((x) => x.id === r.journalId);
    assert.ok(j.details.find((d: any) => d.accountCode === "1101").debit.equals(100));
    assert.ok(j.details.find((d: any) => d.accountCode === "1103").credit.equals(100));
  });

  it("skips all-zero deltas", async () => {
    const { tx, journals } = fakeTx();
    const r = await postCorrection(tx, {
      sourceId: "p1:3", date: new Date(), description: "k", cashAccountId: "c1",
      deltas: { kas: D(0), pokok: D(0), bunga: D(0) },
    });
    assert.deepEqual(r, { skipped: true });
    assert.equal(journals.length, 0);
  });

  it("UNBALANCED when deltas do not balance", async () => {
    const { tx } = fakeTx();
    await assert.rejects(
      postCorrection(tx, {
        sourceId: "p1:4", date: new Date(), description: "k", cashAccountId: "c1",
        deltas: { kas: D(100), pokok: D(0), bunga: D(50) },
      }),
      (e) => codeOf(e) === "UNBALANCED",
    );
  });
});

describe("task 3 hardening", () => {
  it("DUPLICATE when create hits P2002", async () => {
    const { tx } = fakeTx();
    tx.journal.create = async () => {
      throw Object.assign(new Error("unique"), { code: "P2002" });
    };
    await assert.rejects(postJournal(tx, input()), (e) => codeOf(e) === "DUPLICATE");
    await assert.rejects(
      postCorrection(tx, { sourceId: "x", date: new Date(), description: "k", cashAccountId: "c1", deltas: { kas: D(0), pokok: D(-5), bunga: D(5) } }),
      (e) => codeOf(e) === "DUPLICATE",
    );
  });
  it("non-P2002 create errors propagate unchanged", async () => {
    const { tx } = fakeTx();
    tx.journal.create = async () => {
      throw new Error("boom");
    };
    await assert.rejects(postJournal(tx, input()), (e) => e instanceof Error && e.message === "boom");
  });
  it("reverseJournal throws JOURNAL_NOT_FOUND", async () => {
    const { tx } = fakeTx();
    await assert.rejects(reverseJournal(tx, "nope", "x"), (e) => codeOf(e) === "JOURNAL_NOT_FOUND");
  });
  it("reverseJournal DUPLICATE on P2002", async () => {
    const { tx } = fakeTx();
    const r: any = await postJournal(tx, input());
    tx.journal.create = async () => {
      throw Object.assign(new Error("unique"), { code: "P2002" });
    };
    await assert.rejects(reverseJournal(tx, r.journalId, "x"), (e) => codeOf(e) === "DUPLICATE");
  });
  it("INVALID_AMOUNT for negative amounts", () => {
    assert.throws(() => buildLines(angsuran, { total: D(-1) }, "1101"), (e) => codeOf(e) === "INVALID_AMOUNT");
    assert.throws(
      () => buildLines(angsuran, { total: D(100), pokok: D(-50), bunga: D(150) }, "1101"),
      (e) => codeOf(e) === "INVALID_AMOUNT",
    );
  });
  it("INVALID_AMOUNT for empty lines (all zero)", () => {
    assert.throws(() => buildLines(angsuran, { total: D(0), pokok: D(0), bunga: D(0) }, "1101"), (e) => codeOf(e) === "INVALID_AMOUNT");
  });
  it("zero-pokok angsuran still builds", () => {
    assert.equal(buildLines(angsuran, { total: D(10), pokok: D(0), bunga: D(10) }, "1101").length, 2);
  });
});

describe("ledgerMessage", () => {
  it("gives text for each code and null otherwise", () => {
    for (const c of ["RULE_MISSING", "ACCOUNT_INACTIVE", "CASH_MAPPING_MISSING", "UNBALANCED", "AMOUNT_MISMATCH", "DUPLICATE", "JOURNAL_NOT_FOUND", "INVALID_AMOUNT"] as const) {
      assert.ok((ledgerMessage(new LedgerError(c)) ?? "").length > 0);
    }
    assert.equal(ledgerMessage(new Error("x")), null);
  });
});
