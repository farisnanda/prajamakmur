import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError, ANY_ROLE, STAFF_ROLES, authorize, pageMeta, parseDateRange, parseEnum, parsePaging } from "../src/server/api/http";
import { openApiSpec } from "../src/server/api/openapi";

const u = (role: string, mustChangePassword = false) => ({ id: "u1", role: role as never, mustChangePassword });
const sp = (q: string) => new URLSearchParams(q);
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof ApiError ? e.status : "other";
  }
  return null;
};

describe("authorize", () => {
  it("401 tanpa sesi, 403 bila wajib ganti sandi, 403 bila peran kurang, null bila boleh", () => {
    assert.equal(authorize(null, ANY_ROLE)?.status, 401);
    assert.equal(authorize(u("SUPER_ADMIN", true), ANY_ROLE)?.code, "PASSWORD_CHANGE_REQUIRED");
    assert.equal(authorize(u("ANGGOTA"), STAFF_ROLES)?.status, 403);
    assert.equal(authorize(u("BENDAHARA"), STAFF_ROLES), null);
    assert.equal(authorize(u("ANGGOTA"), ANY_ROLE), null);
  });
});

describe("parsePaging", () => {
  it("bawaan 1/25; skip dihitung; menolak nilai tak valid", () => {
    assert.deepEqual(parsePaging(sp("")), { page: 1, perPage: 25, skip: 0 });
    assert.deepEqual(parsePaging(sp("page=3&perPage=10")), { page: 3, perPage: 10, skip: 20 });
    for (const bad of ["page=0", "perPage=101", "perPage=-1", "page=abc", "perPage=1e2"]) assert.equal(code(() => parsePaging(sp(bad))), 400, bad);
  });
  it("pageMeta: totalPages minimal 1", () => {
    assert.equal(pageMeta({ page: 1, perPage: 25, skip: 0 }, 0).totalPages, 1);
    assert.equal(pageMeta({ page: 1, perPage: 25, skip: 0 }, 51).totalPages, 3);
  });
});

describe("parseDateRange / parseEnum", () => {
  it("rentang hari Jakarta inklusif; tanggal ngawur ditolak; from > to ditolak", () => {
    assert.equal(parseDateRange(sp("")), undefined);
    const r = parseDateRange(sp("from=2026-01-01&to=2026-01-31"))!;
    assert.equal(r.gte!.toISOString(), "2025-12-31T17:00:00.000Z");
    assert.equal(r.lte!.getTime() - r.gte!.getTime() > 30 * 86_400_000, true);
    assert.equal(code(() => parseDateRange(sp("from=2026-02-30"))), 400);
    assert.equal(code(() => parseDateRange(sp("from=2026-02-01&to=2026-01-01"))), 400);
  });
  it("enum: nilai di luar daftar → 400", () => {
    assert.equal(parseEnum(sp("t=A"), "t", ["A", "B"]), "A");
    assert.equal(parseEnum(sp(""), "t", ["A", "B"]), undefined);
    assert.equal(code(() => parseEnum(sp("t=Z"), "t", ["A", "B"])), 400);
  });
});

describe("openApiSpec", () => {
  it("setiap $ref menunjuk skema yang ada dan setiap path punya GET", () => {
    const text = JSON.stringify(openApiSpec);
    const names = new Set(Object.keys(openApiSpec.components.schemas));
    for (const m of text.matchAll(/#\/components\/schemas\/(\w+)/g)) assert.ok(names.has(m[1]), `skema ${m[1]} tidak ada`);
    for (const [path, item] of Object.entries(openApiSpec.paths)) assert.ok("get" in item, path);
  });
});
