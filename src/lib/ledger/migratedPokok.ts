/*
 * Simpanan pokok yang sudah ada di aplikasi sebelum buku besar dipakai (nomor bukti TRX-, punya baris
 * kas, belum punya jurnal SIMPANAN) diperlakukan sebagai data migrasi: dijumlah ke Saldo Awal (Cr 3101)
 * dan TIDAK dijurnal ulang oleh backfill, supaya tidak dihitung dua kali dan kas tidak bertambah.
 * Setoran pokok baru selalu langsung dijurnal saat dicatat, jadi tidak pernah masuk kategori ini.
 */
export function isMigratedPokok(
  s: { receiptNumber: string; savingsType: string; transactionType: string; voidedAt?: Date | null },
  hasCashRow: boolean,
  hasJournal: boolean,
): boolean {
  return (
    s.savingsType === "POKOK" &&
    s.transactionType === "SETORAN" &&
    s.receiptNumber.startsWith("TRX-") &&
    !s.voidedAt &&
    hasCashRow &&
    !hasJournal
  );
}
