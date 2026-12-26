import type { PostingRuleDef } from "./defaults";

const SAMPLE = { total: 1000, pokok: 700, bunga: 300 } as const;

/** An account cannot be deactivated while any posting rule line points at it. */
export function canDeactivate(code: string, rules: PostingRuleDef[]): { ok: boolean; reason?: string } {
  const used = rules.filter((r) => r.lines.some((l) => l.account === code));
  if (used.length === 0) return { ok: true };
  return {
    ok: false,
    reason: `Akun ${code} dipakai aturan posting: ${used.map((r) => r.eventType).join(", ")}.`,
  };
}

/** Problems found in a rule; empty list means the rule is safe to save. */
export function validateRule(
  def: PostingRuleDef,
  accounts: { code: string; isActive: boolean }[],
): string[] {
  const problems: string[] = [];
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const seen = new Set<string>();
  for (const line of def.lines) {
    if (line.account === "KAS" || seen.has(line.account)) continue;
    seen.add(line.account);
    const acc = byCode.get(line.account);
    if (!acc) problems.push(`Akun ${line.account} tidak ditemukan.`);
    else if (!acc.isActive) problems.push(`Akun ${line.account} nonaktif.`);
  }
  const hasDebit = def.lines.some((l) => l.side === "DEBIT");
  const hasCredit = def.lines.some((l) => l.side === "CREDIT");
  if (!hasDebit || !hasCredit) {
    problems.push("Aturan harus punya sedikitnya satu baris debit dan satu baris kredit.");
  } else {
    let debit = 0;
    let credit = 0;
    for (const l of def.lines) {
      if (l.side === "DEBIT") debit += SAMPLE[l.amountKey];
      else credit += SAMPLE[l.amountKey];
    }
    if (debit !== credit) problems.push("Total debit tidak sama dengan kredit untuk nominal contoh.");
  }
  return problems;
}
