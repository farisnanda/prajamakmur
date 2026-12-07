import { Prisma } from "@prisma/client";
import { computeOpening, openingDrift, openingState } from "./openingBalance";

/*
 * Reports over the journal. Pure builders (summarizeBalances / buildBalanceSheet / buildCashFlow /
 * crossCheck) plus DB loaders. All money is Prisma.Decimal; nothing is hidden: an imbalance is
 * reported via seimbang=false + selisih, reversals are ordinary journals (both sides counted).
 */

type Decimal = Prisma.Decimal;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const ZERO = new Prisma.Decimal(0);
const dec = (v: Decimal | number | string) => new Prisma.Decimal(v);

export type AccountInfo = {
  code: string;
  name: string;
  category: "ASET" | "KEWAJIBAN" | "EKUITAS" | "PENDAPATAN" | "BEBAN";
  normalBalance: "DEBIT" | "KREDIT";
  reportType?: "NERACA" | "PHU";
  isActive?: boolean;
};
export type BalanceRow = { accountCode: string; debit: Decimal | number | string; credit: Decimal | number | string; date: Date };
export type Line = { code: string; name: string; group: AccountInfo["category"]; amount: Decimal };

export const SHU_ACCOUNT = "3105";
export const DEFAULT_CASH_CODES: readonly string[] = ["1101", "1102"];

/**
 * Natural balance per account code for rows dated <= asOf (instant): D-K for debit-normal accounts,
 * K-D for credit-normal. Unknown account codes throw (never silently dropped).
 */
export function summarizeBalances(rows: BalanceRow[], accounts: AccountInfo[], asOf: Date): Record<string, Decimal> {
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const out: Record<string, Decimal> = {};
  for (const a of accounts) out[a.code] = ZERO;
  for (const r of rows) {
    if (new Date(r.date).getTime() > asOf.getTime()) continue;
    const a = byCode.get(r.accountCode);
    if (!a) throw new Error(`Akun tidak dikenal di jurnal: ${r.accountCode}`);
    const net = dec(r.debit).minus(dec(r.credit));
    out[r.accountCode] = out[r.accountCode].plus(a.normalBalance === "DEBIT" ? net : net.negated());
  }
  return out;
}

export type BalanceSheet = {
  aset: Line[];
  kewajiban: Line[];
  ekuitas: Line[];
  /** Cumulative SHU = sum(K-D of PENDAPATAN) - sum(D-K of BEBAN) up to the date; no year-end close. Included in the 3105 line. */
  shu: Decimal;
  totalAset: Decimal;
  totalKewajibanEkuitas: Decimal;
  seimbang: boolean;
  /** totalAset - totalKewajibanEkuitas (0 when balanced). */
  selisih: Decimal;
  /** Set by loadBalanceSheet: an active (non-reversed) SALDO_AWAL journal exists. */
  openingPosted?: boolean;
  /** Set by loadBalanceSheet: migrated loans/savings exist that no active opening journal covers. */
  incompleteOpening?: boolean;
  /** Set by loadBalanceSheet: an opening journal is active but its auto lines no longer match the migrated data. */
  openingStale?: boolean;
  /** Set by loadBalanceSheet: ledger cash vs the stored cash_accounts balances (see KasRekonsiliasi). */
  kasRekonsiliasi?: KasRekonsiliasi;
};

export type KasRekonsiliasi = {
  /** Ledger balance of the cash codes (1101/1102 + mapped) as of the sheet date. */
  ledger: Decimal;
  /** SUM(cash_accounts.balance): the balances as they are now (not as of the sheet date). */
  subledger: Decimal;
  /** ledger - subledger; expected non-zero between release and backfill. */
  selisih: Decimal;
  /** Only comparable when the sheet date is today or later (subledger is a current balance). */
  berlaku: boolean;
};

export const MSG_OPENING_STALE =
  "Saldo awal sudah tidak sesuai data migrasi — batalkan lalu posting ulang di Pengaturan > Akuntansi > Saldo Awal";
