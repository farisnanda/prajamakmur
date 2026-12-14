import { VoidError, voidTarget, type VoidTargetType } from "./execute";
import { canDecide, canRequest, checkEligibility, validateReason } from "./policy";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Actor = { id: string; role: string };
type Result = { ok: true } | { ok: false; message: string };

const TARGETS: VoidTargetType[] = ["SIMPANAN", "KAS_MANUAL", "BELANJA"];
export const isTargetType = (v: unknown): v is VoidTargetType => TARGETS.includes(v as VoidTargetType);

/** Pemeriksaan awal agar pengajuan yang pasti ditolak tidak menggantung: transaksi ada, belum batal, boleh dibatalkan. */
async function precheck(db: Db, targetType: VoidTargetType, targetId: string): Promise<string | null> {
  if (targetType === "SIMPANAN") {
    const s = await db.savingsTransaction.findUnique({ where: { id: targetId } });
    if (!s) return "Transaksi simpanan tidak ditemukan.";
    const v = checkEligibility({
      targetType,
      alreadyVoided: !!s.voidedAt,
      hasPending: false,
      receiptNumber: s.receiptNumber,
      linkedWithdrawalRequest: s.transactionType === "PENARIKAN" && /^Penarikan (\S+) · Transfer /.test(s.note ?? ""),
    });
    return v.ok ? null : v.message;
  }
  if (targetType === "BELANJA") {
    const e = await db.operationalExpense.findUnique({ where: { id: targetId } });
    if (!e) return "Belanja operasional tidak ditemukan.";
    return e.voidedAt ? "Transaksi ini sudah dibatalkan." : null;
  }
  const c = await db.cashTransaction.findUnique({ where: { id: targetId } });
  if (!c) return "Transaksi kas tidak ditemukan.";
  if (c.reference.startsWith("KAS-VOID-")) return "Ini sudah merupakan transaksi pembatalan.";
  const done = await db.cashTransaction.findUnique({ where: { reference: `KAS-VOID-${c.reference}` } });
  return done ? "Transaksi ini sudah dibatalkan." : null;
}

export async function createRequest(
  db: Db,
  input: { targetType: VoidTargetType; targetId: string; reason: string },
  actor: Actor,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!canRequest(actor.role)) return { ok: false, message: "Anda tidak berwenang mengajukan pembatalan." };
  const reason = validateReason(input.reason);
  if (!reason.ok) return reason;
  if (!isTargetType(input.targetType) || !input.targetId) return { ok: false, message: "Transaksi tidak valid." };
  const blocked = await precheck(db, input.targetType, input.targetId);
  if (blocked) return { ok: false, message: blocked };
  const pending = await db.voidRequest.findMany({
    where: { targetType: input.targetType, targetId: input.targetId, status: "MENUNGGU" },
  });
  if (pending.length > 0) return { ok: false, message: "Sudah ada pengajuan pembatalan yang menunggu untuk transaksi ini." };
  const created = await db.voidRequest.create({
    data: { targetType: input.targetType, targetId: input.targetId, reason: reason.value, requestedById: actor.id },
  });
  return { ok: true, id: created.id as string };
}

export async function decideRequest(
  db: Db,
  input: { id: string; decision: "SETUJU" | "TOLAK"; note?: string },
  actor: Actor,
): Promise<Result> {
  if (!canDecide(actor.role)) return { ok: false, message: "Anda tidak berwenang memutuskan pembatalan." };
  const note = (input.note ?? "").trim().slice(0, 300) || null;
  try {
    return await db.$transaction(async (tx: Db): Promise<Result> => {
      // Klaim atomik: hanya satu keputusan yang berhasil atas satu pengajuan.
      const claimed = await tx.voidRequest.updateMany({
        where: { id: input.id, status: "MENUNGGU" },
        data: {
          status: input.decision === "SETUJU" ? "DISETUJUI" : "DITOLAK",
          decidedById: actor.id,
          decidedAt: new Date(),
          decisionNote: note,
        },
      });
      if (claimed.count === 0) return { ok: false, message: "Pengajuan ini sudah diputuskan atau tidak ditemukan." };
      if (input.decision === "TOLAK") return { ok: true };
      const req = await tx.voidRequest.findUnique({ where: { id: input.id } });
      const { snapshot } = await voidTarget(
        tx,
        { id: req.id, targetType: req.targetType, targetId: req.targetId, reason: req.reason },
        actor.id,
      );
      await tx.voidRequest.updateMany({ where: { id: input.id }, data: { snapshot } });
      return { ok: true };
    });
  } catch (error) {
    // VoidError membatalkan $transaction: status pengajuan kembali MENUNGGU.
    if (error instanceof VoidError) return { ok: false, message: error.message };
    throw error;
  }
}

/** ID target yang sedang punya pengajuan MENUNGGU (untuk lencana di daftar). */
export async function loadPendingIds(db: Db, targetType: VoidTargetType, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows: { targetId: string }[] = await db.voidRequest.findMany({
    where: { targetType, status: "MENUNGGU", targetId: { in: ids } },
    select: { targetId: true },
  });
  return new Set(rows.map((r) => r.targetId));
}

/** Kas manual yang sudah punya transaksi kas lawan pembatalan (daftar `reference` aslinya). */
export async function loadVoidedCashRefs(db: Db, refs: string[]): Promise<Set<string>> {
  if (refs.length === 0) return new Set();
  const rows: { reference: string }[] = await db.cashTransaction.findMany({
    where: { reference: { in: refs.map((r) => `KAS-VOID-${r}`) } },
    select: { reference: true },
  });
  return new Set(rows.map((r) => r.reference.slice("KAS-VOID-".length)));
}

/** Referensi kas manual buatan aplikasi (lihat MANUAL_CASH_REF di backfill). */
export const isManualCashRef = (reference: string) => /^KAS-\d{12,}-[0-9A-F]{5}$/.test(reference);
