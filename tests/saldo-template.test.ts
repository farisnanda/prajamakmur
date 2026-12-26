import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ExcelJS from "exceljs";
import { parseSaldoWorkbook } from "../src/server/saldoImport/parse";
import { buildSaldoTemplate } from "../src/server/saldoImport/template";

describe("template impor saldo", () => {
  it("berisi anggota, NIP bertipe teks, dan dapat dibaca parser setelah diisi", async () => {
    const buf = await buildSaldoTemplate([
      { name: "ADITIYA", nip: "198501012010011001" },
      { name: "BUDI", nip: "199001012015011002" },
      { name: "TANPA NIP", nip: null },
    ]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    assert.deepEqual(wb.worksheets.map((w) => w.name), ["Saldo 2025", "Petunjuk"]);
    const ws = wb.worksheets[0];
    assert.equal(ws.getCell(2, 2).value, "198501012010011001");
    ws.getCell(2, 3).value = 17500000;
    ws.getCell(3, 4).value = 250000;
    const filled = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const r = await parseSaldoWorkbook(filled);
    // baris tanpa NIP ditolak oleh parser (aturan impor), baris lain terbaca
    assert.equal(r.rows.length, 2);
    assert.deepEqual(r.rows[0], { line: 2, name: "ADITIYA", nip: "198501012010011001", wajib: 17500000, sukarela: 0 });
    assert.equal(r.rows[1].sukarela, 250000);
    assert.ok(r.errors.some((e) => /NIP/i.test(e)));
  });
});
