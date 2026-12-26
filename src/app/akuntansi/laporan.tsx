import type { Prisma } from "@prisma/client";
import Link from "next/link";
import { firstParam } from "@/lib/listing";
import { formatRp } from "@/server/ledger/format";
import { parseReportDate } from "@/server/ledger/period";
import { type BalanceSheet, openingWarnings } from "@/server/ledger/reports";

export type SearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

/** Money with cents only when present; negatives in parentheses; zero as "0" (see formatRp). */
export function rp(v: Prisma.Decimal | number): string {
  return formatRp(v);
}

/** First value of a repeated/absent query key, validated as a calendar date; "" when absent, null when present but invalid. */
export function dateParam(value: string | string[] | undefined): string | null {
  const v = firstParam(value);
  if (v === "") return "";
  return parseReportDate(v);
}

export const field = "h-11 rounded-xl border px-3 text-sm";

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
      {children}
    </p>
  );
}

export function Alert({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="mt-5 rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm text-red-800 print:border-red-600"
    >
      <p className="font-bold">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}

/** Opening-balance alerts (missing/incomplete and stale), shared by Neraca and Laporan Arus Kas. */
export function OpeningAlerts({ sheet }: { sheet: BalanceSheet }) {
  return (
    <>
      {openingWarnings(sheet).map((w) => (
        <Alert
          key={w.kind}
          title={
            w.kind === "stale"
              ? "Saldo awal sudah tidak sesuai"
              : "Saldo awal belum diposting / belum lengkap"
          }
        >
          {w.message}.{" "}
          <Link
            href="/pengaturan/akuntansi/saldo-awal"
            className="font-bold underline"
          >
            Buka Saldo Awal
          </Link>
        </Alert>
      ))}
    </>
  );
}

/** Reconciliation of ledger cash against the cash accounts' stored balances: labelled line, alert on a difference. */
export function KasRekonsiliasiInfo({ sheet }: { sheet: BalanceSheet }) {
  const k = sheet.kasRekonsiliasi;
  if (!k) return null;
  if (!k.berlaku)
    return (
      <p className="mt-3 text-sm text-muted-foreground">
        Rekonsiliasi dengan saldo rekening kas hanya ditampilkan untuk tanggal
        hari ini atau setelahnya.
      </p>
    );
  return (
    <>
      {!k.selisih.isZero() && (
        <Alert title="Kas buku besar berbeda dari saldo rekening kas">
          Kas buku besar berbeda dari saldo rekening kas sebesar{" "}
          <span className="font-bold tabular-nums">Rp {rp(k.selisih)}</span>.
          Ini wajar sebelum backfill jurnal dijalankan (transaksi lama belum
          terjurnal) atau bila ada rekening kas yang belum dipetakan di
          Pengaturan &gt; Akuntansi.
        </Alert>
      )}
      <p className="mt-3 text-sm text-muted-foreground">
        Rekonsiliasi kas: buku besar{" "}
        <span className="font-bold text-slate-700 tabular-nums">
          Rp {rp(k.ledger)}
        </span>
        , saldo rekening kas{" "}
        <span className="font-bold text-slate-700 tabular-nums">
          Rp {rp(k.subledger)}
        </span>
        , selisih{" "}
        <span className="font-bold text-slate-700 tabular-nums">
          Rp {rp(k.selisih)}
        </span>
        .
      </p>
    </>
  );
}
