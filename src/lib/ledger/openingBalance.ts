import { Prisma } from "@prisma/client";
import { readAll } from "./backfill";
import { LedgerError } from "./errors";
import { isMigratedPokok } from "./migratedPokok";
import { assertAccountsActive, createJournal, reverseJournal, type JournalLineInput } from "./post";

/*
 * Saldo awal (opening balance). The classification of "migrated" records mirrors planBackfill so
 * nothing is covered twice: migrated loans / savings (no cash row) are summarised here and get no
 * journal from the backfill; real ones (with a cash row) are journaled by the backfill instead.
 */

type Decimal = Prisma.Decimal;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const ZERO = new Prisma.Decimal(0);
const dec = (v: Decimal | number | string) => new Prisma.Decimal(v);

export const OPENING_SOURCE_TYPE = "SALDO_AWAL";
export const PIUTANG_ACCOUNT = "1103";
export const PLUG_ACCOUNT = "3106";
/** Computed automatically (or the plug); never accepted as manual input. */
export const RESERVED_ACCOUNTS: readonly string[] = [PIUTANG_ACCOUNT, "3101", "3102", "2101", PLUG_ACCOUNT];
const SAVINGS_ACCOUNT = { POKOK: "3101", WAJIB: "3102", SUKARELA: "2101" } as const;

export type SavingsTotals = { POKOK: Decimal; WAJIB: Decimal; SUKARELA: Decimal };
export type OpeningPreview = {
  date: Date;
  lines: JournalLineInput[];
  autoPiutang: Decimal;
  autoSimpanan: SavingsTotals;
  /** debit − credit of all lines except the plug; >0 is credited to 3106, <0 is debited to 3106. */
  plug: Decimal;
};
export type ManualOpening = { accountCode: string; amount: Decimal };

const JAKARTA_OFFSET_MS = 7 * 3600_000; // Asia/Jakarta is UTC+7 with no DST.
const DAY_MS = 86_400_000;

/** Start of the Asia/Jakarta day (as a UTC instant) containing `t`. */
function jakartaDayStart(t: number): number {
  return Math.floor((t + JAKARTA_OFFSET_MS) / DAY_MS) * DAY_MS - JAKARTA_OFFSET_MS;
}

/** Day before the oldest cash transaction; with no cash rows, the day before today (Jakarta). */
export function openingDate(oldestCash: Date | null, now: Date = new Date()): Date {
  const base = oldestCash ? oldestCash.getTime() : now.getTime();
  return new Date(jakartaDayStart(base) - DAY_MS);
}

const line = (accountCode: string, amount: Decimal, debitSide: boolean): JournalLineInput => ({
  accountCode,
  debit: debitSide ? amount : ZERO,
  credit: debitSide ? ZERO : amount,
  cashFlowCategory: null,
});

