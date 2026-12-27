import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BASE_PATH, stripBasePath, withBasePath } from "../src/lib/basePath";
import {
  formatDate,
  formatDateLong,
  formatDateShort,
  formatNumber,
  formatRupiah,
  formatRupiahCompact,
  localToday,
} from "../src/lib/format";

describe("basePath helpers", () => {
  it("defaults to /prajamakmur when env var is unset", () => {
    assert.equal(BASE_PATH, "/prajamakmur");
  });

  it("prefixes relative paths once without duplicating", () => {
    assert.equal(withBasePath("/login"), "/prajamakmur/login");
    assert.equal(withBasePath("/prajamakmur/login"), "/prajamakmur/login");
    assert.equal(withBasePath("https://example.com/a.jpg"), "https://example.com/a.jpg");
  });

  it("strips single or repeated basePath prefixes", () => {
    assert.equal(stripBasePath("/prajamakmur/dashboard"), "/dashboard");
    assert.equal(stripBasePath("/prajamakmur/prajamakmur/anggota"), "/anggota");
    assert.equal(stripBasePath("/prajamakmur"), "/");
    assert.equal(stripBasePath("/dashboard"), "/dashboard");
  });
});

describe("format helpers", () => {
  it("formats currency and numbers consistently in id-ID", () => {
    assert.equal(formatRupiahCompact(1_500_000), "Rp1.500.000");
    assert.equal(formatRupiahCompact(-250_000), "-Rp250.000");
    assert.equal(formatRupiahCompact(0), "Rp0");
    assert.equal(formatNumber(12_345_678), "12.345.678");
    assert.match(formatRupiah(500_000), /500\.000/);
  });

  it("formats dates and handles null/undefined fallbacks", () => {
    assert.equal(formatDate(null), "-");
    assert.equal(formatDateShort(undefined, "N/A"), "N/A");
    assert.equal(formatDateLong(null), "-");
    const sample = new Date(2026, 11, 27);
    assert.match(formatDate(sample), /2026/);
    assert.match(formatDateLong(sample), /Desember 2026/);
    assert.match(localToday(sample), /^\d{4}-\d{2}-\d{2}$/);
  });
});