export const MSG_OPENING_MISSING = "Saldo awal belum diposting / belum lengkap. Angka belum menggambarkan posisi sebenarnya.";

/** Opening-balance warnings shared by the Neraca page, the Arus Kas page and the Excel export. */
export function openingWarnings(sheet: Pick<BalanceSheet, "openingPosted" | "incompleteOpening" | "openingStale">): {
  kind: "missing" | "stale";
  message: string;
}[] {
  const out: { kind: "missing" | "stale"; message: string }[] = [];
  if (sheet.openingPosted === false || sheet.incompleteOpening) out.push({ kind: "missing", message: MSG_OPENING_MISSING });
  if (sheet.openingStale) out.push({ kind: "stale", message: MSG_OPENING_STALE });
  return out;
}

/**
 * Aset = sum(D-K) (contra accounts such as 1104/1202 therefore show negative and reduce the total);
 * Kewajiban/Ekuitas = sum(K-D). Zero-balance lines are omitted unless the account is active; 3105 always shown.
 */
export function buildBalanceSheet(balances: Record<string, Decimal>, accounts: AccountInfo[]): BalanceSheet {
  const aset: Line[] = [];
  const kewajiban: Line[] = [];
  const ekuitas: Line[] = [];
  let shu = ZERO;
  let has3105 = false;
  const sorted = [...accounts].sort((x, y) => (x.code < y.code ? -1 : x.code > y.code ? 1 : 0));
  for (const a of sorted) {
    const natural = balances[a.code] ?? ZERO;
    const raw = a.normalBalance === "DEBIT" ? natural : natural.negated(); // D-K
    if (a.category === "PENDAPATAN") shu = shu.plus(raw.negated());
    else if (a.category === "BEBAN") shu = shu.minus(raw);
  }
  const push = (list: Line[], a: AccountInfo, amount: Decimal) => {
    if (amount.isZero() && a.isActive === false && a.code !== SHU_ACCOUNT) return;
    list.push({ code: a.code, name: a.name, group: a.category, amount });
  };
  for (const a of sorted) {
    if (a.category === "PENDAPATAN" || a.category === "BEBAN") continue;
    const natural = balances[a.code] ?? ZERO;
    const raw = a.normalBalance === "DEBIT" ? natural : natural.negated();
    if (a.category === "ASET") push(aset, a, raw);
    else {
      let amount = raw.negated(); // K-D
      if (a.code === SHU_ACCOUNT) {
        amount = amount.plus(shu);
        has3105 = true;
      }
      push(a.category === "KEWAJIBAN" ? kewajiban : ekuitas, a, amount);
    }
  }
  if (!has3105) ekuitas.push({ code: SHU_ACCOUNT, name: "SHU Tahun Berjalan", group: "EKUITAS", amount: shu });
  const sum = (ls: Line[]) => ls.reduce((s, l) => s.plus(l.amount), ZERO);
  const totalAset = sum(aset);
  const totalKewajibanEkuitas = sum(kewajiban).plus(sum(ekuitas));
  const selisih = totalAset.minus(totalKewajibanEkuitas);
  return { aset, kewajiban, ekuitas, shu, totalAset, totalKewajibanEkuitas, seimbang: selisih.isZero(), selisih };
}

const GROUP_TITLES: Record<string, string> = {
  "11": "Aset Lancar",
  "12": "Aset Tetap",
  "21": "Kewajiban Jangka Pendek",
  "22": "Kewajiban Jangka Panjang",
  "31": "Ekuitas",
};
/** Consecutive lines grouped by the first two digits of the account code (shared by the page and the Excel export). */
export function groupLines(lines: Line[]): { title: string; lines: Line[] }[] {
  const groups: { title: string; lines: Line[] }[] = [];
  for (const l of lines) {
    const title = GROUP_TITLES[l.code.slice(0, 2)] ?? "Lainnya";
    const last = groups[groups.length - 1];
    if (last?.title === title) last.lines.push(l);
    else groups.push({ title, lines: [l] });
  }
  return groups;
}

