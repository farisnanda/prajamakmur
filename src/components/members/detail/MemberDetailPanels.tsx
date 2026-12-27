import { Card, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { VoidCell } from "@/components/voiding/VoidCell";
import { formatDate as date, formatRupiah as rupiah } from "@/lib/format";

export type SavingsDetailRow = {
  id: string;
  receiptNumber: string;
  transactionType: string;
  amount: { toNumber(): number };
  transactionDate: Date;
  periodKey: string | null;
  voidedAt: Date | null;
};

export function Panel({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardTitle>{title}</CardTitle>
      {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      <div className="mt-5">{children}</div>
    </Card>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-slate-400">
      {children}
    </p>
  );
}

export function SavingsPanel({
  title,
  note,
  total,
  rows,
  footer,
  empty,
  voidCtx,
}: {
  voidCtx: { role: string; pending: Set<string> };
  title: string;
  note: string;
  total: number;
  rows: SavingsDetailRow[];
  footer?: React.ReactNode;
  empty: string;
}) {
  return (
    <Panel title={title} note={note}>
      <p className="text-xs font-medium tracking-wider text-slate-400 uppercase">
        Saldo
      </p>
      <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
        {rupiah(total)}
      </p>
      <div className="mt-6">
        {rows.length ? (
          <div className="overflow-x-auto">
            <Table className="min-w-[440px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Periode</TableHead>
                  <TableHead>Bukti</TableHead>
                  <TableHead className="text-right">Jumlah</TableHead>
                  <TableHead>Pembatalan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className={
                      row.voidedAt ? "text-slate-400 line-through" : undefined
                    }
                  >
                    <TableCell>{date(row.transactionDate)}</TableCell>
                    <TableCell>{row.periodKey?.split("~")[0] ?? "-"}</TableCell>
                    <TableCell className="text-xs text-slate-400">
                      {row.receiptNumber}
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold tabular-nums ${row.transactionType === "SETORAN" ? "text-slate-900" : "text-red-600"}`}
                    >
                      {row.transactionType === "SETORAN" ? "" : "-"}
                      {rupiah(row.amount.toNumber())}
                    </TableCell>
                    <TableCell className="no-underline">
                      <VoidCell
                        role={voidCtx.role}
                        targetType="SIMPANAN"
                        targetId={row.id}
                        voided={!!row.voidedAt}
                        pending={voidCtx.pending.has(row.id)}
                        summary={`${title}: ${row.transactionType === "SETORAN" ? "setoran" : "penarikan"} ${rupiah(row.amount.toNumber())} (${row.receiptNumber})`}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <Empty>{empty}</Empty>
        )}
        {rows.length > 0 && footer}
      </div>
    </Panel>
  );
}
