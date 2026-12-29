import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { MAX_EXPORT_ROWS } from "../src/lib/ledger/export/shared";
import {
  buildJurnalWorkbook,
  handleJurnalExport,
  rangeFilename,
  resolveRangeParams,
} from "../src/lib/ledger/export/jurnal";
import {
  buildArusKasWorkbook,
  handleArusKasExport,
} from "../src/lib/ledger/export/arusKas";
import { REPORT_ROLES } from "../src/lib/ledger/roles";

const money = (n: number) => ({ toFixed: (dp: number) => n.toFixed(dp) });

describe("exportJurnal & exportArusKas", () => {
  it("validates date range params and builds safe filenames", () => {
    assert.deepEqual(resolveRangeParams(null, null), {
      ok: true,
      from: undefined,
      to: undefined,
    });
    assert.equal(resolveRangeParams("2026-99-01", null).ok, false);
    assert.equal(resolveRangeParams("2026-05-10", "2026-05-01").ok, false);
    assert.equal(
      rangeFilename("jurnal", "2026-01-01", "2026-01-31", "2026-12-27"),
      "jurnal-2026-01-01_sd_2026-01-31.xlsx",
    );
    assert.equal(
      rangeFilename("arus-kas", undefined, undefined, "2026-12-27"),
      "arus-kas-2026-12-27.xlsx",
    );
  });

  it("enforces auth, RBAC, validation, and row limit on handleJurnalExport", async () => {
    const baseDeps = {
      getSession: async () => ({ user: { role: "BENDAHARA" } }),
      loadJournals: async () => [],
      audit: async () => {},
      today: () => "2026-12-27",
      koperasi: "Koperasi Praja Makmur",
      roles: REPORT_ROLES,
    };

    const r401 = await handleJurnalExport(
      { q: null, from: null, to: null },
      { ...baseDeps, getSession: async () => null },
    );
    assert.equal(r401.status, 401);

    const r403 = await handleJurnalExport(
      { q: null, from: null, to: null },
      { ...baseDeps, getSession: async () => ({ user: { role: "ANGGOTA" } }) },
    );
    assert.equal(r403.status, 403);

    const r400 = await handleJurnalExport(
      { q: null, from: "2026-03-10", to: "2026-03-01" },
      baseDeps,
    );
    assert.equal(r400.status, 400);

    const tooMany = await handleJurnalExport(
      { q: null, from: null, to: null },
      {
        ...baseDeps,
        loadJournals: async () =>
          Array.from({ length: MAX_EXPORT_ROWS + 1 }, () => ({
            transactionDate: new Date("2026-01-01T00:00:00Z"),
            referenceNo: "JRN",
            description: "x",
            sourceType: "SIMPANAN",
            details: [],
          })),
      },
    );
    assert.equal(tooMany.status, 400);
  });

  it("builds Jurnal Excel workbook with totals and formula-injection protection", async () => {
    let auditedCount = -1;
    const res = await handleJurnalExport(
      { q: "simpanan", from: "2026-01-01", to: "2026-01-31" },
      {
        getSession: async () => ({ user: { role: "SUPER_ADMIN" } }),
        loadJournals: async () => [
          {
            transactionDate: new Date("2026-01-15T03:00:00.000Z"),
            referenceNo: "JRN-001",
            description: "=SUM(A1:A2) Setoran",
            sourceType: "SIMPANAN",
            details: [
              {
                accountCode: "1101",
                accountName: "Kas Tunai",
                debit: money(500000),
                credit: money(0),
              },
              {
                accountCode: "3101",
                accountName: "Simpanan Pokok",
                debit: money(0),
                credit: money(500000),
              },
            ],
          },
        ],
        audit: async (_filter, count) => {
          auditedCount = count;
        },
        today: () => "2026-12-27",
        koperasi: "Koperasi Praja Makmur",
        roles: REPORT_ROLES,
      },
    );

    assert.equal(res.status, 200);
    assert.equal(auditedCount, 1);
    assert.match(
      res.headers.get("content-disposition") ?? "",
      /filename="jurnal-2026-01-01_sd_2026-01-31\.xlsx"/,
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    const ws = wb.getWorksheet("Jurnal Umum");
    assert.ok(ws);
    // Row 5 = header, Row 6-7 = detail rows, Row 8 = TOTAL
    assert.equal(ws.getCell(6, 3).value, "=SUM(A1:A2) Setoran");
    assert.equal(ws.getCell(6, 3).numFmt, "@");
    assert.equal(ws.getCell(6, 6).value, 500000);
    assert.equal(ws.getCell(7, 7).value, 500000);
    assert.equal(ws.getCell(8, 6).value, 500000);
    assert.equal(ws.getCell(8, 7).value, 500000);
  });

  it("builds empty Jurnal workbook cleanly", async () => {
    const buf = await buildJurnalWorkbook([], {
      koperasi: "Koperasi Praja Makmur",
      filter: {},
    });
    assert.ok(buf.length > 0);
  });

  it("enforces auth, RBAC, validation, row limit, and builds Arus Kas Excel workbook", async () => {
    let auditedCount = -1;
    const baseDeps = {
      getSession: async () => ({ user: { role: "AUDITOR" } }),
      loadData: async () => ({
        accounts: [
          { id: "acc-1", name: "Kas Tunai", balance: money(1250000) },
          { id: "acc-2", name: "Kas Bank", balance: money(5000000) },
        ],
        txs: [
          {
            transactionDate: new Date("2026-02-01T02:00:00.000Z"),
            reference: "KAS-001",
            accountName: "Kas Tunai",
            type: "INFLOW" as const,
            description: "=CMD() Setoran wajib",
            amount: money(300000),
          },
          {
            transactionDate: new Date("2026-02-02T02:00:00.000Z"),
            reference: "KAS-002",
            accountName: "Kas Bank",
            type: "OUTFLOW" as const,
            description: "Belanja ATK",
            amount: money(100000),
          },
        ],
      }),
      audit: async (_filter: unknown, count: number) => {
        auditedCount = count;
      },
      today: () => "2026-12-27",
      koperasi: "Koperasi Praja Makmur",
      roles: REPORT_ROLES,
    };

    const r401 = await handleArusKasExport(
      { q: null, from: null, to: null, accountId: null, type: null },
      { ...baseDeps, getSession: async () => null },
    );
    assert.equal(r401.status, 401);

    const r403 = await handleArusKasExport(
      { q: null, from: null, to: null, accountId: null, type: null },
      { ...baseDeps, getSession: async () => ({ user: { role: "ANGGOTA" } }) },
    );
    assert.equal(r403.status, 403);

    const badType = await handleArusKasExport(
      { q: null, from: null, to: null, accountId: null, type: "INVALID" },
      baseDeps,
    );
    assert.equal(badType.status, 400);

    const tooMany = await handleArusKasExport(
      { q: null, from: null, to: null, accountId: null, type: null },
      {
        ...baseDeps,
        loadData: async () => ({
          accounts: [],
          txs: Array.from({ length: MAX_EXPORT_ROWS + 1 }, () => ({
            transactionDate: new Date("2026-02-01T00:00:00Z"),
            reference: "KAS",
            accountName: "Kas Tunai",
            type: "INFLOW" as const,
            description: "x",
            amount: money(1000),
          })),
        }),
      },
    );
    assert.equal(tooMany.status, 400);

    const res = await handleArusKasExport(
      {
        q: null,
        from: "2026-02-01",
        to: "2026-02-28",
        accountId: null,
        type: null,
      },
      baseDeps,
    );
    assert.equal(res.status, 200);
    assert.equal(auditedCount, 2);
    assert.match(
      res.headers.get("content-disposition") ?? "",
      /filename="arus-kas-2026-02-01_sd_2026-02-28\.xlsx"/,
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    const ws = wb.getWorksheet("Arus Kas Tercatat");
    assert.ok(ws);
    // Row 5 = header, Row 6-7 = txs, Row 8 = TOTAL, Row 9 = SELISIH BERSIH
    assert.equal(ws.getCell(6, 5).value, "=CMD() Setoran wajib");
    assert.equal(ws.getCell(6, 5).numFmt, "@");
    assert.equal(ws.getCell(6, 6).value, 300000);
    assert.equal(ws.getCell(7, 7).value, 100000);
    assert.equal(ws.getCell(8, 6).value, 300000);
    assert.equal(ws.getCell(8, 7).value, 100000);
    assert.equal(ws.getCell(9, 6).value, 200000);
    // Account summary total at row 14 (11=header, 12=Kas Tunai, 13=Kas Bank, 14=TOTAL SALDO KAS)
    assert.equal(ws.getCell(14, 6).value, 6250000);
  });

  it("builds empty Arus Kas workbook cleanly", async () => {
    const buf = await buildArusKasWorkbook(
      { txs: [], accounts: [] },
      { koperasi: "Koperasi Praja Makmur", filter: {} },
    );
    assert.ok(buf.length > 0);
  });
});
