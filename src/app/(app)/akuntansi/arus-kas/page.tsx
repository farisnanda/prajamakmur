import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { AccountingEntryModal } from "@/components/accounting/AccountingEntryModal";
import { Topbar } from "@/components/layout/Topbar";
import { requirePageSession } from "@/lib/auth";
import { formatDateShort, formatRupiah as rp } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { ledgerMessageByCode } from "@/lib/ledger/errors";
import { PageMain } from "@/components/shared/PageMain";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DownloadExcelButton } from "@/components/shared/DownloadExcelButton";
import { TableEmpty } from "@/components/shared/TableEmpty";
import { VoidCell } from "@/components/voiding/VoidCell";
import { loadPendingIds, resolveCashRowTargets } from "@/lib/voiding/requests";
const SIZE = 25;
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    error?: string;
    code?: string;
    q?: string;
    from?: string;
    to?: string;
    accountId?: string;
    type?: string;
  }>;
}) {
  const s = await requirePageSession({ disallowRoles: ["ANGGOTA"] });
  const q = await searchParams;
  const from = q.from ? new Date(`${q.from}T00:00:00`) : undefined;
  const to = q.to ? new Date(`${q.to}T23:59:59.999`) : undefined;
  const where = {
    accountId: q.accountId || undefined,
    type: ["INFLOW", "OUTFLOW"].includes(q.type ?? "")
      ? (q.type as "INFLOW" | "OUTFLOW")
      : undefined,
    transactionDate: from || to ? { gte: from, lte: to } : undefined,
    OR: q.q
      ? [
          { description: { contains: q.q, mode: "insensitive" as const } },
          { reference: { contains: q.q, mode: "insensitive" as const } },
        ]
      : undefined,
  };
  const requested = Math.max(1, parseInt(q.page ?? "1") || 1);
  const [accounts, count] = await Promise.all([
    prisma.cashAccount.findMany({
      select: { id: true, name: true, balance: true },
      orderBy: { name: "asc" },
    }),
    prisma.cashTransaction.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(count / SIZE));
  const page = Math.min(requested, pages);
  const txs = await prisma.cashTransaction.findMany({
    where,
    select: {
      id: true,
      reference: true,
      transactionDate: true,
      type: true,
      amount: true,
      description: true,
      account: { select: { name: true } },
    },
    orderBy: { transactionDate: "desc" },
    skip: (page - 1) * SIZE,
    take: SIZE,
  });
  const targets = await resolveCashRowTargets(prisma, txs);
  const idsOf = (type: "SIMPANAN" | "KAS_MANUAL" | "BELANJA") =>
    [...targets.values()].flatMap((t) => (t.kind === "void" && t.targetType === type ? [t.targetId] : []));
  const pendingVoid = new Set([
    ...(await loadPendingIds(prisma, "SIMPANAN", idsOf("SIMPANAN"))),
    ...(await loadPendingIds(prisma, "KAS_MANUAL", idsOf("KAS_MANUAL"))),
    ...(await loadPendingIds(prisma, "BELANJA", idsOf("BELANJA"))),
  ]);
  const options = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    balance: a.balance.toNumber(),
  }));
  return (
    <>
      <Topbar
        user={s.user}
        title="Arus Kas"
        subtitle="Saldo dan pencatatan seluruh rekening kas koperasi"
      />
      <PageMain>
        {q.error && (
          <Alert variant="error" className="mb-5">
            {q.error === "cash"
              ? "Saldo kas tidak mencukupi untuk transaksi ini."
              : q.error === "ledger"
                ? `Transaksi dibatalkan: ${ledgerMessageByCode(q.code) ?? "jurnal gagal dicatat."}`
                : "Data belum valid. Periksa kembali isian Anda."}
          </Alert>
        )}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {accounts.map((a) => (
            <div key={a.id} className="rounded-2xl bg-card p-5 shadow-sm">
              <p className="text-sm text-muted-foreground">{a.name}</p>
              <p className="mt-2 text-xl font-bold">
                {rp(a.balance.toNumber())}
              </p>
            </div>
          ))}
        </section>
        <Card padding="none" bordered={false} className="mt-6 p-7">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold">Riwayat Arus Kas</h3>
              <p className="text-sm text-muted-foreground">
                25 transaksi per halaman
              </p>
            </div>
            <AccountingEntryModal kind="cash" accounts={options} />
          </div>
          <form className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <Input
              name="q"
              defaultValue={q.q}
              placeholder="Cari keterangan / referensi"
              size="compact"
              surface="plain"
              className="sm:col-span-2"
            />
            <Input
              name="from"
              type="date"
              defaultValue={q.from}
              aria-label="Dari tanggal"
              size="compact"
              surface="plain"
            />
            <Input
              name="to"
              type="date"
              defaultValue={q.to}
              aria-label="Sampai tanggal"
              size="compact"
              surface="plain"
            />
            <Select
              name="accountId"
              defaultValue={q.accountId ?? ""}
              size="compact"
              surface="plain"
            >
              <option value="">Semua kas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
            <Select
              name="type"
              defaultValue={q.type ?? ""}
              size="compact"
              surface="plain"
            >
              <option value="">Semua jenis</option>
              <option value="INFLOW">Kas masuk</option>
              <option value="OUTFLOW">Kas keluar</option>
            </Select>
            <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2 lg:col-span-6">
              <Button variant="dark">Terapkan</Button>
              <DownloadExcelButton
                path="/akuntansi/arus-kas/export"
                fields={["q", "from", "to", "accountId", "type"]}
              />
            </div>
          </form>
          <Table className="mt-5">
            <TableHeader>
              <TableRow>
                <TableHead>Tanggal</TableHead>
                <TableHead>Kas</TableHead>
                <TableHead>Jenis</TableHead>
                <TableHead>Keterangan</TableHead>
                <TableHead className="text-right">Nominal</TableHead>
                <TableHead>Pembatalan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {txs.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{formatDateShort(t.transactionDate)}</TableCell>
                  <TableCell>{t.account.name}</TableCell>
                  <TableCell>
                    {t.type === "INFLOW" ? "Masuk" : "Keluar"}
                  </TableCell>
                  <TableCell>{t.description}</TableCell>
                  <TableCell
                    className={`text-right font-bold ${t.type === "INFLOW" ? "text-emerald-700" : "text-red-700"}`}
                  >
                    {rp(t.amount.toNumber())}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const target = targets.get(t.reference);
                      if (!target) return null;
                      if (target.kind === "note")
                        return <span className="text-xs text-muted-foreground">{target.text}</span>;
                      return (
                        <VoidCell
                          role={s.user.role}
                          targetType={target.targetType}
                          targetId={target.targetId}
                          voided={target.voided}
                          pending={pendingVoid.has(target.targetId)}
                          summary={`Kas ${t.type === "INFLOW" ? "masuk" : "keluar"} ${rp(t.amount.toNumber())}: ${t.description}`}
                        />
                      );
                    })()}
                  </TableCell>
                </TableRow>
              ))}
              {!txs.length && (
                <TableEmpty colSpan={6}>Belum ada transaksi.</TableEmpty>
              )}
            </TableBody>
          </Table>
          <Pager
            page={page}
            pages={pages}
            base="/akuntansi/arus-kas"
            filters={q}
          />
        </Card>
      </PageMain>
    </>
  );
}
function Pager({
  page,
  pages,
  base,
  filters,
}: {
  page: number;
  pages: number;
  base: string;
  filters: Record<string, string | undefined>;
}) {
  const href = (p: number) => {
    const x = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && k !== "page") x.set(k, v);
    });
    x.set("page", String(p));
    return `${base}?${x}`;
  };
  return (
    <div className="mt-5 flex justify-between border-t pt-5">
      <p className="text-sm text-muted-foreground">
        Halaman {page} dari {pages}
      </p>
      <div className="flex gap-2">
        <Link
          aria-disabled={page <= 1}
          href={href(Math.max(1, page - 1))}
          className={`flex h-9 items-center gap-1 rounded-lg border px-3 text-sm ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}
        >
          <ChevronLeft size={15} />
          Sebelumnya
        </Link>
        <Link
          aria-disabled={page >= pages}
          href={href(Math.min(pages, page + 1))}
          className={`flex h-9 items-center gap-1 rounded-lg border px-3 text-sm ${page >= pages ? "pointer-events-none opacity-40" : ""}`}
        >
          Berikutnya
          <ChevronRight size={15} />
        </Link>
      </div>
    </div>
  );
}
