/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;

/** Salin dalam: Date disalin, objek bukan-polos (mis. Decimal, yang tak dapat diubah) dipakai bersama. */
function clone<T>(v: T): T {
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (Array.isArray(v)) return v.map(clone) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) as T;
  return v;
}

/** DB palsu: tabel in-memory dengan operasi Prisma yang dipakai pelaksana. */
export function makeDb(seed: Partial<Record<string, Row[]>> = {}) {
  const t: Record<string, Row[]> = {
    savingsTransaction: [], cashTransaction: [], cashAccount: [], operationalExpense: [], journal: [], voidRequest: [], ...seed,
  } as any;
  let n = 0;
  const match = (r: Row, where: Row): boolean =>
    Object.entries(where).every(([k, v]) => {
      if (k === "sourceType_sourceId") return r.sourceType === (v as any).sourceType && r.sourceId === (v as any).sourceId;
      if (v && typeof v === "object" && !(v instanceof Date)) {
        if ("in" in (v as any)) return (v as any).in.includes(r[k]);
        if ("gte" in (v as any)) return Number(r[k]) >= Number((v as any).gte);
      }
      return r[k] === v;
    });
  const table = (name: string) => ({
    findUnique: async ({ where, include }: any) => {
      const r = t[name].find((x) => match(x, where));
      return r ? { ...r, ...(include?.details ? { details: r.details ?? [] } : {}) } : null;
    },
    findMany: async ({ where = {} }: any = {}) => t[name].filter((x) => match(x, where)),
    updateMany: async ({ where, data }: any) => {
      const rows = t[name].filter((x) => match(x, where));
      for (const r of rows)
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === "object" && ("increment" in (v as any) || "decrement" in (v as any)))
            r[k] = Number(r[k]) + Number((v as any).increment ?? -(v as any).decrement);
          else r[k] = v;
        }
      return { count: rows.length };
    },
    create: async ({ data }: any) => {
      if (name === "journal") {
        if (t.journal.some((j) => j.referenceNo === data.referenceNo || (j.sourceType === data.sourceType && j.sourceId === data.sourceId)))
          throw Object.assign(new Error("dup"), { code: "P2002" });
        const row = { id: `j${++n}`, ...data, details: data.details.create };
        t.journal.push(row);
        return row;
      }
      const row = { id: `${name}${++n}`, ...(name === "voidRequest" ? { status: "MENUNGGU" } : {}), ...data };
      t[name].push(row);
      return row;
    },
  });
  const db: any = { t };
  // Meniru rollback: keadaan dipulihkan bila fungsi melempar.
  db.$transaction = async (fn: (tx: any) => Promise<any>) => {
    const snap = clone(t);
    try {
      return await fn(db);
    } catch (error) {
      for (const k of Object.keys(t)) t[k].splice(0, t[k].length, ...snap[k]);
      throw error;
    }
  };
  for (const name of Object.keys(t)) db[name] = table(name);
  return db;
}

