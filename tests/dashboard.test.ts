import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import {
  buildMonthlyTrend,
  summarizeLoanGroups,
  summarizeSavingsGroups,
} from "../src/lib/dashboardStats";

describe("dashboardStats", () => {
  it("buildMonthlyTrend produces 12 ordered months and aggregates per month in O(N)", () => {
    const now = new Date(2026, 11, 15); // Dec 2026
    const trend = buildMonthlyTrend(
      now,
      [
        { ym: "2026-01", net: 500_000 },
        { ym: "2026-12", net: 1_250_000 },
      ],
      [
        { ym: "2026-12", type: "INFLOW", total: 2_000_000 },
        { ym: "2026-12", type: "OUTFLOW", total: 750_000 },
      ],
    );
    assert.equal(trend.length, 12);
    assert.equal(trend[0].key, "2026-01");
    assert.equal(trend[0].savings, 500_000);
    assert.equal(trend[5].savings, 0);
    assert.equal(trend[11].key, "2026-12");
    assert.equal(trend[11].savings, 1_250_000);
    assert.equal(trend[11].inflow, 2_000_000);
    assert.equal(trend[11].outflow, 750_000);
  });

  it("summarizeSavingsGroups computes net balances per savings type and gross totals", () => {
    const res = summarizeSavingsGroups([
      { savingsType: "POKOK", transactionType: "SETORAN", _sum: { amount: new Prisma.Decimal(1_000_000) } },
      { savingsType: "WAJIB", transactionType: "SETORAN", _sum: { amount: new Prisma.Decimal(600_000) } },
      { savingsType: "SUKARELA", transactionType: "SETORAN", _sum: { amount: new Prisma.Decimal(500_000) } },
      { savingsType: "SUKARELA", transactionType: "PENARIKAN", _sum: { amount: new Prisma.Decimal(150_000) } },
    ]);
    assert.deepEqual(res.savingBalances, [
      { type: "POKOK", value: 1_000_000 },
      { type: "WAJIB", value: 600_000 },
      { type: "SUKARELA", value: 350_000 },
    ]);
    assert.equal(res.totalSavings, 1_950_000);
    assert.equal(res.savingsIn, 2_100_000);
    assert.equal(res.savingsOut, 150_000);
  });

  it("summarizeLoanGroups aggregates counts and active principal across all statuses", () => {
    const res = summarizeLoanGroups([
      { status: "SUBMITTED", _count: { _all: 2 }, _sum: { principalAmount: new Prisma.Decimal(10_000_000) } },
      { status: "FINAL_APPROVED", _count: { _all: 1 }, _sum: { principalAmount: new Prisma.Decimal(5_000_000) } },
      { status: "ACTIVE", _count: { _all: 4 }, _sum: { principalAmount: new Prisma.Decimal(80_000_000) } },
      { status: "REJECTED", _count: { _all: 1 }, _sum: { principalAmount: new Prisma.Decimal(3_000_000) } },
    ]);
    assert.equal(res.activeLoanCount, 4);
    assert.equal(res.activeLoanPrincipal, 80_000_000);
    assert.equal(res.pendingCount, 3);
    assert.equal(res.finalApprovedCount, 1);
    assert.equal(res.counts.REJECTED, 1);
    assert.equal(res.counts.LUNAS, 0);
  });
});
