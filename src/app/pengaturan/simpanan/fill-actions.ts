"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authOptions } from "@/server/auth";
import { audit } from "@/server/audit";
import { prisma } from "@/server/prisma";
import { LedgerError } from "@/server/ledger/errors";
import { missingPrincipalWhere, recordPrincipalSavings } from "@/server/principalSavings";

export async function fillPrincipalSavings(formData: FormData) {
  const session = await getServerSession(authOptions);
  if (!session || !["SUPER_ADMIN", "ADMIN_KOPERASI"].includes(session.user.role))
    throw new Error("Akses admin diperlukan.");

  const parsed = z
    .object({
      channel: z.enum(["BANK", "TUNAI"]),
      confirm: z.literal("on"),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect("/pengaturan/simpanan?error=fill");

  let result: Awaited<ReturnType<typeof recordPrincipalSavings>>;
  try {
    result = await prisma.$transaction(
    async (tx) => {
      const members = await tx.member.findMany({
        where: missingPrincipalWhere,
        select: { id: true, name: true },
      });
      return recordPrincipalSavings(tx, {
        members,
        createdById: session.user.id,
        channel: parsed.data.channel,
        note: "Simpanan pokok otomatis (pengisian awal anggota aktif)",
      });
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
  } catch (error) {
    if (error instanceof LedgerError)
      redirect(`/pengaturan/simpanan?error=ledger&code=${encodeURIComponent(error.code)}`);
    throw error;
  }

  await audit({
    action: "PRINCIPAL_FILL",
    summary: `Mencatat simpanan pokok untuk ${result.count} anggota aktif (total Rp${result.total.toLocaleString("id-ID")}, kas ${parsed.data.channel})`,
    metadata: { members: result.count, total: result.total, channel: parsed.data.channel },
  });
  revalidatePath("/pengaturan/simpanan");
  revalidatePath("/simpanan");
  revalidatePath("/anggota");
  redirect(`/pengaturan/simpanan?filled=${result.count}`);
}
