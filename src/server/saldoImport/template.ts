import ExcelJS from "exceljs";

export type TemplateMember = { name: string; nip: string | null };

/**
 * Template impor saldo: lembar pertama = data (kolom dicari parser lewat teks header), lembar kedua = petunjuk.
 * Daftar anggota terisi lebih dulu (Nama + NIP); pengguna hanya mengisi dua kolom saldo.
 */
export async function buildSaldoTemplate(members: TemplateMember[]): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Saldo 2025");
  ws.columns = [
    { header: "Nama", key: "name", width: 38 },
    { header: "NIP", key: "nip", width: 24, style: { numFmt: "@" } },
    { header: "Simpanan Wajib", key: "wajib", width: 20, style: { numFmt: "#,##0" } },
    { header: "Simpanan Sukarela", key: "sukarela", width: 22, style: { numFmt: "#,##0" } },
  ];
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const m of members) ws.addRow({ name: m.name, nip: m.nip ?? "", wajib: null, sukarela: null });
  // Kolom NIP berformat Teks agar digit tidak berubah jadi angka ilmiah.
  for (let r = 2; r <= Math.max(members.length + 1, 2); r++) ws.getCell(r, 2).numFmt = "@";

  const guide = wb.addWorksheet("Petunjuk");
  guide.getColumn(1).width = 110;
  [
    "Isi saldo per 31 Desember 2025 pada kolom Simpanan Wajib dan Simpanan Sukarela, mulai baris ke-2.",
    "Anggota dicocokkan lewat NIP, jadi jangan ubah kolom NIP. Kolom Nama hanya untuk membantu Anda.",
    "Isi angka saja tanpa 'Rp', titik, atau koma. Kosong dianggap 0. Angka negatif atau teks ditolak.",
    "Isi dengan SALDO BENAR per 31 Des 2025 (bukan mutasi). Aplikasi hanya mencatat selisihnya dari data yang sudah ada.",
    "Simpanan pokok tidak diimpor. Maksimal 1000 baris dan 2 MB, format .xlsx.",
    "Satu NIP hanya boleh muncul sekali. Hapus baris anggota yang tidak perlu diubah atau biarkan kosong.",
    "Setelah unggah, klik Pratinjau dulu, periksa selisihnya, baru Simpan.",
  ].forEach((line) => guide.addRow([line]));

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
