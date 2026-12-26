import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveCashRowTargets } from "../src/server/voiding/requests";

/* eslint-disable @typescript-eslint/no-explicit-any */
const db: any = {
  cashTransaction: { findMany: async ({ where }: any) => where.reference.in.filter((r: string) => r === "KAS-VOID-KAS-1783000000000-AAAAA").map((reference: string) => ({ reference })) },
  savingsTransaction: { findMany: async () => [{ id: "s1", receiptNumber: "TRX-1-0-ABC", voidedAt: null }, { id: "s2", receiptNumber: "TRX-2-0-DEF", voidedAt: new Date() }] },
  operationalExpense: { findMany: async () => [{ id: "e1", expenseNumber: "BO-1-AB", voidedAt: null }] },
};

describe("resolveCashRowTargets", () => {
  it("memetakan kas manual, simpanan, belanja; jenis lain diberi keterangan", async () => {
    const rows = [
      { id: "c1", reference: "KAS-1783000000000-AAAAA" },
      { id: "c2", reference: "KAS-TRX-1-0-ABC" },
      { id: "c3", reference: "KAS-TRX-2-0-DEF" },
      { id: "c4", reference: "KAS-BO-1-AB" },
      { id: "c5", reference: "KAS-POKOK-ANG-1-1-X" },
      { id: "c6", reference: "KAS-WAJIB-2026-01-1" },
      { id: "c7", reference: "KAS-TRX-9-0-ZZZ" },
    ];
    const m = await resolveCashRowTargets(db, rows);
    assert.deepEqual(m.get("KAS-1783000000000-AAAAA"), { kind: "void", targetType: "KAS_MANUAL", targetId: "c1", voided: true });
    assert.deepEqual(m.get("KAS-TRX-1-0-ABC"), { kind: "void", targetType: "SIMPANAN", targetId: "s1", voided: false });
    assert.equal((m.get("KAS-TRX-2-0-DEF") as any).voided, true);
    assert.deepEqual(m.get("KAS-BO-1-AB"), { kind: "void", targetType: "BELANJA", targetId: "e1", voided: false });
    assert.equal(m.get("KAS-POKOK-ANG-1-1-X")!.kind, "note");
    assert.equal(m.get("KAS-WAJIB-2026-01-1")!.kind, "note");
    assert.equal(m.has("KAS-TRX-9-0-ZZZ"), false);
  });
});
