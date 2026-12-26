import { Prisma } from "@prisma/client";
import type { PostingRuleDef } from "./defaults";
import { LedgerError } from "./errors";
import { buildLines } from "./post";
import type { BackfillPlan } from "./backfill";

/*
 * Pure logic behind scripts/backfill-ledger.ts (argument parsing, write gate, report text), kept
 * free of I/O so it can be unit tested.
 */

export const BATCH_SIZE = 200;
export const UNCLASSIFIED_PREVIEW = 10;

export type CliOptions = { write: boolean; detail: boolean; help: boolean; accept: string | null };

export function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { write: false, detail: false, help: false, accept: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--terima") {
      const file = argv[++i];
      if (!file || file.startsWith("--")) throw new Error("--terima membutuhkan nama file daftar id yang diterima.");
      opts.accept = file;
    } else if (arg === "--tulis") opts.write = true;
    else if (arg === "--detail") opts.detail = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else throw new Error(`Opsi tidak dikenal: ${arg}. Opsi yang tersedia: --tulis, --detail, --help.`);
  }
  if (opts.accept && !opts.write) throw new Error("--terima hanya boleh dipakai bersama --tulis.");
  return opts;
}

/** Stable id of an unclassified item, as printed by the simulation: `kind:id`. */
export const unclassifiedKey = (u: { kind: string; id: string }) => `${u.kind}:${u.id}`;

/** Parse an acknowledgement file: one `kind:id` per line, `#` comments (full line or trailing) and blank lines ignored. */
export function parseAckFile(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (line) out.push(line);
  }
  return [...new Set(out)];
}

/** Exact-match check: `missing` = unclassified but not acknowledged, `extra` = acknowledged but not unclassified. */
export function ackDiff(plan: BackfillPlan, acknowledged: string[]): { missing: string[]; extra: string[] } {
  const current = new Set(plan.unclassified.map(unclassifiedKey));
  const ack = new Set(acknowledged);
  return {
    missing: [...current].filter((k) => !ack.has(k)).sort(),
    extra: [...ack].filter((k) => !current.has(k)).sort(),
  };
}

export const USAGE = [
  "Backfill jurnal buku besar dari transaksi lama.",
  "",
  "  npx tsx scripts/backfill-ledger.ts            simulasi (bawaan, TIDAK menulis apa pun)",
  "  npx tsx scripts/backfill-ledger.ts --detail   simulasi + daftar lengkap transaksi tidak terklasifikasi",
  "  npx tsx scripts/backfill-ledger.ts --tulis    menulis jurnal (batch 200, idempoten)",
  "  npx tsx scripts/backfill-ledger.ts --tulis --terima <file>",
  "                                                menulis dengan MENERIMA daftar tidak terklasifikasi di <file>",
  "                                                (satu `jenis:id` per baris; harus SAMA PERSIS dengan hasil simulasi)",
  "",
  "PERINGATAN: jalankan hanya saat aplikasi sepi (tidak ada input transaksi).",
].join("\n");

/** Reasons a write must be refused (empty = safe to write). Pure; the caller decides the exit code. */
export function writeRefusals(plan: BackfillPlan, openingActive: boolean, acknowledged: string[] | null = null): string[] {
  const out: string[] = [];
  if (plan.unmappedCash.length) out.push(`rekening kas belum dipetakan ke akun buku besar: ${plan.unmappedCash.join(", ")}`);
  if (!plan.totals.debit.equals(plan.totals.credit))
    out.push(`total debit (${plan.totals.debit}) tidak sama dengan total kredit (${plan.totals.credit})`);
  if (!openingActive) out.push("belum ada jurnal SALDO_AWAL aktif; isi Saldo Awal di Pengaturan > Akuntansi > Saldo Awal terlebih dahulu");
  if (plan.unclassified.length) {
    if (acknowledged === null)
      out.push(
        `${plan.unclassified.length} transaksi tidak terklasifikasi; selesaikan, atau terima eksplisit dengan --terima <file> (jalankan simulasi dengan --detail)`,
      );
    else {
      const { missing, extra } = ackDiff(plan, acknowledged);
      for (const k of missing) out.push(`tidak terklasifikasi tetapi BELUM diterima di file: ${k}`);
      for (const k of extra) out.push(`ada di file tetapi TIDAK (lagi) tidak terklasifikasi: ${k}`);
    }
  } else if (acknowledged && acknowledged.length) {
    for (const k of acknowledged) out.push(`ada di file tetapi TIDAK (lagi) tidak terklasifikasi: ${k}`);
  }
  return out;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Net debit - credit per account code of all planned journals (positive = debit balance). */
export function balancesByAccount(
  plan: BackfillPlan,
  rules: PostingRuleDef[],
  cashAccounts: { id: string; code: string; accountCode: string | null }[],
): Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }> {
  const ruleByEvent = new Map(rules.map((r) => [r.eventType as string, r]));
  const cashById = new Map(cashAccounts.map((a) => [a.id, a]));
  const out = new Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>();
  for (const input of plan.journals) {
    const rule = ruleByEvent.get(input.eventType);
    const cash = cashById.get(input.cashAccountId);
    if (!rule || !cash) continue;
    let lines;
    try {
      lines = buildLines(rule, input.amounts, cash.accountCode ?? `?${cash.code}`);
    } catch (error) {
      if (error instanceof LedgerError) continue;
      throw error;
    }
    for (const l of lines) {
      const cur = out.get(l.accountCode) ?? { debit: new Prisma.Decimal(0), credit: new Prisma.Decimal(0) };
      cur.debit = cur.debit.plus(l.debit);
      cur.credit = cur.credit.plus(l.credit);
      out.set(l.accountCode, cur);
    }
  }
  return out;
}

