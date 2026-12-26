"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authOptions } from "@/server/auth";
import { audit } from "@/server/audit";
import { prisma } from "@/server/prisma";
import { LedgerError } from "@/server/ledger/errors";
import { computeOpening, openingState, parseManualInputs, postOpening, voidOpening } from "@/server/ledger/openingBalance";

const BASE = "/pengaturan/akuntansi/saldo-awal";
const EDIT_ROLES = ["SUPER_ADMIN", "BENDAHARA"];

async function requireEditor() {
  const session = await getServerSession(authOptions);
  if (!session || !EDIT_ROLES.includes(session.user.role))
    throw new Error("Akses Bendahara atau Super Admin diperlukan.");
  return session;
}

function finish(query: string): never {
  revalidatePath(BASE);
  redirect(`${BASE}?${query}`);
}

export async function postOpeningAction(formData: FormData) {
  await requireEditor();
  const get = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : null;
  };
  const codes = (get("codes") ?? "").split(",").filter((c) => /^\d{4}$/.test(c));
  let failure: string | null = null;
  try {
    const manual = parseManualInputs(get, codes);
    const posted = await prisma.$transaction(
      async (tx) => {
        const preview = await computeOpening(tx, manual);
        const { next } = await openingState(tx);
        const result = await postOpening(tx, preview, next);
        return { next, journalId: result.journalId, plug: preview.plug.toString(), lines: preview.lines.length };
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    await audit({
      action: "ACCOUNTING_CONFIG",
      summary: `Posting saldo awal (opening-${posted.next})`,
      entity: "Journal",
      entityId: posted.journalId,
      metadata: { plug: posted.plug, lines: posted.lines },
    });
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    failure = error.code;
  }
  if (failure) finish(`error=ledger&code=${encodeURIComponent(failure)}`);
  finish("success=posted");
}

export async function voidOpeningAction() {
  await requireEditor();
  let failure: string | null = null;
  try {
    const voided = await prisma.$transaction(async (tx) => {
      const { activeJournalId } = await openingState(tx);
      if (!activeJournalId) throw new LedgerError("JOURNAL_NOT_FOUND");
      const result = await voidOpening(tx, activeJournalId);
      return { activeJournalId, reversalId: result.journalId };
    });
    await audit({
      action: "ACCOUNTING_CONFIG",
      summary: "Batalkan saldo awal",
      entity: "Journal",
      entityId: voided.activeJournalId,
      metadata: { reversalId: voided.reversalId },
    });
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    failure = error.code;
  }
  if (failure) finish(`error=ledger&code=${encodeURIComponent(failure)}`);
  finish("success=voided");
}
