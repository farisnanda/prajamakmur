import { Prisma } from "@prisma/client";
import type { CashFlowCategory, EventType, PostingRuleDef } from "./defaults";
import { LedgerError, ledgerMessageByCode } from "./errors";

type Decimal = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);

export type JournalLineInput = {
  accountCode: string;
  debit: Decimal;
  credit: Decimal;
  cashFlowCategory: CashFlowCategory | null;
};

export type PostAmounts = { total: Decimal; pokok?: Decimal; bunga?: Decimal };

export type PostInput = {
  eventType: EventType;
  sourceType: string;
  sourceId: string;
  date: Date;
  description: string;
  cashAccountId: string;
  amounts: PostAmounts;
};

export type CorrectionInput = {
  sourceId: string;
  date: Date;
  description: string;
  cashAccountId: string;
  deltas: { kas: Decimal; pokok: Decimal; bunga: Decimal };
};

type PostResult = { journalId: string } | { skipped: true };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

function assertBalanced(lines: JournalLineInput[]) {
  const debit = lines.reduce((s, l) => s.plus(l.debit), ZERO);
  const credit = lines.reduce((s, l) => s.plus(l.credit), ZERO);
  if (!debit.equals(credit)) throw new LedgerError("UNBALANCED");
}

/** Pure: no DB access. */
export function buildLines(rule: PostingRuleDef, amounts: PostAmounts, cashAccountCode: string): JournalLineInput[] {
  const { total, pokok, bunga } = amounts;
  if (total.isNegative() || pokok?.isNegative() || bunga?.isNegative()) throw new LedgerError("INVALID_AMOUNT");
  if (pokok && bunga && !pokok.plus(bunga).equals(total)) throw new LedgerError("AMOUNT_MISMATCH");
  const value = { total, pokok: pokok ?? ZERO, bunga: bunga ?? ZERO };
  const lines: JournalLineInput[] = [];
  for (const l of rule.lines) {
    const amount = value[l.amountKey];
    if (amount.equals(0)) continue;
    const isCash = l.account === "KAS";
    lines.push({
      accountCode: isCash ? cashAccountCode : l.account,
      debit: l.side === "DEBIT" ? amount : ZERO,
      credit: l.side === "CREDIT" ? amount : ZERO,
      cashFlowCategory: isCash ? rule.cashFlowCategory : null,
    });
  }
  if (lines.length === 0) throw new LedgerError("INVALID_AMOUNT");
  assertBalanced(lines);
  return lines;
}

async function loadRule(tx: Tx, eventType: string) {
  const row = await tx.postingRule.findUnique({ where: { eventType } });
  if (!row) throw new LedgerError("RULE_MISSING");
  const rule: PostingRuleDef = {
    eventType: row.eventType,
    cashFlowCategory: row.cashFlowCategory ?? null,
    lines: row.lines as PostingRuleDef["lines"],
  };
  return { rule, version: row.version as number };
}

async function loadCashCode(tx: Tx, cashAccountId: string): Promise<string> {
  const cash = await tx.cashAccount.findUnique({ where: { id: cashAccountId } });
  if (!cash || !cash.accountCode) throw new LedgerError("CASH_MAPPING_MISSING");
  return cash.accountCode as string;
}

export async function assertAccountsActive(tx: Tx, codes: string[]) {
  const unique = [...new Set(codes)];
  const accounts: { code: string; isActive: boolean }[] = await tx.account.findMany({
    where: { code: { in: unique } },
  });
  const active = new Set(accounts.filter((a) => a.isActive).map((a) => a.code));
  if (unique.some((c) => !active.has(c))) throw new LedgerError("ACCOUNT_INACTIVE");
}

export async function createJournal(
  tx: Tx,
  data: {
    sourceType: string;
    sourceId: string;
    date: Date;
    referenceNo: string;
    description: string;
    ruleVersion: number;
    lines: JournalLineInput[];
  },
): Promise<{ journalId: string }> {
  let journal;
  try {
    journal = await tx.journal.create({
      data: {
        transactionDate: data.date,
        referenceNo: data.referenceNo,
        description: data.description,
        sourceType: data.sourceType,
        sourceId: data.sourceId,
        ruleVersion: data.ruleVersion,
        details: { create: data.lines },
      },
    });
  } catch (error) {
    // Postgres tx is aborted after a unique violation, so we cannot "skip": fail the whole tx.
    if ((error as { code?: string } | null)?.code === "P2002") throw new LedgerError("DUPLICATE");
    throw error;
  }
  return { journalId: journal.id as string };
}

