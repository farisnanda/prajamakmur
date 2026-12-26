"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authOptions } from "@/server/auth";
import { applyRebalance, planRebalance } from "@/server/loanRebalance";
import { audit } from "@/server/audit";
import { prisma } from "@/server/prisma";
import { LedgerError } from "@/server/ledger/errors";

export async function rebalanceLoans(formData: FormData) {
  const session = await getServerSession(authOptions);
  if (!session || !["SUPER_ADMIN", "ADMIN_KOPERASI"].includes(session.user.role))
    throw new Error("Akses admin diperlukan.");
  if (formData.get("confirm") !== "on") redirect("/pengaturan/pinjaman?error=confirm");

  let count = 0;
  let ledgerCode: string | null = null;
  try {
    count = await prisma.$transaction(
      async (tx) => {
        const plan = await planRebalance(tx);
        await applyRebalance(tx, plan.changes);
        return plan.changes.length;
      },
      { timeout: 180_000, maxWait: 10_000 },
    );
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    ledgerCode = error.code;
  }
  if (ledgerCode) redirect(`/pengaturan/pinjaman?error=ledger&code=${encodeURIComponent(ledgerCode)}`);

  await audit({
    action: "LOAN_REBALANCE",
    summary: `Menghitung ulang pembagian bunga dan pokok pada ${count} angsuran`,
    metadata: { payments: count },
  });
  revalidatePath("/pengaturan/pinjaman");
  revalidatePath("/pinjaman/pembayaran");
  revalidatePath("/akuntansi/hasil-usaha");
  revalidatePath("/akuntansi/arus-kas");
  revalidatePath("/dashboard");
  redirect(`/pengaturan/pinjaman?done=${count}`);
}