const rupiah = (v: Prisma.Decimal | number | string) => {
  const n = new Prisma.Decimal(v);
  const [int, frac] = n.toFixed(2).split(".");
  const sign = int.startsWith("-") ? "-" : "";
  const grouped = int.replace("-", "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp ${grouped}${frac === "00" ? "" : `,${frac}`}`;
};

export function formatReport(
  plan: BackfillPlan,
  opts: { openingActive: boolean; detail: boolean; balances: Map<string, { debit: Prisma.Decimal; credit: Prisma.Decimal }>; accountNames?: Map<string, string> },
): string {
  const L: string[] = [];
  L.push("=== SIMULASI BACKFILL JURNAL (tidak ada yang ditulis) ===");
  L.push("");
  L.push(`Jurnal yang akan ditulis : ${plan.journals.length}`);
  for (const [event, n] of Object.entries(plan.countsByEvent).sort()) L.push(`  ${event.padEnd(28)} ${n}`);
  L.push(`Sudah punya jurnal (dilewati): ${plan.skippedExisting}`);
  L.push(`Total debit  : ${rupiah(plan.totals.debit)}`);
  L.push(`Total kredit : ${rupiah(plan.totals.credit)}  ${plan.totals.debit.equals(plan.totals.credit) ? "(seimbang)" : "(TIDAK SEIMBANG)"}`);
  L.push("");
  L.push("Saldo per akun (debit - kredit, dari jurnal backfill saja):");
  const codes = [...opts.balances.keys()].sort();
  if (!codes.length) L.push("  (tidak ada)");
  for (const code of codes) {
    const b = opts.balances.get(code)!;
    const net = b.debit.minus(b.credit);
    const name = opts.accountNames?.get(code) ?? "";
    L.push(`  ${code} ${name.padEnd(30)} D ${rupiah(b.debit).padStart(20)}  K ${rupiah(b.credit).padStart(20)}  saldo ${rupiah(net)}`);
  }
  L.push("");
  L.push(
    `Rekening kas belum dipetakan (unmappedCash): ${plan.unmappedCash.length ? plan.unmappedCash.join(", ") + "  <-- HARUS DIPETAKAN" : "tidak ada"}`,
  );
  L.push(
    `Data migrasi (tercakup Saldo Awal, tanpa jurnal): pinjaman ${plan.migrated.loans}, angsuran ${plan.migrated.loanPayments}, simpanan ${plan.migrated.savings}`,
  );
  L.push(`Saldo Awal: ${opts.openingActive ? "ADA jurnal SALDO_AWAL aktif" : "BELUM ADA jurnal SALDO_AWAL aktif"}`);
  L.push("");
  L.push(`Tidak terklasifikasi: ${plan.unclassified.length}`);
  const shown = opts.detail ? plan.unclassified : plan.unclassified.slice(0, UNCLASSIFIED_PREVIEW);
  for (const u of shown) L.push(`  ${unclassifiedKey(u)}  ${u.reason}`);
  if (shown.length < plan.unclassified.length)
    L.push(`  ... ${plan.unclassified.length - shown.length} lainnya (tambahkan --detail untuk daftar lengkap)`);
  const refusals = writeRefusals(plan, opts.openingActive);
  L.push("");
  if (refusals.length) {
    L.push("--tulis SAAT INI AKAN DITOLAK karena:");
    for (const r of refusals) L.push(`  - ${r}`);
  } else {
    L.push("--tulis dapat dijalankan (semua pemeriksaan lolos).");
  }
  return L.join("\n");
}
