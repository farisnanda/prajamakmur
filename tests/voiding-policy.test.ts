import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canDecide, canRequest, checkEligibility, validateReason } from "../src/server/voiding/policy";

describe("hak akses pembatalan", () => {
  it("pengaju dan pemutus", () => {
    assert.equal(canRequest("BENDAHARA"), true);
    assert.equal(canRequest("ADMIN_KOPERASI"), true);
    assert.equal(canRequest("SUPER_ADMIN"), true);
    assert.equal(canRequest("KETUA_KOPERASI"), false);
    assert.equal(canRequest("ANGGOTA"), false);
    assert.equal(canDecide("KETUA_KOPERASI"), true);
    assert.equal(canDecide("SUPER_ADMIN"), true);
    assert.equal(canDecide("BENDAHARA"), false);
    assert.equal(canDecide("ADMIN_KOPERASI"), false);
  });
});

describe("validateReason", () => {
  it("menolak kosong, pendek, dan terlalu panjang; merapikan spasi", () => {
    assert.equal(validateReason("  ").ok, false);
    assert.equal(validateReason("abc").ok, false);
    assert.equal(validateReason("a".repeat(301)).ok, false);
    assert.deepEqual(validateReason(" salah input "), { ok: true, value: "salah input" });
  });
});

describe("checkEligibility", () => {
  const base = { targetType: "SIMPANAN" as const, alreadyVoided: false, hasPending: false };
  it("menerima kasus normal", () => assert.deepEqual(checkEligibility(base), { ok: true }));
  it("menolak yang sudah batal, menunggu, impor 2025, saldo awal/koreksi, penarikan terkait, migrasi di saldo awal", () => {
    for (const bad of [
      { alreadyVoided: true },
      { hasPending: true },
      { receiptNumber: "WJB-IMP2025-PM-034" },
      { receiptNumber: "SLD-IMP2025-PM-034" },
      { journalSourceType: "SALDO_AWAL" },
      { journalSourceType: "KOREKSI" },
      { linkedWithdrawalRequest: true },
      { isMigratedNoCash: true, openingJournalActive: true },
    ])
      assert.equal(checkEligibility({ ...base, ...bad }).ok, false, JSON.stringify(bad));
    assert.equal(checkEligibility({ ...base, isMigratedNoCash: true, openingJournalActive: false }).ok, true);
  });
});
