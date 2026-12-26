import "dotenv/config";
import { readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { PostingRuleDef } from "../src/server/ledger/defaults";
import { applyBackfill, planBackfill } from "../src/server/ledger/backfill";
import {
  BATCH_SIZE,
  USAGE,
  parseAckFile,
  unclassifiedKey,
  balancesByAccount,
  chunk,
  formatReport,
  parseArgs,
  writeRefusals,
} from "../src/server/ledger/backfillCli";
import { LedgerError } from "../src/server/ledger/errors";
import { openingState } from "../src/server/ledger/openingBalance";

/*
 * Backfill jurnal buku besar dari transaksi lama.
 *
 *   npx tsx scripts/backfill-ledger.ts            simulasi (bawaan; TIDAK pernah menulis)
 *   npx tsx scripts/backfill-ledger.ts --detail   simulasi + daftar lengkap tidak terklasifikasi
 *   npx tsx scripts/backfill-ledger.ts --tulis    menulis (batch 200 jurnal, tiap batch satu transaksi)
 *   npx tsx scripts/backfill-ledger.ts --tulis --terima <file>   idem, menerima daftar tidak terklasifikasi
 *       (satu `jenis:id` per baris; harus SAMA PERSIS dengan simulasi; tiap item dicetak + dicatat di audit)
 *
 * !!! PERINGATAN KERAS !!!
 * Jalankan HANYA saat aplikasi sepi (tidak ada yang menginput transaksi). Tahap perencanaan membaca
 * tabel satu per satu, bukan dalam satu snapshot; transaksi yang masuk di tengah pembacaan bisa
 * menghasilkan rencana yang tidak konsisten. Hentikan aplikasi/ubah ke mode pemeliharaan lebih dulu.
 *
 * Item `cash` tidak terklasifikasi (mis. baris batch KAS-WAJIB-... yang tidak cocok) dapat
 * memblokir --tulis secara permanen sampai datanya diperiksa; lihat docs/ledger-backfill.md.
 *
 * Kode keluar: 0 = berhasil, 1 = ditolak atau error. DATABASE_URL tidak pernah dicetak.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function amountOf(prisma: any, kind: string, id: string): Promise<string> {
  const find = async (model: string) => (await prisma[model].findUnique({ where: { id }, select: { amount: true } }))?.amount;
  try {
    if (kind === "cash") {
      const r = await prisma.cashTransaction.findUnique({ where: { id }, select: { amount: true, type: true } });
      return r ? `${r.type} ${r.amount}` : "?";
    }
    if (kind === "loan") return String((await prisma.loan.findUnique({ where: { id }, select: { principalAmount: true } }))?.principalAmount ?? "?");
    if (kind === "loanPayment") return String((await find("loanPayment")) ?? "?");
    if (kind === "savings") return String((await find("savingsTransaction")) ?? "?");
  } catch {
    /* fall through */
  }
  return "?";
}