export type CashRow = {
  journalId: string;
  accountCode: string;
  debit: Decimal | number | string;
  credit: Decimal | number | string;
  date: Date;
  cashFlowCategory?: "OPERASI" | "INVESTASI" | "PENDANAAN" | null;
};
export type CashDetail = { accountCode: string; name: string; amount: Decimal };
export type CashFlow = {
  operasi: Decimal;
  investasi: Decimal;
  pendanaan: Decimal;
  /** Cash movement in the period whose cash line has no cashFlowCategory (shown, never dropped). */
  tanpaKategori: Decimal;
  /** Total net cash movement in [from, to]: operasi + investasi + pendanaan + tanpaKategori. */
  kenaikan: Decimal;
  /** Cash balance before `from`. */
  saldoAwal: Decimal;
  saldoAkhir: Decimal;
  /** Cash account codes used; pass the same set to crossCheck. */
  cashCodes: string[];
  detail: { operasi: CashDetail[]; investasi: CashDetail[]; pendanaan: CashDetail[]; tanpaKategori: CashDetail[] };
};

export const MIXED_DETAIL_CODE = "CAMPURAN";
type Bucket = "operasi" | "investasi" | "pendanaan" | "tanpaKategori";
const bucketOf = (c: CashRow["cashFlowCategory"]): Bucket =>
  c === "OPERASI" ? "operasi" : c === "INVESTASI" ? "investasi" : c === "PENDANAAN" ? "pendanaan" : "tanpaKategori";

/**
 * Cash flow from ALL journal lines (journalId groups lines of a journal; rows after `to` are ignored).
 * Cash accounts = opts.cashCodes (default 1101/1102). Per category: sum(D-K) of cash lines in [from, to].
 * Detail: per journal, each non-cash (counter) line becomes a detail line keyed by its account code with
 * amount K-D (cash terms), in the category of the journal's cash lines; a journal whose cash lines span
 * several categories yields one CAMPURAN line per category (= its cash net) so detail always sums to the
 * category total. Journals with only cash lines (cash-to-cash transfers) net to zero and are skipped.
 */
export function buildCashFlow(
  rows: CashRow[],
  opts: { from: Date; to: Date; cashCodes?: readonly string[]; accounts?: Pick<AccountInfo, "code" | "name">[] },
): CashFlow {
  const cash = new Set(opts.cashCodes ?? DEFAULT_CASH_CODES);
  const names = new Map((opts.accounts ?? []).map((a) => [a.code, a.name]));
  const from = opts.from.getTime();
  const to = opts.to.getTime();
  const totals: Record<Bucket, Decimal> = { operasi: ZERO, investasi: ZERO, pendanaan: ZERO, tanpaKategori: ZERO };
  let saldoAwal = ZERO;

  const byJournal = new Map<string, CashRow[]>();
  for (const r of rows) {
    const t = new Date(r.date).getTime();
    if (t > to) continue;
    if (cash.has(r.accountCode) && t < from) saldoAwal = saldoAwal.plus(dec(r.debit)).minus(dec(r.credit));
    if (t < from) continue;
    const list = byJournal.get(r.journalId);
    if (list) list.push(r);
    else byJournal.set(r.journalId, [r]);
  }

  const detailMap: Record<Bucket, Map<string, Decimal>> = {
    operasi: new Map(),
    investasi: new Map(),
    pendanaan: new Map(),
    tanpaKategori: new Map(),
  };
  const addDetail = (b: Bucket, code: string, amount: Decimal) =>
    detailMap[b].set(code, (detailMap[b].get(code) ?? ZERO).plus(amount));

  for (const lines of byJournal.values()) {
    const cashLines = lines.filter((l) => cash.has(l.accountCode));
    if (cashLines.length === 0) continue;
    const counters = lines.filter((l) => !cash.has(l.accountCode));
    if (counters.length === 0) continue; // pure cash-to-cash transfer: nets to zero by definition
    const perBucket = new Map<Bucket, Decimal>();
    for (const l of cashLines) {
      const b = bucketOf(l.cashFlowCategory);
      const net = dec(l.debit).minus(dec(l.credit));
      totals[b] = totals[b].plus(net);
      perBucket.set(b, (perBucket.get(b) ?? ZERO).plus(net));
    }
    if (perBucket.size === 1) {
      const [b] = [...perBucket.keys()];
      for (const c of counters) addDetail(b, c.accountCode, dec(c.credit).minus(dec(c.debit)));
    } else {
      for (const [b, net] of perBucket) addDetail(b, MIXED_DETAIL_CODE, net);
    }
  }

  const toList = (b: Bucket): CashDetail[] =>
    [...detailMap[b].entries()]
      .filter(([, amount]) => !amount.isZero())
      .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
      .map(([accountCode, amount]) => ({
        accountCode,
        name: accountCode === MIXED_DETAIL_CODE ? "Campuran (beberapa kategori)" : (names.get(accountCode) ?? accountCode),
        amount,
      }));

  const kenaikan = totals.operasi.plus(totals.investasi).plus(totals.pendanaan).plus(totals.tanpaKategori);
  return {
    operasi: totals.operasi,
    investasi: totals.investasi,
    pendanaan: totals.pendanaan,
    tanpaKategori: totals.tanpaKategori,
    kenaikan,
    saldoAwal,
    saldoAkhir: saldoAwal.plus(kenaikan),
    cashCodes: [...cash],
    detail: {
      operasi: toList("operasi"),
      investasi: toList("investasi"),
      pendanaan: toList("pendanaan"),
      tanpaKategori: toList("tanpaKategori"),
    },
  };
}

