import { Prisma } from "@prisma/client";
import type { CashFlowCategory, PostingRuleDef } from "./defaults";
import { LedgerError } from "./errors";
import {
  expensePostInput,
  loanDisbursementPostInput,
  loanPaymentPostInput,
  manualCashPostInput,
  savingsEventType,
  savingsPostInput,
} from "./events";
import { isMigratedPokok } from "./migratedPokok";
import { buildLines, postJournal, type PostInput } from "./post";

/*
 * Backfill planner: derives ledger journals from records that existed before posting went live.
 *
 * "Real" records (money actually moved through a cash account) get a journal built by the SAME
 * pure builders the live flows use (events.ts), so keys (sourceType, sourceId), eventType, date and
 * amounts are identical to what the live flow would have posted. "Migrated" records (Excel data
 * entered without cash) are covered by the Saldo Awal journal and get none. Anything that cannot be
 * linked to its cash row with certainty is reported in `unclassified` and never guessed.
 */

type Decimal = Prisma.Decimal;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export type UnclassifiedKind = "loan" | "loanPayment" | "savings" | "cash" | "rule";
export type Unclassified = { kind: UnclassifiedKind; id: string; reason: string };

export type BackfillPlan = {
  /** Journals to write, ordered by transaction date ascending. Excludes keys that already have a journal. */
  journals: PostInput[];
  /** Records whose (sourceType, sourceId) already has a journal (posted live or by an earlier run). */
  skippedExisting: number;
  /** `cash_accounts.code` of cash accounts used by planned journals that have no `accountCode`. */
  unmappedCash: string[];
  unclassified: Unclassified[];
  /** Sum of `buildLines` over `journals`; equal for a healthy plan. */
  totals: { debit: Decimal; credit: Decimal };
  countsByEvent: Record<string, number>;
  /** Records recognised as migration data (no journal; part of Saldo Awal). */
  migrated: { loans: number; loanPayments: number; savings: number };
};

const DEFAULT_PAGE_SIZE = 1000;
const ZERO = new Prisma.Decimal(0);
const dec = (v: Decimal | number | string) => new Prisma.Decimal(v);

export const EXCEL_LOAN_NOTE_PREFIX = "Dicatat manual dari data Excel";
/** `createCashTransaction`: `KAS-${Date.now()}-${uuid.slice(0, 5).toUpperCase()}` (uuid prefix is hex). */
const MANUAL_CASH_REF = /^KAS-\d{12,}-[0-9A-F]{5}$/;
/** Bulk wajib batch row: `KAS-WAJIB-${period}-${Date.now()}`. */
const BULK_WAJIB_REF = /^KAS-WAJIB-(\d{4}-\d{2})-(\d+)$/;
/** Bulk wajib receipt: `TRX-${Date.now()}-${index}-${uuid6}`. */
const BULK_WAJIB_RECEIPT = /^TRX-(\d+)-\d+-[0-9A-Z]+$/;
/** Transferred withdrawal note: `Penarikan ${requestNumber} · Transfer ${transferReference}`. */
const WITHDRAWAL_NOTE = /^Penarikan (\S+) · Transfer /;
const BULK_WAJIB_COUNT = /\((\d+) anggota\)/;

type CashRow = {
  id: string;
  reference: string;
  accountId: string;
  type: "INFLOW" | "OUTFLOW";
  amount: Decimal;
  transactionDate: Date;
  description: string;
};
type LoanRow = {
  id: string;
  loanNumber: string;
  principalAmount: Decimal;
  status: string;
  disbursedAt: Date | null;
  note: string | null;
};
type PaymentRow = {
  id: string;
  receiptNumber: string;
  loanId: string;
  amount: Decimal;
  principalComponent: Decimal;
  interestComponent: Decimal;
  paymentDate: Date;
};
type SavingRow = {
  id: string;
  receiptNumber: string;
  memberId: string;
  member?: { name: string } | null;
  savingsType: "POKOK" | "WAJIB" | "SUKARELA";
  transactionType: "SETORAN" | "PENARIKAN";
  amount: Decimal;
  transactionDate: Date;
  periodKey: string | null;
  note: string | null;
  voidedAt?: Date | null;
};
type RequestRow = { id: string; requestNumber: string; memberId: string; amount: Decimal; status: string };
type ExpenseRow = {
  id: string;
  expenseNumber: string;
  category: Parameters<typeof expensePostInput>[0]["category"];
  accountId: string;
  amount: Decimal;
  transactionDate: Date;
  description: string;
};