async function main(): Promise<number> {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    console.error(USAGE);
    return 1;
  }
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL belum diatur.");
    return 1;
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    console.log("PERINGATAN: pastikan aplikasi sepi (tidak ada input transaksi) selama backfill berjalan.\n");
    const plan = await planBackfill(prisma);
    const openingActive = (await openingState(prisma)).activeJournalId !== null;

    if (!opts.write) {
      const [rules, cashAccounts, accounts] = await Promise.all([
        prisma.postingRule.findMany(),
        prisma.cashAccount.findMany({ select: { id: true, code: true, accountCode: true } }),
        prisma.account.findMany({ select: { code: true, name: true } }),
      ]);
      console.log(
        formatReport(plan, {
          openingActive,
          detail: opts.detail,
          balances: balancesByAccount(
            plan,
            rules.map((r) => ({ eventType: r.eventType, cashFlowCategory: r.cashFlowCategory, lines: r.lines }) as PostingRuleDef),
            cashAccounts,
          ),
          accountNames: new Map(accounts.map((a) => [a.code, a.name])),
        }),
      );
      return 0;
    }

    let acknowledged: string[] | null = null;
    if (opts.accept) {
      try {
        acknowledged = parseAckFile(readFileSync(opts.accept, "utf8"));
      } catch {
        console.error(`DITOLAK: file --terima tidak dapat dibaca: ${opts.accept}`);
        return 1;
      }
    }
    const refusals = writeRefusals(plan, openingActive, acknowledged);
    if (refusals.length) {
      console.error("DITOLAK: --tulis tidak dijalankan, tidak ada yang ditulis.");
      for (const r of refusals) console.error(`  - ${r}`);
      if (plan.unclassified.length) {
        const first = plan.unclassified.slice(0, 10);
        console.error("Contoh tidak terklasifikasi:");
        for (const u of first) console.error(`  ${unclassifiedKey(u)}  ${u.reason}`);
        console.error("Jalankan simulasi dengan --detail untuk daftar lengkap.");
      }
      return 1;
    }

    if (acknowledged && plan.unclassified.length) {
      console.log("!!! MENERIMA transaksi tidak terklasifikasi (TIDAK akan dijurnal; kas/piutang buku besar akan berbeda dari buku pembantu): !!!");
      const lines: string[] = [];
      const totals = new Map<string, number>();
      for (const u of plan.unclassified) {
        const amount = await amountOf(prisma, u.kind, u.id);
        const n = Number(amount.split(" ").pop());
        if (Number.isFinite(n)) totals.set(u.kind, (totals.get(u.kind) ?? 0) + n);
        lines.push(`${unclassifiedKey(u)} | ${amount} | ${u.reason}`);
        console.log(`  ${unclassifiedKey(u)}  nominal ${amount}  ${u.reason}`);
      }
      console.log(`!!! TOTAL nominal tanpa jurnal per jenis: ${[...totals].map(([k, v]) => `${k} Rp ${v.toLocaleString("id-ID")}`).join(", ") || "-"} !!!`);
      console.log(`!!! ${plan.unclassified.length} item diterima dari ${opts.accept}; rekonsiliasi manual diperlukan, Neraca akan menampilkan selisihnya. !!!`);
      await prisma.auditLog.create({
        data: {
          actorName: "CLI backfill-ledger",
          actorRole: "-",
          action: "LEDGER_BACKFILL",
          entity: "Journal",
          summary: `Backfill menerima ${plan.unclassified.length} transaksi tidak terklasifikasi (tanpa jurnal)`,
          metadata: { accepted: lines, file: opts.accept },
        },
      });
    }

    const batches = chunk(plan.journals, BATCH_SIZE);
    console.log(`Menulis ${plan.journals.length} jurnal dalam ${batches.length} batch (maks ${BATCH_SIZE}/batch)...`);
    let written = 0;
    let skipped = 0;
    for (let i = 0; i < batches.length; i++) {
      const r = await applyBackfill(prisma, { ...plan, journals: batches[i] }, { batchSize: BATCH_SIZE, allowUnclassified: acknowledged !== null });
      written += r.written;
      skipped += r.skipped;
      console.log(`  batch ${i + 1}/${batches.length}: ditulis ${r.written}, dilewati ${r.skipped}`);
    }
    await prisma.auditLog.create({
      data: {
        actorName: "CLI backfill-ledger",
        actorRole: "-",
        action: "LEDGER_BACKFILL",
        entity: "Journal",
        summary: `Backfill menulis ${written} jurnal (dilewati ${skipped}, sudah ada ${plan.skippedExisting}, diterima tanpa jurnal ${acknowledged ? plan.unclassified.length : 0})`,
      },
    });
    console.log(`SELESAI: ditulis ${written}, dilewati (sudah ada) ${skipped}, sebelumnya sudah ada ${plan.skippedExisting}.`);
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    if (error instanceof LedgerError) console.error(`backfill gagal (${error.code}): ${error.message}`);
    else console.error("backfill gagal:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
