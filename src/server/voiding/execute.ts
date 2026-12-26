import { Prisma } from "@prisma/client";
import { reverseJournal } from "@/server/ledger/post";
import { checkEligibility } from "./policy";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

export type VoidTargetType = "SIMPANAN" | "KAS_MANUAL" | "BELANJA";
export type VoidReq = { id: string; targetType: VoidTargetType; targetId: string; reason: string };

/** Galat bisnis dengan pesan siap tampil. Membatalkan seluruh transaksi database pemanggil. */
export class VoidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VoidError";
  }
}

/** Catatan penarikan hasil transfer pengajuan: `Penarikan ${requestNumber} · Transfer ...` (lihat backfill). */
const WITHDRAWAL_NOTE = /^Penarikan (\S+) · Transfer /;

export async function findJournalFor(tx: Tx, sourceType: string, sourceId: string): Promise<{ id: string; sourceType: string } | null> {
  return tx.journal.findUnique({ where: { sourceType_sourceId: { sourceType, sourceId } } });
}

/** Ada jurnal SALDO_AWAL yang belum dibalik. */
async function openingJournalActive(tx: Tx): Promise<boolean> {
  const openings: { id: string }[] = await tx.journal.findMany({ where: { sourceType: "SALDO_AWAL" }, select: { id: true } });
  for (const o of openings) {
    const rev = await findJournalFor(tx, "KOREKSI", `rev:${o.id}`);
    if (!rev) return true;
  }
  return false;
}

/** Rekening kas dari satu-satunya akun kas yang dipakai jurnal sumber. */
async function cashAccountFromJournal(tx: Tx, journalId: string): Promise<string> {
  const journal = await tx.journal.findUnique({ where: { id: journalId }, include: { details: true } });
  const codes: string[] = (journal?.details ?? []).map((d: { accountCode: string }) => d.accountCode);
  const accounts: { id: string }[] = await tx.cashAccount.findMany({ where: { accountCode: { in: codes } } });
  if (accounts.length !== 1) throw new VoidError("Rekening kas transaksi ini tidak dapat ditentukan. Hubungi administrator.");
  return accounts[0].id;
}

/** Ubah saldo kas secara atomik; keluar hanya bila saldo cukup. */
async function moveCash(tx: Tx, accountId: string, amount: Prisma.Decimal, direction: "IN" | "OUT") {
  const moved = await tx.cashAccount.updateMany({
    where: direction === "OUT" ? { id: accountId, balance: { gte: amount } } : { id: accountId },
    data: { balance: { [direction === "IN" ? "increment" : "decrement"]: amount } },
  });
  if (moved.count === 0) throw new VoidError("Saldo kas tidak cukup untuk membatalkan transaksi ini.");
}

async function compensateCash(
  tx: Tx,
  p: { reference: string; accountId: string; type: "INFLOW" | "OUTFLOW"; amount: Prisma.Decimal; description: string; note: string },
) {
  await moveCash(tx, p.accountId, p.amount, p.type === "INFLOW" ? "IN" : "OUT");
  await tx.cashTransaction.create({
    data: {
      reference: p.reference,
      accountId: p.accountId,
      type: p.type,
      amount: p.amount,
      transactionDate: new Date(),
      description: p.description,
      note: p.note,
    },
  });
}

const dec = (v: unknown) => new Prisma.Decimal(v as Prisma.Decimal.Value);

async function voidSavings(tx: Tx, req: VoidReq, actorId: string) {
  const s = await tx.savingsTransaction.findUnique({ where: { id: req.targetId } });
  if (!s) throw new VoidError("Transaksi simpanan tidak ditemukan.");
  const journal = await findJournalFor(tx, "SIMPANAN", s.id);
  const cashRow = await tx.cashTransaction.findUnique({ where: { reference: `KAS-${s.receiptNumber}` } });
  const migrated = /^(SLD|WJB)-/.test(s.receiptNumber);
  const migratedNoCash = !journal && !cashRow && migrated;
  const verdict = checkEligibility({
    targetType: "SIMPANAN",
    alreadyVoided: !!s.voidedAt,
    hasPending: false,
    receiptNumber: s.receiptNumber,
    isMigratedNoCash: migratedNoCash,
    openingJournalActive: migratedNoCash ? await openingJournalActive(tx) : false,
    linkedWithdrawalRequest: s.transactionType === "PENARIKAN" && WITHDRAWAL_NOTE.test(s.note ?? ""),
    journalSourceType: journal?.sourceType ?? null,
  });
  if (!verdict.ok) throw new VoidError(verdict.message);
  if (!journal && !migratedNoCash)
    throw new VoidError("Jurnal transaksi ini belum ada. Jalankan backfill ledger lebih dulu, lalu ajukan lagi.");

  const voidedPeriod = s.periodKey ? `${s.periodKey}~V${req.id.slice(-7)}` : null;
  const claimed = await tx.savingsTransaction.updateMany({
    where: { id: s.id, voidedAt: null },
    data: { voidedAt: new Date(), voidedById: actorId, voidRequestId: req.id, periodKey: voidedPeriod },
  });
  if (claimed.count === 0) throw new VoidError("Transaksi ini sudah dibatalkan.");

  if (journal) {
    const accountId = cashRow?.accountId ?? (await cashAccountFromJournal(tx, journal.id));
    const incoming = s.transactionType === "SETORAN";
    await compensateCash(tx, {
      reference: `KAS-VOID-${s.receiptNumber}`,
      accountId,
      type: incoming ? "OUTFLOW" : "INFLOW",
      amount: dec(s.amount),
      description: `${incoming ? "Penarikan" : "Setoran"} Simpanan ${s.savingsType} (pembatalan ${s.receiptNumber})`,
      note: req.reason,
    });
    await reverseJournal(tx, journal.id, `Pembatalan ${s.receiptNumber}: ${req.reason}`, new Date());
  }
  return { snapshot: { receiptNumber: s.receiptNumber, periodKey: s.periodKey, amount: String(s.amount) } };
}

