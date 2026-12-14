export const REQUEST_ROLES = ["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA"];
export const DECIDE_ROLES = ["SUPER_ADMIN", "KETUA_KOPERASI"];

export const canRequest = (role: string) => REQUEST_ROLES.includes(role);
export const canDecide = (role: string) => DECIDE_ROLES.includes(role);

export const REASON_MIN = 5;
export const REASON_MAX = 300;

export function validateReason(raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const value = raw.trim();
  if (value.length < REASON_MIN) return { ok: false, message: `Alasan wajib diisi (minimal ${REASON_MIN} karakter).` };
  if (value.length > REASON_MAX) return { ok: false, message: `Alasan maksimal ${REASON_MAX} karakter.` };
  return { ok: true, value };
}

export type EligibilityInput = {
  targetType: "SIMPANAN" | "KAS_MANUAL" | "BELANJA";
  alreadyVoided: boolean;
  hasPending: boolean;
  receiptNumber?: string;
  isMigratedNoCash?: boolean;
  openingJournalActive?: boolean;
  linkedWithdrawalRequest?: boolean;
  journalSourceType?: string | null;
};

export function checkEligibility(t: EligibilityInput): { ok: true } | { ok: false; message: string } {
  if (t.alreadyVoided) return { ok: false, message: "Transaksi ini sudah dibatalkan." };
  if (t.hasPending) return { ok: false, message: "Sudah ada pengajuan pembatalan yang menunggu untuk transaksi ini." };
  if (t.receiptNumber && /^(WJB|SLD)-IMP2025-/.test(t.receiptNumber))
    return { ok: false, message: "Transaksi hasil impor saldo 2025 tidak dapat dibatalkan. Impor ulang dengan Excel yang sudah dikoreksi." };
  if (t.journalSourceType === "SALDO_AWAL" || t.journalSourceType === "KOREKSI")
    return { ok: false, message: "Jurnal Saldo Awal dan jurnal koreksi tidak dapat dibatalkan." };
  if (t.linkedWithdrawalRequest)
    return { ok: false, message: "Penarikan yang terkait pengajuan penarikan sukarela tidak dapat dibatalkan di sini." };
  if (t.isMigratedNoCash && t.openingJournalActive)
    return { ok: false, message: "Simpanan migrasi sudah termasuk dalam Saldo Awal. Koreksi lewat Saldo Awal." };
  return { ok: true };
}
