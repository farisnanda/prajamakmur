"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/server/auth";
import { audit } from "@/server/audit";
import { logError } from "@/server/logger";
import { prisma } from "@/server/prisma";
import { parseSaldoWorkbook } from "@/server/saldoImport/parse";
import { planSaldoImport, summarizePlan, type PlanRow } from "@/server/saldoImport/compute";
import { loadBalances, loadMembersByNip, writePlan } from "@/server/saldoImport/db";

const ROLES = ["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA"];
const MAX_BYTES = 2_000_000;

export type ImportSaldoState = {
  error?: string;
  intent?: "preview" | "save";
  plan?: PlanRow[];
  summary?: ReturnType<typeof summarizePlan>;
  saved?: { created: number; skipped: string[] };
};

const rp = (n: number) => new Intl.NumberFormat("id-ID").format(n);

export async function importSaldo(_prev: ImportSaldoState, formData: FormData): Promise<ImportSaldoState> {
  const session = await getServerSession(authOptions);
  if (!session || !ROLES.includes(session.user.role)) return { error: "Anda tidak memiliki akses untuk impor saldo." };

  const intent = formData.get("intent") === "save" ? "save" : "preview";
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Pilih file Excel (.xlsx) terlebih dahulu." };
  if (!file.name.toLowerCase().endsWith(".xlsx")) return { error: "File harus berformat .xlsx." };
  if (file.size > MAX_BYTES) return { error: "Ukuran file maksimal 2 MB." };

  const parsed = await parseSaldoWorkbook(Buffer.from(await file.arrayBuffer()));
  if (parsed.errors.length) return { error: parsed.errors.slice(0, 15).join("\n") + (parsed.errors.length > 15 ? `\n…dan ${parsed.errors.length - 15} masalah lain.` : "") };
  if (parsed.rows.length === 0) return { error: "Tidak ada baris data pada file." };

  try {
    const members = await loadMembersByNip(prisma, parsed.rows.map((r) => r.nip));
    const balances = await loadBalances(prisma, members.map((m) => m.id));
    const plan = planSaldoImport(parsed.rows, members, balances);
    const summary = summarizePlan(plan);
    if (intent === "preview") return { intent, plan, summary };

    const result = await writePlan(prisma, plan, session.user.id);
    await audit({
      action: "SALDO_IMPORT",
      entity: "SavingsTransaction",
      summary: `Impor saldo simpanan 2025: ${result.created} transaksi (wajib Rp${rp(summary.totalWajib)}, sukarela Rp${rp(summary.totalSukarela)}), ${summary.cek} perlu dicek, ${summary.tidakAda} NIP tidak ditemukan`,
    });
    revalidatePath("/simpanan");
    revalidatePath("/tagihan");
    // Hitung ulang agar tabel menunjukkan keadaan setelah simpan.
    const after = planSaldoImport(parsed.rows, members, await loadBalances(prisma, members.map((m) => m.id)));
    return { intent, plan: after, summary: summarizePlan(after), saved: { created: result.created, skipped: result.skippedExisting } };
  } catch (error) {
    logError("saldo-import", error);
    return { error: "Impor belum dapat diproses. Silakan coba lagi." };
  }
}
