import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRequest, decideRequest } from "../src/server/voiding/requests";
import { makeDb, type Row } from "./helpers/fakeDb";

const BEND = { id: "u-bend", role: "BENDAHARA" };
const KETUA = { id: "u-ketua", role: "KETUA_KOPERASI" };
const SUPER = { id: "u-super", role: "SUPER_ADMIN" };

function world(balance = 1_000_000) {
  return makeDb({
    cashAccount: [{ id: "c1", code: "KAS-BANK", balance, accountCode: "1102" }],
    savingsTransaction: [{ id: "s1", receiptNumber: "TRX-1-AAA", memberId: "m1", savingsType: "WAJIB", transactionType: "SETORAN", amount: 300_000, periodKey: "2026-03", note: null, voidedAt: null }],
    cashTransaction: [{ id: "ct1", reference: "KAS-TRX-1-AAA", accountId: "c1", type: "INFLOW", amount: 300_000 }],
    journal: [{ id: "j0", sourceType: "SIMPANAN", sourceId: "s1", referenceNo: "JR-SIMPANAN-s1", ruleVersion: 1, details: [
      { accountCode: "1102", debit: 300_000, credit: 0, cashFlowCategory: null },
      { accountCode: "3102", debit: 0, credit: 300_000, cashFlowCategory: null },
    ] }],
  });
}
const input = { targetType: "SIMPANAN" as const, targetId: "s1", reason: "salah input nominal" };

describe("createRequest", () => {
  it("BENDAHARA boleh, KETUA tidak; alasan wajib; tidak ganda", async () => {
    const db = world();
    assert.deepEqual(await createRequest(db, input, KETUA), { ok: false, message: "Anda tidak berwenang mengajukan pembatalan." });
    assert.equal((await createRequest(db, { ...input, reason: "x" }, BEND)).ok, false);
    const ok = await createRequest(db, input, BEND);
    assert.equal(ok.ok, true);
    assert.equal(db.t.voidRequest[0].status, "MENUNGGU");
    const dup = await createRequest(db, input, SUPER);
    assert.equal(dup.ok, false);
  });
});

describe("createRequest pemeriksaan awal", () => {
  it("menolak target yang sudah batal, hasil impor 2025, atau tidak ada", async () => {
    const db = world();
    db.t.savingsTransaction[0].voidedAt = new Date();
    assert.equal((await createRequest(db, input, BEND)).ok, false);
    const imp = world();
    imp.t.savingsTransaction[0].receiptNumber = "WJB-IMP2025-PM-001";
    assert.equal((await createRequest(imp, input, BEND)).ok, false);
    assert.equal((await createRequest(world(), { ...input, targetId: "nope" }, BEND)).ok, false);
    assert.equal(db.t.voidRequest.length, 0);
  });
});

describe("decideRequest", () => {
  const open = async (db: ReturnType<typeof world>, who = BEND) => {
    const r = await createRequest(db, input, who);
    assert.ok(r.ok);
    return (r as { id: string }).id;
  };

  it("BENDAHARA tidak bisa memutuskan", async () => {
    const db = world();
    const id = await open(db);
    assert.equal((await decideRequest(db, { id, decision: "SETUJU" }, BEND)).ok, false);
    assert.equal(db.t.voidRequest[0].status, "MENUNGGU");
  });

  it("SUPER_ADMIN mengajukan lalu menyetujui miliknya sendiri", async () => {
    const db = world();
    const id = await open(db, SUPER);
    assert.deepEqual(await decideRequest(db, { id, decision: "SETUJU" }, SUPER), { ok: true });
    assert.ok(db.t.savingsTransaction[0].voidedAt);
    assert.equal(db.t.voidRequest[0].status, "DISETUJUI");
    assert.equal(db.t.voidRequest[0].decidedById, "u-super");
    assert.equal(db.t.voidRequest[0].snapshot.periodKey, "2026-03");
  });

  it("KETUA menyetujui; keputusan kedua ditolak dan jurnal pembalik tidak ganda", async () => {
    const db = world();
    const id = await open(db);
    assert.deepEqual(await decideRequest(db, { id, decision: "SETUJU" }, KETUA), { ok: true });
    const second = await decideRequest(db, { id, decision: "SETUJU" }, SUPER);
    assert.equal(second.ok, false);
    assert.equal(db.t.journal.filter((j: Row) => j.sourceType === "KOREKSI").length, 1);
    assert.equal(db.t.cashAccount[0].balance, 700_000);
  });

  it("TOLAK tidak menyentuh target dan menyimpan catatan", async () => {
    const db = world();
    const id = await open(db);
    assert.deepEqual(await decideRequest(db, { id, decision: "TOLAK", note: "data benar" }, KETUA), { ok: true });
    assert.equal(db.t.voidRequest[0].status, "DITOLAK");
    assert.equal(db.t.voidRequest[0].decisionNote, "data benar");
    assert.equal(db.t.savingsTransaction[0].voidedAt, null);
    assert.equal(db.t.cashAccount[0].balance, 1_000_000);
  });

  it("kas tidak cukup: pesan dikembalikan dan pengajuan tetap MENUNGGU, tanpa perubahan sebagian", async () => {
    const db = world(100_000);
    const id = await open(db);
    const r = await decideRequest(db, { id, decision: "SETUJU" }, KETUA);
    assert.equal(r.ok, false);
    assert.match((r as { message: string }).message, /Saldo kas/);
    assert.equal(db.t.voidRequest[0].status, "MENUNGGU");
    assert.equal(db.t.savingsTransaction[0].voidedAt, null);
    assert.equal(db.t.journal.length, 1);
    assert.equal(db.t.cashAccount[0].balance, 100_000);
  });
});
