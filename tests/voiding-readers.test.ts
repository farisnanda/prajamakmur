import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { computeOpening } from "../src/lib/ledger/openingBalance";
import { loadTagihan } from "../src/lib/tagihan/load";

/* eslint-disable @typescript-eslint/no-explicit-any */

describe("pembaca mengabaikan transaksi batal", () => {
  it("loadTagihan: setoran WAJIB batal tidak menghapus tagihan wajib bulan itu", async () => {
    let capturedWhere: any;
    const db: any = {
      savingsSetting: { findUnique: async () => null },
      member: {
        findMany: async () => [{ id: "m1", memberNumber: "PM-1", employeeNumber: "1", name: "A", employmentStatus: "PNS" }],
      },
      savingsTransaction: {
        findMany: async (args: any) => {
          capturedWhere = args.where;
          // basis data berisi setoran batal: filter voidedAt:null harus membuangnya
          const rows = [{ memberId: "m1", voidedAt: new Date() }];
          return rows.filter((r) => args.where.voidedAt === null ? r.voidedAt === null : true);
        },
      },
      loan: { findMany: async () => [] },
    };
    const rows = await loadTagihan(db, "2026-03");
    assert.equal(capturedWhere.voidedAt, null);
    assert.equal(rows[0].wajib, 300_000);
  });

  it("computeOpening: simpanan migrasi yang batal tidak masuk Saldo Awal", async () => {
    const model = (rows: any[]) => ({ findMany: async (args: any = {}) => (args.cursor ? [] : rows) });
    const mk = (voidedAt: Date | null) => ({
      cashTransaction: model([]),
      loan: model([]),
      loanPayment: model([]),
      savingsTransaction: model([
        { id: "s1", receiptNumber: "WJB-1-AAA", savingsType: "WAJIB", transactionType: "SETORAN", amount: new Prisma.Decimal(1000), voidedAt },
      ]),
    });
    const active = await computeOpening(mk(null) as any, []);
    const voided = await computeOpening(mk(new Date()) as any, []);
    assert.equal(active.autoSimpanan.WAJIB.toNumber(), 1000);
    assert.equal(voided.autoSimpanan.WAJIB.toNumber(), 0);
  });
});

describe("semua query simpanan/belanja menyaring voidedAt", () => {
  // Query riwayat yang sengaja menampilkan baris batal (dengan lencana) dikecualikan eksplisit.
  const files = [
    "src/app/(app)/anggota/[id]/page.tsx",
    "src/components/dashboard/MemberDashboard.tsx",
    "src/app/(app)/penarikan-sukarela/actions.ts",
    "src/app/(app)/penarikan-sukarela/page.tsx",
    "src/app/(app)/simpanan/actions.ts",
    "src/lib/dashboard.ts",
    "src/lib/principalSavings.ts",
    "src/lib/tagihan/load.ts",
    "src/app/(app)/akuntansi/hasil-usaha/page.tsx",
    "src/components/savings/SavingsLedger.tsx",
    "src/app/(app)/akuntansi/belanja-operasional/page.tsx",
  ];
  const listExceptions: Record<string, number> = {
    // daftar riwayat: baris batal tampil dengan lencana, total/saldo tetap menyaring voidedAt: null
    "src/app/(app)/anggota/[id]/page.tsx": 4, // 1 groupBy hitung baris + 3 findMany paginasi riwayat (pokok/wajib/sukarela)
    "src/components/savings/SavingsLedger.tsx": 2, // count + findMany daftar
    "src/app/(app)/akuntansi/belanja-operasional/page.tsx": 2, // count + findMany daftar
  };
  const re = /\b(savingsTransaction|operationalExpense)\.(findMany|groupBy|count|aggregate)\(/g;

  for (const file of files) {
    it(file, () => {
      const src = readFileSync(file, "utf8");
      let unfiltered = 0;
      for (const m of src.matchAll(re)) {
        const window = src.slice(m.index!, m.index! + 700);
        // jendela berakhir di pemanggilan prisma berikutnya agar tidak membaca query tetangga
        const next = window.indexOf("prisma.", 10);
        const body = next > 0 ? window.slice(0, next) : window;
        if (!body.includes("voidedAt")) unfiltered++;
      }
      assert.ok(unfiltered <= (listExceptions[file] ?? 0), `${file}: ${unfiltered} query tanpa filter voidedAt`);
    });
  }

  it("principalSavings, pembaca tagihan, dan agregasi SQL dashboard menyaring voidedAt", () => {
    assert.match(readFileSync("src/lib/principalSavings.ts", "utf8"), /voidedAt: null/);
    assert.match(readFileSync("src/lib/tagihan/load.ts", "utf8"), /voidedAt: null/);
    assert.match(readFileSync("src/lib/dashboard.ts", "utf8"), /"voidedAt" IS NULL/);
  });
});
