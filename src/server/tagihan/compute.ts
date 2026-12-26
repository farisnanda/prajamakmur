/*
 * Tagihan bulanan: what the office treasurer deducts from each active member's salary for one month.
 * Pure (no DB): the loader feeds it plain numbers. Rules mirror the existing screens:
 *  - Simpanan wajib: PNS pays the PNS amount, every other status the PPPK amount (as in simpanan/actions.ts).
 *    A member who already has a WAJIB setoran for the period owes nothing more.
 *  - Angsuran: an ACTIVE loan owes min(monthlyPayment, remaining) unless a payment already carries the period key
 *    (as in pinjaman/pembayaran/actions.ts).
 * Members with nothing to bill are left out.
 */

export type TagihanMember = {
  id: string;
  memberNumber: string;
  employeeNumber: string | null;
  name: string;
  employmentStatus: string;
};

export type TagihanLoan = {
  memberId: string;
  monthlyPayment: number;
  tenureMonths: number;
  /** Sum of every payment recorded so far. */
  paid: number;
  /** True when a payment already exists for the billed period. */
  paidThisPeriod: boolean;
};

export type TagihanSetting = { mandatoryPns: number; mandatoryPppk: number };

export type TagihanRow = {
  memberNumber: string;
  nip: string;
  name: string;
  wajib: number;
  angsuran: number;
  total: number;
};

const PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Returns the string when it is a real YYYY-MM period, else null (safe for query input). */
export function parsePeriod(value: unknown): string | null {
  return typeof value === "string" && PERIOD.test(value) ? value : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildTagihanRows(input: {
  members: TagihanMember[];
  loans: TagihanLoan[];
  wajibPaidMemberIds: ReadonlySet<string>;
  setting: TagihanSetting;
}): TagihanRow[] {
  const angsuranByMember = new Map<string, number>();
  for (const loan of input.loans) {
    if (loan.paidThisPeriod) continue;
    const remaining = Math.max(0, loan.monthlyPayment * loan.tenureMonths - loan.paid);
    const due = Math.min(loan.monthlyPayment, remaining);
    if (due <= 0) continue;
    angsuranByMember.set(loan.memberId, (angsuranByMember.get(loan.memberId) ?? 0) + due);
  }

  const rows: TagihanRow[] = [];
  for (const m of input.members) {
    const wajib = input.wajibPaidMemberIds.has(m.id)
      ? 0
      : m.employmentStatus === "PNS"
        ? input.setting.mandatoryPns
        : input.setting.mandatoryPppk;
    const angsuran = round2(angsuranByMember.get(m.id) ?? 0);
    if (wajib <= 0 && angsuran <= 0) continue;
    rows.push({
      memberNumber: m.memberNumber,
      nip: m.employeeNumber ?? "",
      name: m.name,
      wajib,
      angsuran,
      total: round2(wajib + angsuran),
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "id") || a.memberNumber.localeCompare(b.memberNumber));
}

export function sumTagihan(rows: TagihanRow[]) {
  const wajib = round2(rows.reduce((s, r) => s + r.wajib, 0));
  const angsuran = round2(rows.reduce((s, r) => s + r.angsuran, 0));
  return { wajib, angsuran, total: round2(wajib + angsuran) };
}