export async function computeOpening(db: Db, manual: ManualOpening[], now: Date = new Date()): Promise<OpeningPreview> {
  const [cash, loans, payments, savings, savingsJournals] = await Promise.all([
    readAll<{ id: string; reference: string; transactionDate: Date }>(
      db.cashTransaction,
      { id: true, reference: true, transactionDate: true },
      1000,
    ),
    readAll<{ id: string; loanNumber: string; principalAmount: Decimal; status: string; disbursedAt: Date | null }>(
      db.loan,
      { id: true, loanNumber: true, principalAmount: true, status: true, disbursedAt: true },
      1000,
    ),
    readAll<{ id: string; receiptNumber: string; loanId: string; principalComponent: Decimal }>(
      db.loanPayment,
      { id: true, receiptNumber: true, loanId: true, principalComponent: true },
      1000,
    ),
    readAll<{
      id: string;
      receiptNumber: string;
      savingsType: keyof SavingsTotals;
      transactionType: "SETORAN" | "PENARIKAN";
      amount: Decimal;
      voidedAt?: Date | null;
    }>(
      db.savingsTransaction,
      { id: true, receiptNumber: true, savingsType: true, transactionType: true, amount: true, voidedAt: true },
      1000,
    ),
    readAll<{ id: string; sourceId: string | null }>(db.journal, { id: true, sourceId: true }, 1000, {
      sourceType: "SIMPANAN",
    }),
  ]);
  const journaledSavings = new Set(savingsJournals.map((j) => j.sourceId));

  const refs = new Set(cash.map((c) => c.reference));
  const oldest = cash.reduce<Date | null>(
    (min, c) => (min === null || new Date(c.transactionDate) < min ? new Date(c.transactionDate) : min),
    null,
  );

  // Migrated loan = money moved but no KAS-PENCAIRAN row (same test as planBackfill, which gives it no journal).
  const migratedLoans = new Map<string, Decimal>();
  for (const l of loans) {
    if (refs.has(`KAS-PENCAIRAN-${l.loanNumber}`)) continue;
    if (!(l.disbursedAt != null || l.status === "ACTIVE" || l.status === "LUNAS")) continue;
    migratedLoans.set(l.id, dec(l.principalAmount));
  }
  for (const p of payments) {
    if (!p.receiptNumber.startsWith("MIG-") || !migratedLoans.has(p.loanId)) continue;
    migratedLoans.set(p.loanId, migratedLoans.get(p.loanId)!.minus(dec(p.principalComponent)));
  }
  const autoPiutang = [...migratedLoans.values()].reduce((s, v) => s.plus(v), ZERO);

  // Migrated savings = SLD-/WJB- receipts with no cash row, plus old TRX- pokok that has no journal yet
  // (planBackfill gives neither a journal).
  // A migrated PENARIKAN (never produced by the app today) reduces the balance, as a real one would.
  const autoSimpanan: SavingsTotals = { POKOK: ZERO, WAJIB: ZERO, SUKARELA: ZERO };
  for (const s of savings) {
    const legacyPokok = isMigratedPokok(s, refs.has(`KAS-${s.receiptNumber}`), journaledSavings.has(s.id));
    if (!legacyPokok) {
      if (!(s.receiptNumber.startsWith("SLD-") || s.receiptNumber.startsWith("WJB-"))) continue;
      if (s.voidedAt) continue;
      if (refs.has(`KAS-${s.receiptNumber}`)) continue;
    }
    const signed = s.transactionType === "SETORAN" ? dec(s.amount) : dec(s.amount).negated();
    autoSimpanan[s.savingsType] = autoSimpanan[s.savingsType].plus(signed);
  }

  // Manual inputs: known + active accounts, positive amounts; side follows the account's normal balance.
  const codes = [...new Set(manual.map((m) => m.accountCode))];
  for (const mi of manual) if (RESERVED_ACCOUNTS.includes(mi.accountCode)) throw new LedgerError("OPENING_ACCOUNT_RESERVED");
  const accounts: { code: string; isActive: boolean; normalBalance: string; reportType?: string }[] = codes.length
    ? await db.account.findMany({ where: { code: { in: codes } } })
    : [];
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const lines: JournalLineInput[] = [];
  if (!autoPiutang.isZero()) lines.push(line(PIUTANG_ACCOUNT, autoPiutang.abs(), autoPiutang.greaterThan(0)));
  for (const type of ["POKOK", "WAJIB", "SUKARELA"] as const) {
    const v = autoSimpanan[type];
    if (!v.isZero()) lines.push(line(SAVINGS_ACCOUNT[type], v.abs(), v.isNegative()));
  }
  for (const m of manual) {
    const amount = dec(m.amount);
    if (!amount.isFinite() || amount.lessThanOrEqualTo(0)) throw new LedgerError("INVALID_AMOUNT");
    const acc = byCode.get(m.accountCode);
    if (!acc) throw new LedgerError("OPENING_ACCOUNT_INVALID");
    if (acc.reportType && acc.reportType !== "NERACA") throw new LedgerError("OPENING_ACCOUNT_INVALID");
    if (!acc.isActive) throw new LedgerError("ACCOUNT_INACTIVE");
    lines.push(line(m.accountCode, amount, acc.normalBalance === "DEBIT"));
  }

  const debit = lines.reduce((s, l) => s.plus(l.debit), ZERO);
  const credit = lines.reduce((s, l) => s.plus(l.credit), ZERO);
  const plug = debit.minus(credit);
  if (!plug.isZero()) lines.push(line(PLUG_ACCOUNT, plug.abs(), plug.isNegative()));

  return { date: openingDate(oldest, now), lines, autoPiutang, autoSimpanan, plug };
}

/** Codes whose opening amount is computed from migrated data (drift is judged on these only; manual lines and the 3106 plug are ignored). */
export const AUTO_OPENING_CODES: readonly string[] = [PIUTANG_ACCOUNT, "3101", "3102", "2101"];

/**
 * True when the auto lines of a freshly computed opening differ from those of the posted (active) opening
 * journal: migrated loans/savings changed after the opening was posted. Compared as net debit-credit per code.
 */
