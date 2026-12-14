import type { OperationalExpenseCategory } from "@prisma/client";
import { FUND_CATEGORIES, FUNDS } from "./funds";

export type AccountCategory = "ASET" | "KEWAJIBAN" | "EKUITAS" | "PENDAPATAN" | "BEBAN";
export type NormalBalance = "DEBIT" | "KREDIT";
export type ReportType = "NERACA" | "PHU";
export type CashFlowCategory = "OPERASI" | "INVESTASI" | "PENDANAAN";

export type EventType =
  | "PENCAIRAN_PINJAMAN"
  | "ANGSURAN"
  | "SETORAN_POKOK"
  | "SETORAN_WAJIB"
  | "SETORAN_SUKARELA"
  | "PENARIKAN_SUKARELA"
  | "KAS_MANUAL_MASUK"
  | "KAS_MANUAL_KELUAR"
  | `BELANJA_${OperationalExpenseCategory}`;

export type PostingRuleDef = {
  eventType: EventType;
  cashFlowCategory: CashFlowCategory | null;
  lines: { side: "DEBIT" | "CREDIT"; account: string; amountKey: "total" | "pokok" | "bunga" }[];
};

type AccountDef = {
  code: string;
  name: string;
  category: AccountCategory;
  normalBalance: NormalBalance;
  reportType: ReportType;
};

const a = (
  code: string,
  name: string,
  category: AccountCategory,
  normalBalance: NormalBalance,
  reportType: ReportType,
): AccountDef => ({ code, name, category, normalBalance, reportType });

export const DEFAULT_ACCOUNTS: AccountDef[] = [
  a("1101", "Kas Tunai (Brankas/Kasir)", "ASET", "DEBIT", "NERACA"),
  a("1102", "Kas di Bank", "ASET", "DEBIT", "NERACA"),
  a("1103", "Piutang Pinjaman Anggota", "ASET", "DEBIT", "NERACA"),
  a("1104", "Cadangan Kerugian Piutang", "ASET", "KREDIT", "NERACA"),
  a("1105", "Perlengkapan Kantor (ATK)", "ASET", "DEBIT", "NERACA"),
  a("1201", "Inventaris & Peralatan Kantor", "ASET", "DEBIT", "NERACA"),
  a("1202", "Akumulasi Penyusutan Inventaris", "ASET", "KREDIT", "NERACA"),
  a("2101", "Simpanan Sukarela Anggota", "KEWAJIBAN", "KREDIT", "NERACA"),
  a("2102", "Simpanan Berjangka Anggota", "KEWAJIBAN", "KREDIT", "NERACA"),
  a("2103", "Dana Bagian SHU (Belum Dibagikan)", "KEWAJIBAN", "KREDIT", "NERACA"),
  a("2201", "Utang Pinjaman Modal (Bank/LPDB)", "KEWAJIBAN", "KREDIT", "NERACA"),
  a("3101", "Simpanan Pokok", "EKUITAS", "KREDIT", "NERACA"),
  a("3102", "Simpanan Wajib", "EKUITAS", "KREDIT", "NERACA"),
  a("3103", "Modal Penyertaan / Hibah", "EKUITAS", "KREDIT", "NERACA"),
  a("3104", "Dana Cadangan", "EKUITAS", "KREDIT", "NERACA"),
  a("3105", "SHU Tahun Berjalan", "EKUITAS", "KREDIT", "NERACA"),
  a("3106", "Saldo Awal Modal", "EKUITAS", "KREDIT", "NERACA"),
  ...FUND_CATEGORIES.map((c) => a(FUNDS[c].accountCode, FUNDS[c].accountName, "EKUITAS", "KREDIT", "NERACA")),
  a("4101", "Pendapatan Jasa / Bunga Pinjaman", "PENDAPATAN", "KREDIT", "PHU"),
  a("4102", "Pendapatan Provisi / Admin Pinjaman", "PENDAPATAN", "KREDIT", "PHU"),
  a("4103", "Pendapatan Denda Keterlambatan", "PENDAPATAN", "KREDIT", "PHU"),
  a("4201", "Pendapatan Bunga Bank / Jasa Giro", "PENDAPATAN", "KREDIT", "PHU"),
  a("5101", "Beban Jasa Simpanan Sukarela/Berjangka", "BEBAN", "DEBIT", "PHU"),
  a("5102", "Beban RAT & Perkoperasian", "BEBAN", "DEBIT", "PHU"),
  a("5201", "Beban Gaji / Honor Pengurus & Staf", "BEBAN", "DEBIT", "PHU"),
  a("5202", "Beban Listrik, Air, & Internet", "BEBAN", "DEBIT", "PHU"),
  a("5203", "Beban Pemakaian Perlengkapan / ATK", "BEBAN", "DEBIT", "PHU"),
  a("5204", "Beban Penyusutan Inventaris", "BEBAN", "DEBIT", "PHU"),
  a("5205", "Beban Administrasi Bank & Pajak", "BEBAN", "DEBIT", "PHU"),
];

export const DEFAULT_CASH_MAP = { KAS_UMUM_TUNAI: "1101", KAS_UMUM_BANK: "1102" } as const;

const rule = (
  eventType: EventType,
  cashFlowCategory: CashFlowCategory | null,
  debit: string,
  credit: string,
): PostingRuleDef => ({
  eventType,
  cashFlowCategory,
  lines: [
    { side: "DEBIT", account: debit, amountKey: "total" },
    { side: "CREDIT", account: credit, amountKey: "total" },
  ],
});

export const DEFAULT_RULES: PostingRuleDef[] = [
  rule("PENCAIRAN_PINJAMAN", "OPERASI", "1103", "KAS"),
  {
    eventType: "ANGSURAN",
    cashFlowCategory: "OPERASI",
    lines: [
      { side: "DEBIT", account: "KAS", amountKey: "total" },
      { side: "CREDIT", account: "1103", amountKey: "pokok" },
      { side: "CREDIT", account: "4101", amountKey: "bunga" },
    ],
  },
  rule("SETORAN_POKOK", "PENDANAAN", "KAS", "3101"),
  rule("SETORAN_WAJIB", "PENDANAAN", "KAS", "3102"),
  rule("SETORAN_SUKARELA", "PENDANAAN", "KAS", "2101"),
  rule("PENARIKAN_SUKARELA", "PENDANAAN", "2101", "KAS"),
  rule("KAS_MANUAL_MASUK", "OPERASI", "KAS", "4201"),
  rule("KAS_MANUAL_KELUAR", "OPERASI", "5205", "KAS"),
  rule("BELANJA_KESEJAHTERAAN_MANAJER", "OPERASI", "5201", "KAS"),
  rule("BELANJA_KESEJAHTERAAN_PEGAWAI", "OPERASI", "5201", "KAS"),
  rule("BELANJA_BANTUAN_TRANSPORTASI", "OPERASI", "5201", "KAS"),
  rule("BELANJA_HONORARIUM_NARASUMBER", "OPERASI", "5201", "KAS"),
  rule("BELANJA_HONORARIUM_SIDANG", "OPERASI", "5201", "KAS"),
  rule("BELANJA_MAKAN_MINUM", "OPERASI", "5102", "KAS"),
  // Belanja dari dana: mengurangi akun modal dana itu, bukan beban (tidak mengurangi SHU).
  ...FUND_CATEGORIES.map((c) => rule(`BELANJA_${c}`, "OPERASI", FUNDS[c].accountCode, "KAS")),
];
