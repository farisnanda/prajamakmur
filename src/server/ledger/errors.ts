export type LedgerErrorCode =
  | "RULE_MISSING"
  | "ACCOUNT_INACTIVE"
  | "CASH_MAPPING_MISSING"
  | "UNBALANCED"
  | "AMOUNT_MISMATCH"
  | "DUPLICATE"
  | "JOURNAL_NOT_FOUND"
  | "INVALID_AMOUNT"
  | "BACKFILL_UNCLASSIFIED"
  | "OPENING_ACCOUNT_INVALID"
  | "OPENING_ACCOUNT_RESERVED"
  | "OPENING_AMOUNT_FORMAT";

export class LedgerError extends Error {
  code: LedgerErrorCode;
  constructor(code: LedgerErrorCode, message?: string) {
    super(message ?? code);
    this.name = "LedgerError";
    this.code = code;
  }
}

const MESSAGES: Record<LedgerErrorCode, string> = {
  RULE_MISSING: "Aturan posting jurnal untuk transaksi ini belum diatur.",
  ACCOUNT_INACTIVE: "Salah satu akun pada aturan posting sedang nonaktif.",
  CASH_MAPPING_MISSING: "Akun kas belum dipetakan ke akun buku besar.",
  UNBALANCED: "Jurnal tidak seimbang (total debit tidak sama dengan kredit).",
  AMOUNT_MISMATCH: "Pokok ditambah bunga tidak sama dengan total.",
  DUPLICATE: "Jurnal untuk transaksi ini sudah tercatat.",
  JOURNAL_NOT_FOUND: "Jurnal asal tidak ditemukan.",
  INVALID_AMOUNT: "Nominal jurnal tidak valid (negatif atau nol).",
  BACKFILL_UNCLASSIFIED: "Masih ada transaksi lama yang tidak terklasifikasi; backfill tidak dijalankan.",
  OPENING_ACCOUNT_INVALID: "Kode akun saldo awal tidak valid (harus 4 angka, akun neraca).",
  OPENING_ACCOUNT_RESERVED: "Akun ini dihitung otomatis atau berasal dari selisih, tidak boleh diisi manual.",
  OPENING_AMOUNT_FORMAT: "Format nominal tidak valid. Gunakan angka, contoh 1500000 atau 1.500.000,50.",
};

/** Safe lookup for user-supplied codes (e.g. URL params): known codes only. */
export function ledgerMessageByCode(code: string | undefined | null): string | null {
  if (!code || !Object.prototype.hasOwnProperty.call(MESSAGES, code)) return null;
  return MESSAGES[code as LedgerErrorCode];
}