async function voidManualCash(tx: Tx, req: VoidReq) {
  const c = await tx.cashTransaction.findUnique({ where: { id: req.targetId } });
  if (!c) throw new VoidError("Transaksi kas tidak ditemukan.");
  if (c.reference.startsWith("KAS-VOID-")) throw new VoidError("Ini sudah merupakan transaksi pembatalan.");
  const journal = await findJournalFor(tx, "KAS_MANUAL", c.id);
  if (!journal) throw new VoidError("Hanya kas manual yang sudah berjurnal yang dapat dibatalkan.");
  const already = await tx.cashTransaction.findUnique({ where: { reference: `KAS-VOID-${c.reference}` } });
  const verdict = checkEligibility({ targetType: "KAS_MANUAL", alreadyVoided: !!already, hasPending: false, journalSourceType: journal.sourceType });
  if (!verdict.ok) throw new VoidError(verdict.message);
  const incoming = c.type === "INFLOW";
  await compensateCash(tx, {
    reference: `KAS-VOID-${c.reference}`,
    accountId: c.accountId,
    type: incoming ? "OUTFLOW" : "INFLOW",
    amount: dec(c.amount),
    description: `Pembatalan kas manual ${c.reference}`,
    note: req.reason,
  });
  await reverseJournal(tx, journal.id, `Pembatalan ${c.reference}: ${req.reason}`, new Date());
  return { snapshot: { reference: c.reference, type: c.type, amount: String(c.amount) } };
}

async function voidExpense(tx: Tx, req: VoidReq, actorId: string) {
  const e = await tx.operationalExpense.findUnique({ where: { id: req.targetId } });
  if (!e) throw new VoidError("Belanja operasional tidak ditemukan.");
  const journal = await findJournalFor(tx, "BELANJA", e.id);
  const verdict = checkEligibility({ targetType: "BELANJA", alreadyVoided: !!e.voidedAt, hasPending: false, journalSourceType: journal?.sourceType ?? null });
  if (!verdict.ok) throw new VoidError(verdict.message);
  if (!journal) throw new VoidError("Jurnal belanja ini belum ada. Jalankan backfill ledger lebih dulu, lalu ajukan lagi.");
  const claimed = await tx.operationalExpense.updateMany({
    where: { id: e.id, voidedAt: null },
    data: { voidedAt: new Date(), voidedById: actorId, voidRequestId: req.id },
  });
  if (claimed.count === 0) throw new VoidError("Belanja ini sudah dibatalkan.");
  await compensateCash(tx, {
    reference: `KAS-VOID-${e.expenseNumber}`,
    accountId: e.accountId,
    type: "INFLOW",
    amount: dec(e.amount),
    description: `Pembatalan belanja ${e.expenseNumber}`,
    note: req.reason,
  });
  await reverseJournal(tx, journal.id, `Pembatalan ${e.expenseNumber}: ${req.reason}`, new Date());
  return { snapshot: { expenseNumber: e.expenseNumber, amount: String(e.amount) } };
}

/** Membatalkan satu transaksi. Harus dipanggil di dalam $transaction pemanggil. */
export async function voidTarget(tx: Tx, req: VoidReq, actorId: string): Promise<{ snapshot: unknown }> {
  if (req.targetType === "SIMPANAN") return voidSavings(tx, req, actorId);
  if (req.targetType === "KAS_MANUAL") return voidManualCash(tx, req);
  return voidExpense(tx, req, actorId);
}
