"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { authOptions } from "@/server/auth";
import { audit } from "@/server/audit";
import { prisma } from "@/server/prisma";
import { canDeactivate, validateRule } from "@/server/ledger/config";
import type { PostingRuleDef } from "@/server/ledger/defaults";

const BASE = "/pengaturan/akuntansi";
const EDIT_ROLES = ["SUPER_ADMIN", "BENDAHARA"];

async function requireEditor() {
  const session = await getServerSession(authOptions);
  if (!session || !EDIT_ROLES.includes(session.user.role))
    throw new Error("Akses Bendahara atau Super Admin diperlukan.");
  return session;
}

const text = (value: FormDataEntryValue | null) => (typeof value === "string" ? value.trim() : "");

const createSchema = z.object({
  code: z.string().regex(/^\d{4}$/),
  name: z.string().min(2).max(120),
  category: z.enum(["ASET", "KEWAJIBAN", "EKUITAS", "PENDAPATAN", "BEBAN"]),
  normalBalance: z.enum(["DEBIT", "KREDIT"]),
  reportType: z.enum(["NERACA", "PHU"]),
});
const renameSchema = z.object({ id: z.string().min(1), name: z.string().min(2).max(120) });

function done(key: string, kind: "error" | "success"): never {
  revalidatePath(BASE);
  redirect(`${BASE}?${kind}=${key}`);
}

export async function saveAccount(formData: FormData) {
  await requireEditor();
  const id = text(formData.get("id"));
  let result: { kind: "error" | "success"; key: string };

  if (id) {
    const parsed = renameSchema.safeParse({ id, name: text(formData.get("name")) });
    if (!parsed.success) done("invalid", "error");
    const acc = await prisma.account.findUnique({ where: { id } });
    if (!acc) done("invalid", "error");
    await prisma.account.update({ where: { id }, data: { name: parsed.data.name } });
    await audit({
      action: "ACCOUNTING_CONFIG",
      summary: `Ubah nama akun ${acc.code} menjadi "${parsed.data.name}"`,
      entity: "Account",
      entityId: id,
      metadata: { code: acc.code, from: acc.name, to: parsed.data.name },
    });
    result = { kind: "success", key: "account" };
  } else {
    const parsed = createSchema.safeParse({
      code: text(formData.get("code")),
      name: text(formData.get("name")),
      category: text(formData.get("category")),
      normalBalance: text(formData.get("normalBalance")),
      reportType: text(formData.get("reportType")),
    });
    if (!parsed.success) done("invalid", "error");
    if (await prisma.account.findUnique({ where: { code: parsed.data.code } })) done("duplicate", "error");
    const created = await prisma.account.create({ data: parsed.data });
    await audit({
      action: "ACCOUNTING_CONFIG",
      summary: `Tambah akun ${created.code} ${created.name}`,
      entity: "Account",
      entityId: created.id,
      metadata: parsed.data,
    });
    result = { kind: "success", key: "account" };
  }
  done(result.key, result.kind);
}

export async function setAccountActive(id: string, active: boolean) {
  await requireEditor();
  const acc = await prisma.account.findUnique({ where: { id } });
  if (!acc) done("invalid", "error");
  if (acc.isActive === active) done("active", "success");
  if (!active) {
    const rows = await prisma.postingRule.findMany();
    const rules = rows.map((r) => ({
      eventType: r.eventType,
      cashFlowCategory: r.cashFlowCategory,
      lines: r.lines,
    })) as PostingRuleDef[];
    if (!canDeactivate(acc.code, rules).ok) done("inuse", "error");
    const mapped = await prisma.cashAccount.count({ where: { accountCode: acc.code } });
    if (mapped > 0) done("inuse", "error");
  }
  await prisma.account.update({ where: { id }, data: { isActive: active } });
  await audit({
    action: "ACCOUNTING_CONFIG",
    summary: `${active ? "Aktifkan" : "Nonaktifkan"} akun ${acc.code} ${acc.name}`,
    entity: "Account",
    entityId: id,
    metadata: { code: acc.code, isActive: active },
  });
  done("active", "success");
}

export async function saveRule(formData: FormData) {
  await requireEditor();
  const eventType = text(formData.get("eventType"));
  const row = await prisma.postingRule.findUnique({ where: { eventType } });
  if (!row) done("invalid", "error");
  const current = row.lines as PostingRuleDef["lines"];
  const lines = current.map((line, i) => {
    if (line.account === "KAS") return line;
    const next = text(formData.get(`line-${i}`));
    return { ...line, account: /^\d{4}$/.test(next) ? next : "" };
  });
  if (lines.some((l) => !l.account)) done("invalid", "error");

  const def: PostingRuleDef = {
    eventType: row.eventType as PostingRuleDef["eventType"],
    cashFlowCategory: row.cashFlowCategory,
    lines,
  };
  const accounts = await prisma.account.findMany({ select: { code: true, isActive: true } });
  if (validateRule(def, accounts).length > 0) done("rule", "error");

  const changed = lines.some((l, i) => l.account !== current[i].account);
  if (!changed) done("rule-same", "success");
  await prisma.postingRule.update({
    where: { eventType },
    data: { lines, version: { increment: 1 } },
  });
  await audit({
    action: "ACCOUNTING_CONFIG",
    summary: `Ubah aturan posting ${eventType} (versi ${row.version + 1})`,
    entity: "PostingRule",
    entityId: row.id,
    metadata: { eventType, before: current, after: lines },
  });
  done("rule", "success");
}

export async function saveCashMapping(formData: FormData) {
  await requireEditor();
  const cashAccountId = text(formData.get("cashAccountId"));
  const accountCode = text(formData.get("accountCode"));
  const cash = await prisma.cashAccount.findUnique({ where: { id: cashAccountId } });
  const acc = await prisma.account.findUnique({ where: { code: accountCode } });
  if (!cash || !acc) done("invalid", "error");
  if (!acc.isActive) done("inactive", "error");
  if (acc.category !== "ASET") done("cash", "error");
  if (cash.accountCode !== acc.code) {
    await prisma.cashAccount.update({ where: { id: cash.id }, data: { accountCode: acc.code } });
    await audit({
      action: "ACCOUNTING_CONFIG",
      summary: `Petakan kas ${cash.name} ke akun ${acc.code}`,
      entity: "CashAccount",
      entityId: cash.id,
      metadata: { from: cash.accountCode, to: acc.code },
    });
  }
  done("cash", "success");
}