/** Read a whole table in id-ordered pages (take + cursor) instead of one unbounded findMany. */
export async function readAll<T extends { id: string }>(model: Db, select: object, pageSize: number, where?: object): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page: T[] = await model.findMany({
      select,
      ...(where ? { where } : {}),
      orderBy: { id: "asc" },
      take: pageSize,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    out.push(...page);
    if (page.length < pageSize) return out;
    cursor = page[page.length - 1].id;
  }
}

const sourceKind: Record<string, string> = { loan: "PINJAMAN", loanPayment: "ANGSURAN", savings: "SIMPANAN" };
const keyOf = (sourceType: string, sourceId: string) => `${sourceType}\u0000${sourceId}`;

/** READ-ONLY: classify every historical record and build the journals the backfill would write. */
export async function planBackfill(db: Db, opts: { pageSize?: number } = {}): Promise<BackfillPlan> {
  const pageSize = opts.pageSize ?? DEFAULT_PAGE_SIZE;
  const [cashAccounts, cash, loans, payments, savings, requests, expenses, existing, rules] = await Promise.all([
    readAll<{ id: string; code: string; accountCode: string | null }>(
      db.cashAccount,
      { id: true, code: true, accountCode: true },
      pageSize,
    ),
    readAll<CashRow>(
      db.cashTransaction,
      { id: true, reference: true, accountId: true, type: true, amount: true, transactionDate: true, description: true },
      pageSize,
    ),
    readAll<LoanRow>(
      db.loan,
      { id: true, loanNumber: true, principalAmount: true, status: true, disbursedAt: true, note: true },
      pageSize,
    ),
    readAll<PaymentRow>(
      db.loanPayment,
      {
        id: true,
        receiptNumber: true,
        loanId: true,
        amount: true,
        principalComponent: true,
        interestComponent: true,
        paymentDate: true,
      },
      pageSize,
    ),
    readAll<SavingRow>(
      db.savingsTransaction,
      {
        id: true,
        receiptNumber: true,
        memberId: true,
        member: { select: { name: true } },
        savingsType: true,
        transactionType: true,
        amount: true,
        transactionDate: true,
        periodKey: true,
        note: true,
        voidedAt: true,
      },
      pageSize,
    ),
    readAll<RequestRow>(
      db.savingsWithdrawalRequest,
      { id: true, requestNumber: true, memberId: true, amount: true, status: true },
      pageSize,
    ),
    readAll<ExpenseRow>(
      db.operationalExpense,
      { id: true, expenseNumber: true, category: true, accountId: true, amount: true, transactionDate: true, description: true },
      pageSize,
    ),
    readAll<{ id: string; sourceType: string; sourceId: string | null }>(
      db.journal,
      { id: true, sourceType: true, sourceId: true },
      pageSize,
    ),
    readAll<{ id: string; eventType: string; cashFlowCategory: CashFlowCategory | null; lines: unknown }>(
      db.postingRule,
      { id: true, eventType: true, cashFlowCategory: true, lines: true },
      pageSize,
    ),
  ]);

  const cashByRef = new Map(cash.map((row) => [row.reference, row]));
  const existingKeys = new Set(existing.filter((j) => j.sourceId != null).map((j) => keyOf(j.sourceType, j.sourceId!)));
  const claimed = new Set<string>(); // cash row ids explained by a source record
  const candidates: PostInput[] = [];
  const unclassified: Unclassified[] = [];
  const migrated = { loans: 0, loanPayments: 0, savings: 0 };
  const flag = (kind: UnclassifiedKind, id: string, reason: string) => unclassified.push({ kind, id, reason });
  const claim = (row: CashRow | undefined) => {
    if (row) claimed.add(row.id);
    return row;
  };

  // ---- Pinjaman (pencairan) ----
  const loansWithMigPayments = new Set(payments.filter((p) => p.receiptNumber.startsWith("MIG-")).map((p) => p.loanId));
  for (const loan of loans) {
    const row = claim(cashByRef.get(`KAS-PENCAIRAN-${loan.loanNumber}`));
    if (row) {
      if (!loan.disbursedAt) flag("loan", loan.id, "baris kas pencairan ada tetapi tanggal pencairan kosong");
      else if (row.type !== "OUTFLOW" || !dec(row.amount).equals(dec(loan.principalAmount)))
        flag("loan", loan.id, `baris kas pencairan (${row.type} ${row.amount}) tidak sama dengan pokok pinjaman ${loan.principalAmount}`);
      else
        candidates.push(
          loanDisbursementPostInput(
            { id: loan.id, loanNumber: loan.loanNumber, principalAmount: loan.principalAmount, disbursedAt: loan.disbursedAt },
            row.accountId,
          ),
        );
      continue;
    }
    const moneyMoved = loan.disbursedAt != null || loan.status === "ACTIVE" || loan.status === "LUNAS";
    if (!moneyMoved) continue;
    if (loansWithMigPayments.has(loan.id) || loan.note?.startsWith(EXCEL_LOAN_NOTE_PREFIX)) migrated.loans++;
    else flag("loan", loan.id, "pinjaman tanpa baris kas pencairan dan bukan migrasi");
  }

  // ---- Angsuran ----
  for (const p of payments) {
    if (p.receiptNumber.startsWith("MIG-")) {
      migrated.loanPayments++;
      continue;
    }
    const pokokRow = claim(cashByRef.get(`KAS-POKOK-${p.receiptNumber}`));
    const bungaRow = claim(cashByRef.get(`KAS-BUNGA-${p.receiptNumber}`));
    // Format lama (sebelum kas dipisah pokok/bunga): satu baris `KAS-${receipt}` sebesar total angsuran.
    const legacyRow = claim(cashByRef.get(`KAS-${p.receiptNumber}`));
    if (pokokRow || bungaRow) {
      const rows = [pokokRow, bungaRow].filter((r): r is CashRow => !!r);
      const accounts = new Set(rows.map((r) => r.accountId));
      const matches = (row: CashRow | undefined, component: Decimal) =>
        row ? row.type === "INFLOW" && dec(row.amount).equals(dec(component)) : dec(component).equals(0);
      if (legacyRow) flag("loanPayment", p.id, "angsuran punya baris kas format lama dan baru sekaligus");
      else if (accounts.size !== 1) flag("loanPayment", p.id, "baris kas pokok dan bunga berada di rekening berbeda");
      else if (!matches(pokokRow, p.principalComponent) || !matches(bungaRow, p.interestComponent))
        flag("loanPayment", p.id, "baris kas pokok/bunga tidak sama dengan komponen angsuran tersimpan");
      else candidates.push(loanPaymentPostInput(p, rows[0].accountId));
    } else if (legacyRow) {
      // Not journaled: applyRebalance only syncs KAS-POKOK/KAS-BUNGA rows and skips payments without
      // them, so a journal built here could never be corrected by a later rebalance (ledger drift).
      flag(
        "loanPayment",
        p.id,
        `angsuran hanya punya baris kas format lama ${legacyRow.reference}; tidak dijurnal otomatis (rebalance tidak dapat mengoreksinya)`,
      );
    } else {
      flag("loanPayment", p.id, "angsuran bukan MIG- tanpa baris kas KAS-POKOK/KAS-BUNGA");
    }
  }

  // ---- Simpanan ----
  const requestByNumber = new Map(requests.map((r) => [r.requestNumber, r]));
  const requestUse = new Map<string, number>();
  for (const s of savings) {
    const m = s.transactionType === "PENARIKAN" ? WITHDRAWAL_NOTE.exec(s.note ?? "") : null;
    if (m) requestUse.set(m[1], (requestUse.get(m[1]) ?? 0) + 1);
  }
  const savingInput = (s: SavingRow, cashAccountId: string) =>
    savingsPostInput(
      {
        id: s.id,
        memberName: s.member?.name ?? "",
        savingsType: s.savingsType,
        transactionType: s.transactionType,
        amount: s.amount,
        transactionDate: s.transactionDate,
      },
      cashAccountId,
    );
  const bulkCandidates: { saving: SavingRow; ms: number }[] = [];

  for (const s of savings) {
    const direct = claim(cashByRef.get(`KAS-${s.receiptNumber}`));
    if (s.receiptNumber.startsWith("SLD-") || s.receiptNumber.startsWith("WJB-")) {
      if (direct) flag("savings", s.id, "simpanan migrasi (SLD-/WJB-) ternyata punya baris kas");
      else if (!s.voidedAt) migrated.savings++; // simpanan migrasi yang dibatalkan tidak masuk Saldo Awal
      continue;
    }
    if (!s.receiptNumber.startsWith("TRX-")) {
      flag("savings", s.id, `awalan nomor bukti simpanan tidak dikenal: ${s.receiptNumber}`);
      continue;
    }
    // Pokok lama (belum berjurnal) tercakup Saldo Awal, bukan jurnal kas baru.
    if (isMigratedPokok(s, !!direct, existingKeys.has(keyOf("SIMPANAN", s.id)))) {
      migrated.savings++;
      continue;
    }
    try {
      savingsEventType(s.savingsType, s.transactionType);
    } catch {
      flag("savings", s.id, `kombinasi ${s.transactionType} ${s.savingsType} tidak punya aturan posting`);
      continue;
    }
    const expectedType = s.transactionType === "SETORAN" ? "INFLOW" : "OUTFLOW";
    if (direct) {
      if (direct.type === expectedType && dec(direct.amount).equals(dec(s.amount))) candidates.push(savingInput(s, direct.accountId));
      else flag("savings", s.id, `baris kas ${direct.reference} (${direct.type} ${direct.amount}) tidak cocok dengan simpanan`);
      continue;
    }
    if (s.transactionType === "PENARIKAN") {
      const m = WITHDRAWAL_NOTE.exec(s.note ?? "");
      if (!m) {
        flag("savings", s.id, "penarikan tanpa baris kas dan tanpa nomor pengajuan pada catatan");
        continue;
      }
      const requestNumber = m[1];
      const request = requestByNumber.get(requestNumber);
      const row = claim(cashByRef.get(`KAS-${requestNumber}`));
      if ((requestUse.get(requestNumber) ?? 0) > 1) flag("savings", s.id, `pengajuan ${requestNumber} dirujuk lebih dari satu penarikan`);
      else if (!request) flag("savings", s.id, `pengajuan ${requestNumber} tidak ditemukan`);
      else if (request.status !== "TRANSFERRED" || request.memberId !== s.memberId || !dec(request.amount).equals(dec(s.amount)))
        flag("savings", s.id, `pengajuan ${requestNumber} tidak cocok (status/anggota/nominal)`);
      else if (!row) flag("savings", s.id, `penarikan ${requestNumber} tanpa baris kas KAS-${requestNumber}`);
      else if (row.type !== "OUTFLOW" || !dec(row.amount).equals(dec(s.amount)))
        flag("savings", s.id, `baris kas ${row.reference} (${row.type} ${row.amount}) tidak cocok dengan penarikan`);
      else candidates.push(savingInput(s, row.accountId));
      continue;
    }
    const bulk = s.savingsType === "WAJIB" ? BULK_WAJIB_RECEIPT.exec(s.receiptNumber) : null;
    if (bulk && s.periodKey) {
      bulkCandidates.push({ saving: s, ms: Number(bulk[1]) });
      continue;
    }
    flag("savings", s.id, "simpanan TRX- tanpa baris kas yang cocok");
  }

  // Bulk wajib: one batch row `KAS-WAJIB-<period>-<ms>` for many receipts. Link a receipt to the
  // batch with the same period and exact transactionDate whose timestamp is the first at or after
  // the receipt's (receipts are numbered before batchRef in the same request), then require the
  // batch's member count and total to match exactly. Any mismatch → whole batch unclassified.
  const groupKey = (period: string, date: Date) => `${period}|${new Date(date).getTime()}`;
  const batchesByGroup = new Map<string, { row: CashRow; ms: number; savings: SavingRow[] }[]>();
  for (const row of cash) {
    const m = BULK_WAJIB_REF.exec(row.reference);
    if (!m) continue;
    const list = batchesByGroup.get(groupKey(m[1], row.transactionDate)) ?? [];
    list.push({ row, ms: Number(m[2]), savings: [] });
    batchesByGroup.set(groupKey(m[1], row.transactionDate), list);
  }
  for (const list of batchesByGroup.values()) list.sort((a, b) => a.ms - b.ms);
  for (const { saving, ms } of bulkCandidates) {
    const batch = batchesByGroup.get(groupKey(saving.periodKey!, saving.transactionDate))?.find((b) => b.ms >= ms);
    if (batch) batch.savings.push(saving);
    else flag("savings", saving.id, "setoran wajib massal tanpa baris kas batch KAS-WAJIB-… yang cocok");
  }
  for (const list of batchesByGroup.values()) {
    for (const batch of list) {
      if (!batch.savings.length) continue; // left unclaimed → reported as orphan cash below
      claim(batch.row);
      const total = batch.savings.reduce((sum, s) => sum.plus(dec(s.amount)), ZERO);
      const count = BULK_WAJIB_COUNT.exec(batch.row.description);
      const ok =
        batch.row.type === "INFLOW" &&
        total.equals(dec(batch.row.amount)) &&
        count != null &&
        Number(count[1]) === batch.savings.length;
      if (ok) {
        for (const s of batch.savings) candidates.push(savingInput(s, batch.row.accountId));
      } else {
        const reason = `batch ${batch.row.reference} tidak cocok (${batch.savings.length} setoran, total ${total} vs ${batch.row.amount})`;
        flag("cash", batch.row.id, reason);
        for (const s of batch.savings) flag("savings", s.id, reason);
      }
    }
  }

  // ---- Belanja operasional (selalu nyata) ----
  for (const e of expenses) {
    claim(cashByRef.get(`KAS-${e.expenseNumber}`)); // mirror row, not manual cash
    candidates.push(expensePostInput(e, e.accountId));
  }

  // ---- Kas manual: rows not explained by any flow above ----
  for (const row of cash) {
    if (claimed.has(row.id)) continue;
    if (row.reference.startsWith("KAS-VOID-")) continue; // kas lawan pembatalan: jurnalnya jurnal pembalik, bukan kas manual
    if (MANUAL_CASH_REF.test(row.reference)) {
      candidates.push(
        manualCashPostInput(
          { id: row.id, type: row.type, amount: row.amount, transactionDate: row.transactionDate, description: row.description },
          row.accountId,
        ),
      );
      continue;
    }
    const ref = row.reference;
    const reason = ref.startsWith("KAS-ANGSURAN-")
      ? "baris kas angsuran gabungan format lama; tidak dipetakan otomatis ke angsuran"
      : /^KAS-(PENCAIRAN|POKOK|BUNGA|WAJIB|BO|TRX|PS|ANG)-/.test(ref)
        ? "baris kas alur yang dikenal tetapi tanpa sumber yang cocok"
        : "referensi kas tidak dikenal";
    flag("cash", row.id, `${reason}: ${ref}`);
  }

  // ---- Existing journals: never re-plan, and an unclassified record already journaled needs nothing ----
  let skippedExisting = 0;
  const pending = candidates.filter((c) => {
    if (!existingKeys.has(keyOf(c.sourceType, c.sourceId))) return true;
    skippedExisting++;
    return false;
  });
  const open = unclassified.filter((u) => {
    const st = sourceKind[u.kind];
    if (!st || !existingKeys.has(keyOf(st, u.id))) return true;
    skippedExisting++;
    return false;
  });

  // ---- Rules, cash mapping, totals ----
  const ruleByEvent = new Map<string, PostingRuleDef>(
    rules.map((r) => [
      r.eventType,
      { eventType: r.eventType as PostingRuleDef["eventType"], cashFlowCategory: r.cashFlowCategory ?? null, lines: r.lines as PostingRuleDef["lines"] },
    ]),
  );
  const cashAccountById = new Map(cashAccounts.map((a) => [a.id, a]));
  const unmapped = new Set<string>();
  const journals: PostInput[] = [];
  let debit = ZERO;
  let credit = ZERO;
  const countsByEvent: Record<string, number> = {};
  pending.sort(
    (a, b) =>
      a.date.getTime() - b.date.getTime() ||
      a.sourceType.localeCompare(b.sourceType) ||
      (a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0),
  );
  for (const input of pending) {
    const id = `${input.sourceType}:${input.sourceId}`;
    const rule = ruleByEvent.get(input.eventType);
    if (!rule) {
      open.push({ kind: "rule", id, reason: `aturan posting ${input.eventType} belum ada` });
      continue;
    }
    const account = cashAccountById.get(input.cashAccountId);
    if (!account) {
      open.push({ kind: "rule", id, reason: `rekening kas ${input.cashAccountId} tidak ditemukan` });
      continue;
    }
    if (!account.accountCode) unmapped.add(account.code);
    let lines;
    try {
      lines = buildLines(rule, input.amounts, account.accountCode ?? `?${account.code}`);
    } catch (error) {
      if (!(error instanceof LedgerError)) throw error;
      open.push({ kind: "rule", id, reason: `jurnal tidak dapat dibentuk: ${error.code}` });
      continue;
    }
    for (const line of lines) {
      debit = debit.plus(line.debit);
      credit = credit.plus(line.credit);
    }
    countsByEvent[input.eventType] = (countsByEvent[input.eventType] ?? 0) + 1;
    journals.push(input);
  }

  return {
    journals,
    skippedExisting,
    unmappedCash: [...unmapped].sort(),
    unclassified: open,
    totals: { debit, credit },
    countsByEvent,
    migrated,
  };
}

