import { Prisma, type OperationalExpenseCategory } from "@prisma/client";

/*
 * Dana koperasi (pendidikan, sosial, ...) adalah akun MODAL, bukan beban. Belanja "dari dana"
 * mengurangi saldo dana itu dan tidak mengurangi SHU tahun berjalan.
 * Satu sumber kebenaran: tabel ini dipakai oleh default akun/aturan, form, laporan, dan penjaga saldo.
 */

export const FUND_CATEGORIES = [
  "DANA_PENDIDIKAN",
  "DANA_SOSIAL",
  "DANA_KESEJAHTERAAN",
  "DANA_MANAJER",
  "DANA_PEMBANGUNAN",
] as const satisfies readonly OperationalExpenseCategory[];

export type FundCategory = (typeof FUND_CATEGORIES)[number];

export const FUNDS: Record<FundCategory, { accountCode: string; accountName: string; label: string }> = {
  DANA_PENDIDIKAN: { accountCode: "3107", accountName: "Dana Pendidikan", label: "Dari Dana Pendidikan" },
  DANA_SOSIAL: { accountCode: "3108", accountName: "Dana Sosial", label: "Dari Dana Sosial" },
  DANA_KESEJAHTERAAN: {
    accountCode: "3109",
    accountName: "Dana Kesejahteraan Pegawai",
    label: "Dari Dana Kesejahteraan Pegawai",
  },
  DANA_MANAJER: { accountCode: "3110", accountName: "Dana Manajer", label: "Dari Dana Manajer" },
  DANA_PEMBANGUNAN: { accountCode: "3111", accountName: "Dana Pembangunan", label: "Dari Dana Pembangunan" },
};

export function isFundCategory(category: string): category is FundCategory {
  return (FUND_CATEGORIES as readonly string[]).includes(category);
}

/** Kategori yang dihitung sebagai beban (mengurangi SHU): semua selain dana. */
export const FUND_CATEGORY_LIST: OperationalExpenseCategory[] = [...FUND_CATEGORIES];

export const EXPENSE_LABELS: Record<string, string> = {
  KESEJAHTERAAN_MANAJER: "Kesejahteraan Manajer",
  KESEJAHTERAAN_PEGAWAI: "Kesejahteraan Pegawai",
  MAKAN_MINUM: "Makan Minum",
  BANTUAN_TRANSPORTASI: "Bantuan Transportasi",
  HONORARIUM_NARASUMBER: "Honorarium Narasumber",
  HONORARIUM_SIDANG: "Honorarium Sidang",
  ...Object.fromEntries(FUND_CATEGORIES.map((c) => [c, FUNDS[c].label])),
};

/** Kategori beban biasa, urutan tampil di form. */
export const OPERATING_CATEGORIES = [
  "KESEJAHTERAAN_MANAJER",
  "KESEJAHTERAAN_PEGAWAI",
  "MAKAN_MINUM",
  "BANTUAN_TRANSPORTASI",
  "HONORARIUM_NARASUMBER",
  "HONORARIUM_SIDANG",
] as const;

export const ALL_EXPENSE_CATEGORIES = [...OPERATING_CATEGORIES, ...FUND_CATEGORIES] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

/**
 * Saldo dana (akun modal, sisi kredit) dari jurnal: kredit − debit. Jurnal pembalik ikut terhitung,
 * jadi pembatalan otomatis mengembalikan saldo. Dipanggil di dalam transaksi pemanggil.
 */
export async function fundBalance(tx: Tx, accountCode: string): Promise<Prisma.Decimal> {
  const r = await tx.journalDetail.aggregate({
    where: { accountCode },
    _sum: { debit: true, credit: true },
  });
  const n = (v: unknown) => new Prisma.Decimal((v ?? 0) as Prisma.Decimal.Value);
  return n(r._sum.credit).minus(n(r._sum.debit));
}

/** Kunci baris akun dana sampai transaksi selesai, agar dua belanja bersamaan tidak sama-sama lolos cek saldo. */
export async function lockFund(tx: Tx, accountCode: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM accounts WHERE code = ${accountCode} FOR UPDATE`;
}