/**
 * Closing cash of the cash flow must equal the cash accounts' balance in the balance sheet
 * (only meaningful when the sheet date == flow end date). selisih = saldoAkhir - cash balance.
 */
export function crossCheck(
  sheet: BalanceSheet,
  cashFlow: CashFlow,
  cashCodes: readonly string[] = cashFlow.cashCodes ?? DEFAULT_CASH_CODES,
): { ok: boolean; selisih: Decimal } {
  const cashBalance = sheet.aset.filter((l) => cashCodes.includes(l.code)).reduce((s, l) => s.plus(l.amount), ZERO);
  const selisih = cashFlow.saldoAkhir.minus(cashBalance);
  return { ok: selisih.isZero(), selisih };
}

const PAGE = 1000;

type GroupRow = { accountCode: string; _sum: { debit: Decimal | null; credit: Decimal | null } };
const sumRows = (groups: GroupRow[], date: Date, journalId: string): CashRow[] =>
  groups.map((g) => ({
    journalId,
    accountCode: g.accountCode,
    debit: g._sum.debit ?? ZERO,
    credit: g._sum.credit ?? ZERO,
    date,
  }));

/** Neraca per `asOf` (instant; use jakartaDayEnd). Includes every journal up to asOf, whatever its source. Aggregated in the DB (groupBy). */
export async function loadBalanceSheet(db: Db, asOf: Date): Promise<BalanceSheet> {
  const accounts: AccountInfo[] = await db.account.findMany();
  const groups: GroupRow[] = await db.journalDetail.groupBy({
    by: ["accountCode"],
    where: { journal: { transactionDate: { lte: asOf } } },
    _sum: { debit: true, credit: true },
  });
  const rows: BalanceRow[] = sumRows(groups, asOf, "agg");
  const sheet = buildBalanceSheet(summarizeBalances(rows, accounts, asOf), accounts);
  const activeId = (await openingState(db)).activeJournalId;
  const openingPosted = activeId !== null;
  // Always recompute the migrated-data opening: before posting it tells whether anything is uncovered,
  // after posting it detects drift (migrated loans/savings/payments changed since the opening was posted).
  const preview = await computeOpening(db, []);
  let incompleteOpening = false;
  let openingStale = false;
  if (!openingPosted) {
    const s = preview.autoSimpanan;
    incompleteOpening = !preview.autoPiutang.isZero() || !s.POKOK.isZero() || !s.WAJIB.isZero() || !s.SUKARELA.isZero();
  } else {
    const posted: { accountCode: string; debit: Decimal; credit: Decimal }[] = await db.journalDetail.findMany({
      where: { journalId: activeId },
      select: { accountCode: true, debit: true, credit: true },
    });
    openingStale = openingDrift(preview.lines, posted);
  }

  const cashAccounts: { accountCode: string | null; balance: Decimal }[] = await db.cashAccount.findMany({
    select: { accountCode: true, balance: true },
  });
  const cashCodes = cashCodesOf(cashAccounts);
  const ledgerCash = sheet.aset.filter((l) => cashCodes.includes(l.code)).reduce((s, l) => s.plus(l.amount), ZERO);
  const subledger = cashAccounts.reduce((s, c) => s.plus(dec(c.balance ?? 0)), ZERO);
  const kasRekonsiliasi: KasRekonsiliasi = {
    ledger: ledgerCash,
    subledger,
    selisih: ledgerCash.minus(subledger),
    berlaku: asOf.getTime() >= Date.now(),
  };
  return { ...sheet, openingPosted, incompleteOpening, openingStale, kasRekonsiliasi };
}

