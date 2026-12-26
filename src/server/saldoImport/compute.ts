import type { SaldoRow } from "./parse";

/** Akhir 31 Des 2025 WIB: transaksi sebelum instan ini dihitung sebagai saldo 2025. */
export const CUTOFF = new Date("2025-12-31T17:00:00.000Z");
/** Tanggal transaksi hasil impor: 31 Des 2025 pukul 12:00 WIB. */
export const IMPORT_DATE = new Date("2025-12-31T05:00:00.000Z");

export type MemberRef = { id: string; memberNumber: string; employeeNumber: string | null; name: string; isActive: boolean };
export type Balances = Map<string, { wajib: number; sukarela: number }>;
export type TypeDelta = { excel: number; existing: number; delta: number; action: "TAMBAH" | "SAMA" | "CEK" };
export type PlanRow = {
  line: number;
  name: string;
  nip: string;
  member: MemberRef | null;
  status: "SIAP" | "SAMA" | "CEK" | "NIP_TIDAK_ADA";
  wajib: TypeDelta | null;
  sukarela: TypeDelta | null;
  receiptNumbers: { wajib: string; sukarela: string } | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function delta(excel: number, existing: number): TypeDelta {
  const e = round2(existing);
  const d = round2(excel - e);
  return { excel, existing: e, delta: d, action: d > 0 ? "TAMBAH" : d < 0 ? "CEK" : "SAMA" };
}

export function planSaldoImport(rows: SaldoRow[], members: MemberRef[], balances: Balances): PlanRow[] {
  const byNip = new Map(members.filter((m) => m.employeeNumber).map((m) => [m.employeeNumber as string, m]));
  return rows.map((r) => {
    const member = byNip.get(r.nip) ?? null;
    if (!member) {
      return { line: r.line, name: r.name, nip: r.nip, member: null, status: "NIP_TIDAK_ADA", wajib: null, sukarela: null, receiptNumbers: null };
    }
    const bal = balances.get(member.id) ?? { wajib: 0, sukarela: 0 };
    const wajib = delta(r.wajib, bal.wajib);
    const sukarela = delta(r.sukarela, bal.sukarela);
    const actions = [wajib.action, sukarela.action];
    const status = actions.includes("CEK") ? "CEK" : actions.includes("TAMBAH") ? "SIAP" : "SAMA";
    return {
      line: r.line,
      name: r.name,
      nip: r.nip,
      member,
      status,
      wajib,
      sukarela,
      receiptNumbers: { wajib: `WJB-IMP2025-${member.memberNumber}`, sukarela: `SLD-IMP2025-${member.memberNumber}` },
    };
  });
}

export function summarizePlan(plan: PlanRow[]) {
  let siap = 0, sama = 0, cek = 0, tidakAda = 0, totalWajib = 0, totalSukarela = 0;
  for (const p of plan) {
    if (p.status === "SIAP") siap++;
    else if (p.status === "SAMA") sama++;
    else if (p.status === "CEK") cek++;
    else tidakAda++;
    if (p.wajib?.action === "TAMBAH") totalWajib += p.wajib.delta;
    if (p.sukarela?.action === "TAMBAH") totalSukarela += p.sukarela.delta;
  }
  return { siap, sama, cek, tidakAda, totalWajib: round2(totalWajib), totalSukarela: round2(totalSukarela) };
}
