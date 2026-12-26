import type { OperationalExpenseCategory, Prisma, SavingsTransactionType, SavingsType } from "@prisma/client";
import type { EventType } from "./defaults";
import { postJournal, type PostInput } from "./post";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

// Pure builders below are the single source of the (eventType, sourceType, sourceId, date, amounts)
// mapping. Live flows and the backfill both use them, so a live and a backfilled journal for the
// same record always share one (sourceType, sourceId) key.

export type LoanForLedger = {
  id: string;
  loanNumber: string;
  principalAmount: Prisma.Decimal;
  disbursedAt: Date;
};

/** Pure: PENCAIRAN_PINJAMAN input for one disbursed Loan. */
export function loanDisbursementPostInput(loan: LoanForLedger, cashAccountId: string): PostInput {
  return {
    eventType: "PENCAIRAN_PINJAMAN",
    sourceType: "PINJAMAN",
    sourceId: loan.id,
    date: loan.disbursedAt,
    description: `Pencairan pinjaman ${loan.loanNumber}`,
    cashAccountId,
    amounts: { total: loan.principalAmount },
  };
}

/** Post the PENCAIRAN_PINJAMAN journal for one disbursed Loan. Runs inside the caller's transaction. */
export function postLoanDisbursement(tx: Tx, loan: LoanForLedger, cashAccountId: string) {
  return postJournal(tx, loanDisbursementPostInput(loan, cashAccountId));
}

export type LoanPaymentForLedger = {
  id: string;
  receiptNumber: string;
  amount: Prisma.Decimal;
  principalComponent: Prisma.Decimal;
  interestComponent: Prisma.Decimal;
  paymentDate: Date;
};

/** Pure: ANGSURAN input for one LoanPayment, using its stored components. */
export function loanPaymentPostInput(payment: LoanPaymentForLedger, cashAccountId: string): PostInput {
  return {
    eventType: "ANGSURAN",
    sourceType: "ANGSURAN",
    sourceId: payment.id,
    date: payment.paymentDate,
    description: `Angsuran pinjaman ${payment.receiptNumber}`,
    cashAccountId,
    amounts: {
      total: payment.amount,
      pokok: payment.principalComponent,
      bunga: payment.interestComponent,
    },
  };
}

/** Post the ANGSURAN journal for one created LoanPayment. Runs inside the caller's transaction. */
export function postLoanPayment(tx: Tx, payment: LoanPaymentForLedger, cashAccountId: string) {
  return postJournal(tx, loanPaymentPostInput(payment, cashAccountId));
}

/** Pure: which posting rule covers a savings transaction. Unsupported combinations throw. */
export function savingsEventType(type: SavingsType, tx: SavingsTransactionType): EventType {
  if (tx === "SETORAN") {
    if (type === "POKOK") return "SETORAN_POKOK";
    if (type === "WAJIB") return "SETORAN_WAJIB";
    return "SETORAN_SUKARELA";
  }
  if (type === "SUKARELA") return "PENARIKAN_SUKARELA";
  throw new Error(`Penarikan simpanan ${type} tidak didukung.`);
}

export type SavingsForLedger = {
  id: string;
  memberName: string;
  savingsType: SavingsType;
  transactionType: SavingsTransactionType;
  amount: Prisma.Decimal;
  transactionDate: Date;
};

/** Pure: journal input for one SavingsTransaction (deposits and withdrawals share sourceType SIMPANAN). */
export function savingsPostInput(saving: SavingsForLedger, cashAccountId: string): PostInput {
  const incoming = saving.transactionType === "SETORAN";
  return {
    eventType: savingsEventType(saving.savingsType, saving.transactionType),
    sourceType: "SIMPANAN",
    sourceId: saving.id,
    date: saving.transactionDate,
    description: `${incoming ? "Setoran" : "Penarikan"} Simpanan ${saving.savingsType} - ${saving.memberName}`,
    cashAccountId,
    amounts: { total: saving.amount },
  };
}

/** Post the journal for one created SavingsTransaction. Runs inside the caller's transaction. */
export function postSavingsTransaction(tx: Tx, saving: SavingsForLedger, cashAccountId: string) {
  return postJournal(tx, savingsPostInput(saving, cashAccountId));
}

/** Pure: posting rule for an operational expense category. */
export function expenseEventType(category: OperationalExpenseCategory): EventType {
  return `BELANJA_${category}`;
}

export type ExpenseForLedger = {
  id: string;
  category: OperationalExpenseCategory;
  amount: Prisma.Decimal;
  transactionDate: Date;
  description: string;
};

/** Pure: journal input for one OperationalExpense. */
export function expensePostInput(expense: ExpenseForLedger, cashAccountId: string): PostInput {
  return {
    eventType: expenseEventType(expense.category),
    sourceType: "BELANJA",
    sourceId: expense.id,
    date: expense.transactionDate,
    description: expense.description,
    cashAccountId,
    amounts: { total: expense.amount },
  };
}

/** Post the journal for one created OperationalExpense. Runs inside the caller's transaction. */
export function postExpense(tx: Tx, expense: ExpenseForLedger, cashAccountId: string) {
  return postJournal(tx, expensePostInput(expense, cashAccountId));
}

export type ManualCashForLedger = {
  id: string;
  type: "INFLOW" | "OUTFLOW";
  amount: Prisma.Decimal;
  transactionDate: Date;
  description: string;
};

/** Pure: journal input for one manual CashTransaction. */
export function manualCashPostInput(cash: ManualCashForLedger, cashAccountId: string): PostInput {
  return {
    eventType: cash.type === "INFLOW" ? "KAS_MANUAL_MASUK" : "KAS_MANUAL_KELUAR",
    sourceType: "KAS_MANUAL",
    sourceId: cash.id,
    date: cash.transactionDate,
    description: cash.description,
    cashAccountId,
    amounts: { total: cash.amount },
  };
}

/** Post the journal for one manual CashTransaction. Runs inside the caller's transaction. */
export function postManualCash(tx: Tx, cash: ManualCashForLedger, cashAccountId: string) {
  return postJournal(tx, manualCashPostInput(cash, cashAccountId));
}
