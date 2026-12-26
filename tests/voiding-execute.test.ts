/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { VoidError, voidTarget } from "../src/server/voiding/execute";

import { makeDb, type Row } from "./helpers/fakeDb";

const jr = (id: string, sourceType: string, sourceId: string, lines: [string, number, number][]) => ({
  id, sourceType, sourceId, referenceNo: `JR-${sourceType}-${sourceId}`, ruleVersion: 1,
  details: lines.map(([accountCode, debit, credit]) => ({ accountCode, debit, credit, cashFlowCategory: null })),
});
const req = (targetType: any, targetId: string) => ({ id: "req1234567890", targetType, targetId, reason: "salah input" });

function savingsWorld(over: { balance?: number; type?: string; receipt?: string; periodKey?: string | null; withCash?: boolean } = {}) {
  const receipt = over.receipt ?? "TRX-1-AAA";
  return makeDb({
    cashAccount: [{ id: "c1", code: "KAS-BANK", balance: over.balance ?? 1_000_000, accountCode: "1102" }],
    savingsTransaction: [{
      id: "s1", receiptNumber: receipt, memberId: "m1", savingsType: "WAJIB", transactionType: over.type ?? "SETORAN",
      amount: 300_000, periodKey: over.periodKey === undefined ? "2026-03" : over.periodKey, note: null, voidedAt: null,
    }],
    cashTransaction: over.withCash === false ? [] : [{ id: "ct1", reference: `KAS-${receipt}`, accountId: "c1", type: "INFLOW", amount: 300_000 }],
    journal: [jr("j0", "SIMPANAN", "s1", [["1102", 300_000, 0], ["3102", 0, 300_000]])],
  });
}

describe("voidTarget SIMPANAN", () => {
  it("setoran wajib ber-kas: tandai batal, lepas periodKey, kas lawan, saldo turun, jurnal dibalik", async () => {
    const db = savingsWorld();
    const out: any = await voidTarget(db, req("SIMPANAN", "s1"), "u1");
    const s = db.t.savingsTransaction[0];
    assert.ok(s.voidedAt instanceof Date);
    assert.equal(s.voidedById, "u1");
    assert.match(s.periodKey, /^2026-03~V/);
    assert.equal(out.snapshot.periodKey, "2026-03");
    assert.equal(db.t.cashAccount[0].balance, 700_000);
    const comp = db.t.cashTransaction.find((c: Row) => c.reference === "KAS-VOID-TRX-1-AAA");
    assert.equal(comp.type, "OUTFLOW");
    assert.equal(Number(comp.amount), 300_000);
    const rev = db.t.journal.find((j: Row) => j.sourceType === "KOREKSI");
    assert.equal(rev.sourceId, "rev:j0");
    assert.deepEqual(rev.details.map((d: Row) => [d.accountCode, Number(d.debit), Number(d.credit)]), [["1102", 0, 300_000], ["3102", 300_000, 0]]);
  });

  it("penarikan sukarela dibatalkan: kas bertambah, kas lawan INFLOW", async () => {
    const db = savingsWorld({ type: "PENARIKAN", periodKey: null });
    await voidTarget(db, req("SIMPANAN", "s1"), "u1");
    assert.equal(db.t.cashAccount[0].balance, 1_300_000);
    assert.equal(db.t.cashTransaction.find((c: Row) => c.reference.startsWith("KAS-VOID-")).type, "INFLOW");
  });

  it("simpanan bulk (tanpa baris kas sendiri): rekening dari jurnal, kas turun sebesar simpanan itu", async () => {
    const db = savingsWorld({ withCash: false });
    await voidTarget(db, req("SIMPANAN", "s1"), "u1");
    assert.equal(db.t.cashAccount[0].balance, 700_000);
  });

  it("saldo kas kurang: VoidError", async () => {
    const db = savingsWorld({ balance: 100_000 });
    await assert.rejects(() => voidTarget(db, req("SIMPANAN", "s1"), "u1"), VoidError);
    assert.equal(db.t.cashAccount[0].balance, 100_000);
  });

  it("migrasi tanpa kas dan tanpa jurnal: hanya penanda batal; ditolak bila Saldo Awal aktif", async () => {
    const mk = (withOpening: boolean) => {
      const db = makeDb({
        savingsTransaction: [{ id: "s1", receiptNumber: "WJB-1-AAA", memberId: "m1", savingsType: "WAJIB", transactionType: "SETORAN", amount: 1000, periodKey: "2025-01", note: null, voidedAt: null }],
        journal: withOpening ? [jr("o1", "SALDO_AWAL", "x", [["1102", 1, 0], ["3106", 0, 1]])] : [],
      });
      return db;
    };
    const a = mk(false);
    await voidTarget(a, req("SIMPANAN", "s1"), "u1");
    assert.ok(a.t.savingsTransaction[0].voidedAt);
    assert.equal(a.t.journal.length, 0);
    await assert.rejects(() => voidTarget(mk(true), req("SIMPANAN", "s1"), "u1"), VoidError);
  });

  it("dua kali: kedua VoidError dan jurnal pembalik tidak ganda; hasil impor 2025 ditolak", async () => {
    const db = savingsWorld();
    await voidTarget(db, req("SIMPANAN", "s1"), "u1");
    await assert.rejects(() => voidTarget(db, req("SIMPANAN", "s1"), "u1"), VoidError);
    assert.equal(db.t.journal.filter((j: Row) => j.sourceType === "KOREKSI").length, 1);
    const imp = savingsWorld({ receipt: "WJB-IMP2025-PM-001" });
    await assert.rejects(() => voidTarget(imp, req("SIMPANAN", "s1"), "u1"), /impor saldo 2025/);
  });

  it("simpanan ber-kas tanpa jurnal ditolak (backfill belum jalan)", async () => {
    const db = savingsWorld();
    db.t.journal.length = 0;
    await assert.rejects(() => voidTarget(db, req("SIMPANAN", "s1"), "u1"), /backfill/);
    assert.equal(db.t.savingsTransaction[0].voidedAt, null);
  });
});