/**
 * Write a plan with `postJournal` (idempotent on sourceType+sourceId, so re-running or resuming
 * after an interruption never duplicates). Given a PrismaClient, each batch runs in its own
 * transaction; given a transaction client, everything runs inside it.
 * Refuses plans with unmapped cash accounts, unbalanced totals, or (unless allowed) unclassified items.
 */
export async function applyBackfill(
  db: Db,
  plan: BackfillPlan,
  opts: { batchSize?: number; allowUnclassified?: boolean } = {},
): Promise<{ written: number; skipped: number }> {
  if (plan.unmappedCash.length)
    throw new LedgerError("CASH_MAPPING_MISSING", `Rekening kas belum dipetakan: ${plan.unmappedCash.join(", ")}`);
  if (!plan.totals.debit.equals(plan.totals.credit)) throw new LedgerError("UNBALANCED");
  if (plan.unclassified.length && !opts.allowUnclassified)
    throw new LedgerError(
      "BACKFILL_UNCLASSIFIED",
      `${plan.unclassified.length} transaksi tidak terklasifikasi; periksa sebelum menulis jurnal.`,
    );

  const batchSize = Math.max(1, opts.batchSize ?? 200);
  const run =
    typeof db.$transaction === "function"
      ? <T>(fn: (tx: Db) => Promise<T>) => db.$transaction(fn, { timeout: 120_000, maxWait: 10_000 }) as Promise<T>
      : <T>(fn: (tx: Db) => Promise<T>) => fn(db);

  let written = 0;
  let skipped = 0;
  for (let i = 0; i < plan.journals.length; i += batchSize) {
    const batch = plan.journals.slice(i, i + batchSize);
    const result = await run(async (tx) => {
      let w = 0;
      let s = 0;
      for (const input of batch) {
        const r = await postJournal(tx, input);
        if ("skipped" in r) s++;
        else w++;
      }
      return { w, s };
    });
    written += result.w;
    skipped += result.s;
  }
  return { written, skipped };
}