/** Cash account codes: defaults 1101/1102 plus every CashAccount.accountCode mapping. */
function cashCodesOf(cashAccounts: { accountCode: string | null }[]): string[] {
  const set = new Set<string>(DEFAULT_CASH_CODES);
  for (const c of cashAccounts) if (c.accountCode) set.add(c.accountCode);
  return [...set];
}

/**
 * Arus Kas for [from, to] (instants; use jakartaDayStart / jakartaDayEnd). Cash accounts: 1101/1102 plus
 * CashAccount.accountCode mappings. saldoAwal comes from a DB aggregate of cash lines before `from`; only
 * journals inside the period that touch a cash account are fetched (paged).
 */
export async function loadCashFlow(db: Db, from: Date, to: Date): Promise<CashFlow> {
  const [accounts, cashAccounts]: [AccountInfo[], { accountCode: string | null }[]] = await Promise.all([
    db.account.findMany(),
    db.cashAccount.findMany({ select: { accountCode: true } }),
  ]);
  const cashCodes = cashCodesOf(cashAccounts);
  const before: GroupRow[] = await db.journalDetail.groupBy({
    by: ["accountCode"],
    where: { accountCode: { in: cashCodes }, journal: { transactionDate: { lt: from } } },
    _sum: { debit: true, credit: true },
  });
  const rows: CashRow[] = sumRows(before, new Date(from.getTime() - 1), "__saldoAwal__");
  let cursor: string | undefined;
  for (;;) {
    const page: {
      id: string;
      journalId: string;
      accountCode: string;
      debit: Decimal;
      credit: Decimal;
      cashFlowCategory: CashRow["cashFlowCategory"];
      journal: { transactionDate: Date };
    }[] = await db.journalDetail.findMany({
      where: {
        journal: {
          transactionDate: { gte: from, lte: to },
          details: { some: { accountCode: { in: cashCodes } } },
        },
      },
      select: {
        id: true,
        journalId: true,
        accountCode: true,
        debit: true,
        credit: true,
        cashFlowCategory: true,
        journal: { select: { transactionDate: true } },
      },
      orderBy: { id: "asc" },
      take: PAGE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    });
    for (const d of page)
      rows.push({
        journalId: d.journalId,
        accountCode: d.accountCode,
        debit: d.debit,
        credit: d.credit,
        date: d.journal.transactionDate,
        cashFlowCategory: d.cashFlowCategory,
      });
    if (page.length < PAGE) break;
    cursor = page[page.length - 1].id;
  }
  return buildCashFlow(rows, { from, to, cashCodes, accounts });
}
