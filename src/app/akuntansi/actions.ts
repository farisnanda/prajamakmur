"use server";
import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authOptions } from "@/server/auth";
import { audit } from "@/server/audit";
import { prisma } from "@/server/prisma";
import { LedgerError } from "@/server/ledger/errors";
import { postExpense, postManualCash } from "@/server/ledger/events";
import { ALL_EXPENSE_CATEGORIES, FUNDS, fundBalance, isFundCategory, lockFund } from "@/server/ledger/funds";
async function access() {
  const s = await getServerSession(authOptions);
  if (
    !s ||
    !["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA", "PENGURUS"].includes(
      s.user.role,
    )
  )
    throw new Error("Tidak memiliki akses akuntansi.");
}
class InsufficientCash extends Error {}
class InsufficientFund extends Error {}

export async function createCashTransaction(fd: FormData) {
  await access();
  const parsedCash = z
    .object({
      accountId: z.string().min(1),
      type: z.enum(["INFLOW", "OUTFLOW"]),
      amount: z.coerce.number().positive(),
      transactionDate: z.coerce.date(),
      description: z.string().trim().min(3),
      note: z.string().trim().optional(),
    })
    .safeParse(Object.fromEntries(fd));
  if (!parsedCash.success) redirect("/akuntansi/arus-kas?error=invalid");
  const d = parsedCash.data;
  let ledgerCode: string | null = null;
  try {
  await prisma.$transaction(async (tx) => {
    const a = await tx.cashAccount.findUnique({ where: { id: d.accountId } });
    if (!a) throw new InsufficientCash();
    // Keluar hanya jika saldo cukup, dalam satu pernyataan atomik.
    const moved = await tx.cashAccount.updateMany({
      where:
        d.type === "OUTFLOW"
          ? { id: a.id, balance: { gte: new Prisma.Decimal(d.amount) } }
          : { id: a.id },
      data: {
        balance: { increment: d.type === "INFLOW" ? d.amount : -d.amount },
      },
    });
    if (moved.count === 0) throw new InsufficientCash();
    const cashTx = await tx.cashTransaction.create({
      data: {
        reference: `KAS-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
        accountId: a.id,
        type: d.type,
        amount: new Prisma.Decimal(d.amount),
        transactionDate: d.transactionDate,
        description: d.description,
        note: d.note || null,
      },
    });
    await postManualCash(
      tx,
      {
        id: cashTx.id,
        type: d.type,
        amount: new Prisma.Decimal(d.amount),
        transactionDate: d.transactionDate,
        description: d.description,
      },
      a.id,
    );
  });
  } catch (error) {
    if (error instanceof InsufficientCash) redirect("/akuntansi/arus-kas?error=cash");
    if (error instanceof LedgerError) ledgerCode = error.code;
    else throw error;
  }
  if (ledgerCode)
    redirect(`/akuntansi/arus-kas?error=ledger&code=${encodeURIComponent(ledgerCode)}`);
  await audit({
    action: "ACCOUNTING_ENTRY",
    summary: `Kas ${d.type === "INFLOW" ? "masuk" : "keluar"} Rp${d.amount.toLocaleString("id-ID")}: ${d.description}`,
  });
  revalidatePath("/akuntansi/arus-kas");
  redirect("/akuntansi/arus-kas?success=created");
}
export async function createOperationalExpense(fd: FormData) {
  await access();
  const parsedExpense = z
    .object({
      accountId: z.string().min(1),
      category: z.enum(ALL_EXPENSE_CATEGORIES),
      amount: z.coerce.number().positive(),
      transactionDate: z.coerce.date(),
      recipient: z.string().trim().optional(),
      description: z.string().trim().min(3),
      note: z.string().trim().optional(),
    })
    .safeParse(Object.fromEntries(fd));
  if (!parsedExpense.success) redirect("/akuntansi/belanja-operasional?error=invalid");
  const d = parsedExpense.data;
  let ledgerCode: string | null = null;
  try {
  await prisma.$transaction(async (tx) => {
    const a = await tx.cashAccount.findUnique({ where: { id: d.accountId } });
    if (!a) throw new InsufficientCash();
    // Penjaga dana: saldo dana (dari jurnal) harus cukup. Dibaca di transaksi yang sama dengan posting.
    if (isFundCategory(d.category)) {
      await lockFund(tx, FUNDS[d.category].accountCode); // serialkan pembelanjaan dana yang bersamaan
      const balance = await fundBalance(tx, FUNDS[d.category].accountCode);
      if (balance.lessThan(new Prisma.Decimal(d.amount))) throw new InsufficientFund();
    }
    const no = `BO-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    // Kurangi kas hanya jika saldo cukup, dalam satu pernyataan atomik.
    const moved = await tx.cashAccount.updateMany({
      where: { id: a.id, balance: { gte: new Prisma.Decimal(d.amount) } },
      data: { balance: { decrement: d.amount } },
    });
    if (moved.count === 0) throw new InsufficientCash();
    const expense = await tx.operationalExpense.create({
      data: {
        expenseNumber: no,
        accountId: a.id,
        category: d.category,
        amount: new Prisma.Decimal(d.amount),
        transactionDate: d.transactionDate,
        recipient: d.recipient || null,
        description: d.description,
        note: d.note || null,
      },
    });
    await tx.cashTransaction.create({
      data: {
        reference: `KAS-${no}`,
        accountId: a.id,
        type: "OUTFLOW",
        amount: new Prisma.Decimal(d.amount),
        transactionDate: d.transactionDate,
        description: `Belanja operasional: ${d.description}`,
        note: d.note || null,
      },
    });
    await postExpense(
      tx,
      {
        id: expense.id,
        category: d.category,
        amount: new Prisma.Decimal(d.amount),
        transactionDate: d.transactionDate,
        description: d.description,
      },
      a.id,
    );
  });
  } catch (error) {
    if (error instanceof InsufficientCash)
      redirect("/akuntansi/belanja-operasional?error=cash");
    if (error instanceof InsufficientFund)
      redirect("/akuntansi/belanja-operasional?error=fund");
    if (error instanceof LedgerError) ledgerCode = error.code;
    else throw error;
  }
  if (ledgerCode)
    redirect(`/akuntansi/belanja-operasional?error=ledger&code=${encodeURIComponent(ledgerCode)}`);
  await audit({
    action: "ACCOUNTING_ENTRY",
    summary: `Belanja operasional (${d.category}) Rp${d.amount.toLocaleString("id-ID")}: ${d.description}`,
  });
  revalidatePath("/akuntansi/belanja-operasional");
  revalidatePath("/akuntansi/arus-kas");
  redirect("/akuntansi/belanja-operasional?success=created");
}