describe("voidTarget KAS_MANUAL & BELANJA", () => {
  it("kas manual masuk: kas lawan keluar, saldo turun, baris asli tidak diubah, jurnal dibalik", async () => {
    const db = makeDb({
      cashAccount: [{ id: "c1", code: "KAS-BANK", balance: 500_000, accountCode: "1102" }],
      cashTransaction: [{ id: "ct1", reference: "KAS-1700000000000-ABCDE", accountId: "c1", type: "INFLOW", amount: 200_000 }],
      journal: [jr("j0", "KAS_MANUAL", "ct1", [["1102", 200_000, 0], ["4101", 0, 200_000]])],
    });
    await voidTarget(db, req("KAS_MANUAL", "ct1"), "u1");
    assert.equal(db.t.cashAccount[0].balance, 300_000);
    assert.equal(db.t.cashTransaction[0].type, "INFLOW");
    assert.equal(db.t.cashTransaction[1].reference, "KAS-VOID-KAS-1700000000000-ABCDE");
    assert.equal(db.t.journal.filter((j: Row) => j.sourceType === "KOREKSI").length, 1);
    await assert.rejects(() => voidTarget(db, req("KAS_MANUAL", "ct1"), "u1"), VoidError);
  });

  it("belanja: penanda batal, kas bertambah, jurnal dibalik; dua kali ditolak", async () => {
    const db = makeDb({
      cashAccount: [{ id: "c1", code: "KAS-BANK", balance: 500_000, accountCode: "1102" }],
      operationalExpense: [{ id: "e1", expenseNumber: "BO-1", accountId: "c1", amount: 50_000, voidedAt: null }],
      journal: [jr("j0", "BELANJA", "e1", [["5101", 50_000, 0], ["1102", 0, 50_000]])],
    });
    await voidTarget(db, req("BELANJA", "e1"), "u1");
    assert.ok(db.t.operationalExpense[0].voidedAt);
    assert.equal(db.t.cashAccount[0].balance, 550_000);
    await assert.rejects(() => voidTarget(db, req("BELANJA", "e1"), "u1"), VoidError);
    assert.equal(db.t.journal.filter((j: Row) => j.sourceType === "KOREKSI").length, 1);
  });
});