export function openingDrift(
  expected: { accountCode: string; debit: Decimal | number | string; credit: Decimal | number | string }[],
  posted: { accountCode: string; debit: Decimal | number | string; credit: Decimal | number | string }[],
): boolean {
  const net = (rows: typeof expected, code: string) =>
    rows.filter((r) => r.accountCode === code).reduce((s, r) => s.plus(dec(r.debit)).minus(dec(r.credit)), ZERO);
  return AUTO_OPENING_CODES.some((code) => !net(expected, code).equals(net(posted, code)));
}

/** State of Saldo Awal journals: the active (non-reversed) one, and the next sequence number. */
export async function openingState(db: Db): Promise<{ activeJournalId: string | null; next: number }> {
  const journals: { id: string; sourceId: string | null }[] = await db.journal.findMany({
    where: { sourceType: OPENING_SOURCE_TYPE },
  });
  let activeJournalId: string | null = null;
  for (const j of journals) {
    const reversed = await db.journal.findUnique({
      where: { sourceType_sourceId: { sourceType: "KOREKSI", sourceId: `rev:${j.id}` } },
    });
    if (!reversed) activeJournalId = j.id;
  }
  return { activeJournalId, next: journals.length + 1 };
}

export async function postOpening(tx: Db, preview: OpeningPreview, n: number): Promise<{ journalId: string }> {
  if ((await openingState(tx)).activeJournalId) throw new LedgerError("DUPLICATE", "Saldo awal aktif sudah ada; batalkan dahulu.");
  if (preview.lines.length === 0) throw new LedgerError("INVALID_AMOUNT");
  const debit = preview.lines.reduce((s, l) => s.plus(l.debit), ZERO);
  const credit = preview.lines.reduce((s, l) => s.plus(l.credit), ZERO);
  if (!debit.equals(credit)) throw new LedgerError("UNBALANCED");
  await assertAccountsActive(tx, preview.lines.map((l) => l.accountCode));
  const sourceId = `opening-${n}`;
  return createJournal(tx, {
    sourceType: OPENING_SOURCE_TYPE,
    sourceId,
    date: preview.date,
    referenceNo: `JR-${OPENING_SOURCE_TYPE}-${sourceId}`,
    description: "Saldo awal",
    ruleVersion: 1,
    lines: preview.lines,
  });
}

export async function voidOpening(tx: Db, journalId: string): Promise<{ journalId: string }> {
  const journal = await tx.journal.findUnique({ where: { id: journalId } });
  if (!journal || journal.sourceType !== OPENING_SOURCE_TYPE) throw new LedgerError("JOURNAL_NOT_FOUND");
  return reverseJournal(tx, journalId, "Pembatalan saldo awal", new Date(journal.transactionDate));
}

/**
 * Parse manual inputs from form/query entries: fixed rows `amt-<code>` plus free rows `xc-<i>` (code)
 * / `xa-<i>` (amount). Empty amounts are skipped; malformed ones throw INVALID_AMOUNT.
 */
export function parseManualInputs(get: (key: string) => string | null | undefined, codes: string[], freeRows = 3): ManualOpening[] {
  const out: ManualOpening[] = [];
  const add = (accountCode: string, raw: string | null | undefined) => {
    let value = (raw ?? "").trim().replace(/\s/g, "");
    if (!value) return;
    // Indonesian: "." thousands, "," decimal (e.g. 1.500.000,50); plain 1500000.50 also accepted.
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)) value = value.replace(/\./g, "").replace(",", ".");
    else if (/^\d+,\d{1,2}$/.test(value)) value = value.replace(",", ".");
    if (!/^\d{1,15}(\.\d{1,2})?$/.test(value)) throw new LedgerError("OPENING_AMOUNT_FORMAT");
    out.push({ accountCode, amount: new Prisma.Decimal(value) });
  };
  for (const code of codes) {
    if (RESERVED_ACCOUNTS.includes(code)) throw new LedgerError("OPENING_ACCOUNT_RESERVED");
    add(code, get(`amt-${code}`));
  }
  for (let i = 0; i < freeRows; i++) {
    const code = (get(`xc-${i}`) ?? "").trim();
    const amount = get(`xa-${i}`);
    if (!code) {
      if ((amount ?? "").trim()) throw new LedgerError("OPENING_ACCOUNT_INVALID");
      continue;
    }
    if (!/^\d{4}$/.test(code)) throw new LedgerError("OPENING_ACCOUNT_INVALID");
    if (RESERVED_ACCOUNTS.includes(code)) throw new LedgerError("OPENING_ACCOUNT_RESERVED");
    add(code, amount);
  }
  return out;
}
