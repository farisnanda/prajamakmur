/** Transaksi yang belum dibatalkan. Pakai pada setiap query yang menghitung saldo atau total. */
export const NOT_VOIDED = { voidedAt: null } as const;
