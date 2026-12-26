import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Prisma } from "@prisma/client";
import { formatRp } from "../src/server/ledger/format";

const D = (v: string) => new Prisma.Decimal(v);

describe("formatRp", () => {
  it("whole numbers without cents, cents when present", () => {
    assert.equal(formatRp(D("1234567")), "1.234.567");
    assert.equal(formatRp(D("1234567.5")), "1.234.567,50");
    assert.equal(formatRp(D("0.05")), "0,05");
  });
  it("negatives in parentheses; zero and negative zero never negative", () => {
    assert.equal(formatRp(D("-1500.25")), "(1.500,25)");
    assert.equal(formatRp(D("-0")), "0");
    assert.equal(formatRp(D("0")), "0");
    assert.equal(formatRp(-0), "0");
  });
  it("exact beyond float precision", () => {
    assert.equal(formatRp(D("9007199254740993.01")), "9.007.199.254.740.993,01");
  });
});
