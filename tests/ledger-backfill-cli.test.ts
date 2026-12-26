import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import type { BackfillPlan } from "../src/server/ledger/backfill";
import { BATCH_SIZE, ackDiff, balancesByAccount, chunk, parseAckFile, formatReport, parseArgs, writeRefusals } from "../src/server/ledger/backfillCli";
import { DEFAULT_RULES } from "../src/server/ledger/defaults";

const D = (n: number) => new Prisma.Decimal(n);
const plan = (over: Partial<BackfillPlan> = {}): BackfillPlan => ({
  journals: [],
  skippedExisting: 0,
  unmappedCash: [],
  unclassified: [],
  totals: { debit: D(100), credit: D(100) },
  countsByEvent: {},
  migrated: { loans: 0, loanPayments: 0, savings: 0 },
  ...over,
});

describe("parseArgs", () => {
  it("defaults to simulation", () => {
    assert.deepEqual(parseArgs([]), { write: false, detail: false, help: false, accept: null });
  });
  it("parses flags", () => {
    assert.deepEqual(parseArgs(["--tulis", "--detail"]), { write: true, detail: true, help: false, accept: null });
    assert.equal(parseArgs(["--help"]).help, true);
  });
  it("rejects unknown options", () => {
    assert.throws(() => parseArgs(["--allow-unclassified"]), /tidak dikenal/);
    assert.throws(() => parseArgs(["tulis"]), /tidak dikenal/);
  });
});

describe("writeRefusals", () => {
  it("allows a clean plan with opening", () => assert.deepEqual(writeRefusals(plan(), true), []));
  it("refuses unmapped cash", () => assert.equal(writeRefusals(plan({ unmappedCash: ["KAS_X"] }), true).length, 1));
  it("refuses unbalanced totals", () =>
    assert.match(writeRefusals(plan({ totals: { debit: D(1), credit: D(2) } }), true)[0], /tidak sama/));
  it("refuses without active opening", () => assert.match(writeRefusals(plan(), false)[0], /SALDO_AWAL/));
  it("refuses unclassified items", () =>
    assert.match(writeRefusals(plan({ unclassified: [{ kind: "cash", id: "c1", reason: "x" }] }), true)[0], /1 transaksi tidak terklasifikasi/));
  it("collects all reasons", () =>
    assert.equal(
      writeRefusals(plan({ unmappedCash: ["A"], totals: { debit: D(1), credit: D(2) }, unclassified: [{ kind: "loan", id: "l", reason: "r" }] }), false)
        .length,
      4,
    ));
});

describe("chunk", () => {
  it("splits into batches of the given size", () => {
    const items = Array.from({ length: 450 }, (_, i) => i);
    assert.deepEqual(chunk(items, BATCH_SIZE).map((c) => c.length), [200, 200, 50]);
    assert.deepEqual(chunk([], 200), []);
  });
});

describe("balancesByAccount + formatReport", () => {
  const rules = DEFAULT_RULES;
  const p = plan({
    journals: [
      {
        eventType: "SETORAN_POKOK",
        sourceType: "SIMPANAN",
        sourceId: "s1",
        date: new Date("2026-01-01T00:00:00Z"),
        description: "x",
        cashAccountId: "c1",
        amounts: { total: D(500) },
      },
    ],
    countsByEvent: { SETORAN_POKOK: 1 },
    totals: { debit: D(500), credit: D(500) },
  });
  const balances = balancesByAccount(p, rules, [{ id: "c1", code: "KAS", accountCode: "1101" }]);
  it("sums lines per account", () => {
    assert.equal(balances.get("1101")!.debit.toString(), "500");
    assert.equal(balances.get("3101")!.credit.toString(), "500");
  });
  it("report states simulation, counts, status and refusal state", () => {
    const text = formatReport(p, { openingActive: false, detail: false, balances });
    assert.match(text, /tidak ada yang ditulis/);
    assert.match(text, /SETORAN_POKOK\s+1/);
    assert.match(text, /BELUM ADA jurnal SALDO_AWAL/);
    assert.match(text, /AKAN DITOLAK/);
  });
  it("truncates unclassified unless --detail", () => {
    const many = plan({ unclassified: Array.from({ length: 25 }, (_, i) => ({ kind: "loan" as const, id: `L${i}`, reason: "r" })) });
    const short = formatReport(many, { openingActive: true, detail: false, balances: new Map() });
    assert.match(short, /15 lainnya/);
    assert.doesNotMatch(short, /L24/);
    assert.match(formatReport(many, { openingActive: true, detail: true, balances: new Map() }), /L24/);
  });
});

describe("--terima", () => {
  const unc = [
    { kind: "cash" as const, id: "C1", reason: "r" },
    { kind: "loanPayment" as const, id: "P1", reason: "r" },
  ];
  const p = plan({ unclassified: unc });

  it("parses file: comments, blank lines, dupes, CRLF", () => {
    assert.deepEqual(parseAckFile("# header\r\ncash:C1  # catatan\n\n  loanPayment:P1\ncash:C1\n"), ["cash:C1", "loanPayment:P1"]);
  });
  it("exact match passes", () => assert.deepEqual(writeRefusals(p, true, ["cash:C1", "loanPayment:P1"]), []));
  it("extra id is refused", () => {
    const r = writeRefusals(p, true, ["cash:C1", "loanPayment:P1", "loan:L9"]);
    assert.equal(r.length, 1);
    assert.match(r[0], /loan:L9/);
  });
  it("missing id is refused", () => {
    const r = writeRefusals(p, true, ["cash:C1"]);
    assert.equal(r.length, 1);
    assert.match(r[0], /loanPayment:P1/);
  });
  it("empty acknowledgement refuses everything", () => assert.equal(writeRefusals(p, true, []).length, 2));
  it("without --terima unclassified still refuses", () => assert.equal(writeRefusals(p, true, null).length, 1));
  it("acknowledging does not override other refusals", () => {
    const bad = plan({ unclassified: unc, unmappedCash: ["K"], totals: { debit: D(1), credit: D(2) } });
    assert.equal(writeRefusals(bad, false, ["cash:C1", "loanPayment:P1"]).length, 3);
  });
  it("ackDiff reports both sides", () => assert.deepEqual(ackDiff(p, ["cash:C1", "x:y"]), { missing: ["loanPayment:P1"], extra: ["x:y"] }));
  it("--terima needs --tulis and a file", () => {
    assert.throws(() => parseArgs(["--terima", "f.txt"]), /hanya boleh dipakai bersama --tulis/);
    assert.throws(() => parseArgs(["--tulis", "--terima"]), /membutuhkan/);
    assert.deepEqual(parseArgs(["--tulis", "--terima", "f.txt"]).accept, "f.txt");
  });
});