export async function postJournal(tx: Tx, input: PostInput): Promise<PostResult> {
  const existing = await tx.journal.findUnique({
    where: { sourceType_sourceId: { sourceType: input.sourceType, sourceId: input.sourceId } },
  });
  if (existing) return { skipped: true };

  const { rule, version } = await loadRule(tx, input.eventType);
  const cashCode = await loadCashCode(tx, input.cashAccountId);
  const lines = buildLines(rule, input.amounts, cashCode);
  await assertAccountsActive(tx, lines.map((l) => l.accountCode));

  return createJournal(tx, {
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    date: input.date,
    referenceNo: `JR-${input.sourceType}-${input.sourceId}`,
    description: input.description,
    ruleVersion: version,
    lines,
  });
}

export async function postCorrection(tx: Tx, input: CorrectionInput): Promise<PostResult> {
  const { kas, pokok, bunga } = input.deltas;
  if (kas.equals(0) && pokok.equals(0) && bunga.equals(0)) return { skipped: true };

  const sourceType = "KOREKSI";
  const existing = await tx.journal.findUnique({
    where: { sourceType_sourceId: { sourceType, sourceId: input.sourceId } },
  });
  if (existing) return { skipped: true };

  const { rule, version } = await loadRule(tx, "ANGSURAN");
  const cashCode = await loadCashCode(tx, input.cashAccountId);
  const accountFor = (key: "pokok" | "bunga") => {
    const line = rule.lines.find((l) => l.amountKey === key);
    if (!line) throw new LedgerError("RULE_MISSING");
    return line.account;
  };

  const lines: JournalLineInput[] = [];
  const add = (code: string, delta: Decimal, creditWhenPositive: boolean, category: CashFlowCategory | null) => {
    if (delta.equals(0)) return;
    const abs = delta.abs();
    const credit = creditWhenPositive === delta.greaterThan(0);
    lines.push({
      accountCode: code,
      debit: credit ? ZERO : abs,
      credit: credit ? abs : ZERO,
      cashFlowCategory: category,
    });
  };
  add(cashCode, kas, false, rule.cashFlowCategory);
  add(accountFor("pokok"), pokok, true, null);
  add(accountFor("bunga"), bunga, true, null);

  assertBalanced(lines);
  await assertAccountsActive(tx, lines.map((l) => l.accountCode));

  return createJournal(tx, {
    sourceType,
    sourceId: input.sourceId,
    date: input.date,
    referenceNo: `JR-${sourceType}-${input.sourceId}`,
    description: input.description,
    ruleVersion: version,
    lines,
  });
}

export async function reverseJournal(tx: Tx, journalId: string, reason: string, date?: Date): Promise<{ journalId: string }> {
  const original = await tx.journal.findUnique({ where: { id: journalId }, include: { details: true } });
  if (!original) throw new LedgerError("JOURNAL_NOT_FOUND");
  const lines: JournalLineInput[] = (original.details as JournalLineInput[]).map((d) => ({
    accountCode: d.accountCode,
    debit: new Prisma.Decimal(d.credit),
    credit: new Prisma.Decimal(d.debit),
    cashFlowCategory: d.cashFlowCategory ?? null,
  }));
  assertBalanced(lines);
  const sourceId = `rev:${journalId}`;
  return createJournal(tx, {
    sourceType: "KOREKSI",
    sourceId,
    date: date ?? new Date(),
    referenceNo: `JR-KOREKSI-${sourceId}`,
    description: reason,
    ruleVersion: original.ruleVersion as number,
    lines,
  });
}

export function ledgerMessage(error: unknown): string | null {
  if (!(error instanceof LedgerError)) return null;
  return ledgerMessageByCode(error.code) ?? "Terjadi kesalahan pada pencatatan jurnal.";
}
