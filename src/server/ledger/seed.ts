import type { PrismaClient } from "@prisma/client";
import { DEFAULT_ACCOUNTS, DEFAULT_CASH_MAP, DEFAULT_RULES } from "./defaults";

type Db = Pick<PrismaClient, "account" | "postingRule" | "cashAccount">;

// Idempotent: adds what is missing, never overwrites user edits.
export async function ensureLedgerSeed(db: Db): Promise<void> {
  for (const acc of DEFAULT_ACCOUNTS) {
    await db.account.upsert({ where: { code: acc.code }, update: {}, create: acc });
  }
  for (const r of DEFAULT_RULES) {
    await db.postingRule.upsert({
      where: { eventType: r.eventType },
      update: {},
      create: { eventType: r.eventType, cashFlowCategory: r.cashFlowCategory, lines: r.lines },
    });
  }
  for (const [code, accountCode] of Object.entries(DEFAULT_CASH_MAP)) {
    await db.cashAccount.updateMany({ where: { code, accountCode: null }, data: { accountCode } });
  }
}

/** Cash accounts without a ledger account mapping (pure; CashAccount has no active flag, so all rows count). */
export function findUnmappedCash<T extends { accountCode: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => !r.accountCode);
}

export function unmappedCashWarning(rows: { code: string; name: string }[]): string | null {
  if (rows.length === 0) return null;
  return (
    `WARNING: ${rows.length} rekening kas belum dipetakan ke akun buku besar: ${rows.map((r) => `${r.code} (${r.name})`).join(", ")}. ` +
    "Transaksi pada rekening ini akan GAGAL (CASH_MAPPING_MISSING) sampai dipetakan di Pengaturan > Akuntansi."
  );
}
