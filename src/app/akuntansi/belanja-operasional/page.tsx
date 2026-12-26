import { ChevronLeft, ChevronRight } from "lucide-react";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountingEntryModal } from "@/components/accounting/AccountingEntryModal";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/server/auth";
import { prisma } from "@/server/prisma";
import { ledgerMessageByCode } from "@/server/ledger/errors";
import { EXPENSE_LABELS, FUND_CATEGORIES, FUNDS, isFundCategory } from "@/server/ledger/funds";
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
import { TableEmpty } from "@/components/shared/TableEmpty";
import { VoidCell } from "@/components/voiding/VoidCell";
import { loadPendingIds } from "@/server/voiding/requests";
const SIZE = 25;
const rp = (v: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(v);
const labels = EXPENSE_LABELS;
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
    category?: string;
    accountId?: string;
  }>;
}) {
  const s = await getServerSession(authOptions);
  if (!s) redirect("/login");
  if (s.user.role === "ANGGOTA") redirect("/dashboard");
  const q = await searchParams;
  const from = q.from ? new Date(`${q.from}T00:00:00`) : undefined,
    to = q.to ? new Date(`${q.to}T23:59:59.999`) : undefined;
  const where = {
    accountId: q.accountId || undefined,
    category: Object.keys(labels).includes(q.category ?? "")
      ? (q.category as never)
      : undefined,
    transactionDate: from || to ? { gte: from, lte: to } : undefined,
    OR: q.q
      ? [
          { description: { contains: q.q, mode: "insensitive" as const } },
          { expenseNumber: { contains: q.q, mode: "insensitive" as const } },
          { recipient: { contains: q.q, mode: "insensitive" as const } },
        ]
      : undefined,
  };
  const requested = Math.max(1, parseInt(q.page ?? "1") || 1);
  const [accounts, count, total, fundSums] = await Promise.all([
    prisma.cashAccount.findMany({
      select: { id: true, name: true, balance: true },
      orderBy: { name: "asc" },
    }),
    prisma.operationalExpense.count({ where }),
    prisma.operationalExpense.aggregate({ where: { ...where, voidedAt: null }, _sum: { amount: true } }),
    prisma.journalDetail.groupBy({
      by: ["accountCode"],
      where: { accountCode: { in: FUND_CATEGORIES.map((c) => FUNDS[c].accountCode) } },
      _sum: { debit: true, credit: true },
    }),
  ]);
  const funds = FUND_CATEGORIES.map((c) => {
    const row = fundSums.find((r) => r.accountCode === FUNDS[c].accountCode);
    const bal = (row?._sum.credit?.toNumber() ?? 0) - (row?._sum.debit?.toNumber() ?? 0);
    return { category: c as string, label: FUNDS[c].label, balance: Math.max(0, bal) };
  });
  const pages = Math.max(1, Math.ceil(count / SIZE));
  const page = Math.min(requested, pages);
  const expenses = await prisma.operationalExpense.findMany({
    where,
    select: {
      id: true,
      transactionDate: true,
      category: true,
      description: true,
      amount: true,
      voidedAt: true,
      account: { select: { name: true } },
    },
    orderBy: { transactionDate: "desc" },
    skip: (page - 1) * SIZE,
    take: SIZE,
  });
  const pendingVoid = await loadPendingIds(prisma, "BELANJA", expenses.map((e) => e.id));
  return (
    <>
      <AppSidebar />
      <Topbar
        user={s.user}
        title="Belanja Operasional"
        subtitle="Pengeluaran operasional berdasarkan sumber kas"
      />
      <PageMain>
        {q.error && (
          <Alert variant="error" className="mb-5">
            {q.error === "cash"
              ? "Saldo kas tidak mencukupi untuk transaksi ini."
              : q.error === "fund"
                ? "Saldo dana tidak mencukupi. Isi saldo awal dana di Pengaturan > Akuntansi > Saldo Awal, atau kurangi jumlahnya."
                : q.error === "ledger"
                ? `Transaksi dibatalkan: ${ledgerMessageByCode(q.code) ?? "jurnal gagal dicatat."}`
                : "Data belum valid. Periksa kembali isian Anda."}
          </Alert>
        )}
        <div className="rounded-2xl bg-primary p-6 text-white">
          <p className="text-sm text-blue-100">Total Belanja Operasional</p>
          <p className="mt-2 text-3xl font-bold">
            {rp(total._sum.amount?.toNumber() ?? 0)}
          </p>
        </div>
        <Card padding="none" bordered={false} className="mt-6 p-7">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold">Riwayat Belanja</h3>
              <p className="text-sm text-muted-foreground">
                25 transaksi per halaman
              </p>
            </div>
            <AccountingEntryModal
              kind="expense"
              funds={funds}
              accounts={accounts.map((a) => ({
                id: a.id,
                name: a.name,
                balance: a.balance.toNumber(),
              }))}
            />
          </div>
          <form className="mt-5 grid grid-cols-6 gap-3">
            <Input
              name="q"
              defaultValue={q.q}
              placeholder="Cari keterangan / penerima"
              size="compact"
              surface="plain"
              className="col-span-2"
            />
            <Input
              name="from"
              type="date"
              defaultValue={q.from}
              size="compact"
              surface="plain"
            />
            <Input
              name="to"
              type="date"
              defaultValue={q.to}
              size="compact"
              surface="plain"
            />
            <Select
              name="category"
              defaultValue={q.category ?? ""}
              size="compact"
              surface="plain"
            >
              <option value="">Semua kategori</option>
              {Object.entries(labels).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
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
            <Button variant="dark" className="col-start-6">
              Terapkan
            </Button>
          </form>
          <Table className="mt-5">
            <TableHeader>
              <TableRow>
                <TableHead>Tanggal</TableHead>
                <TableHead>Kategori</TableHead>
                <TableHead>Sumber Kas</TableHead>
                <TableHead>Keterangan</TableHead>
                <TableHead className="text-right">Nominal</TableHead>
                <TableHead>Pembatalan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((e) => (
                <TableRow key={e.id} className={e.voidedAt ? "text-slate-400 line-through" : undefined}>
                  <TableCell>
                    {new Intl.DateTimeFormat("id-ID").format(e.transactionDate)}
                  </TableCell>
                  <TableCell>
                    {labels[e.category]}
                    {isFundCategory(e.category) && (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                        Dana
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{e.account.name}</TableCell>
                  <TableCell>{e.description}</TableCell>
                  <TableCell className="text-right font-bold">
                    {rp(e.amount.toNumber())}
                  </TableCell>
                  <TableCell className="no-underline">
                    <VoidCell
                      role={s.user.role}
                      targetType="BELANJA"
                      targetId={e.id}
                      voided={!!e.voidedAt}
                      pending={pendingVoid.has(e.id)}
                      summary={`Belanja ${labels[e.category]} ${rp(e.amount.toNumber())}: ${e.description}`}
                    />
                  </TableCell>
                </TableRow>
              ))}
              {!expenses.length && (
                <TableEmpty colSpan={6}>
                  Belum ada belanja operasional.
                </TableEmpty>
              )}
            </TableBody>
          </Table>
          <div className="mt-5 flex justify-between border-t pt-5">
            <p className="text-sm text-muted-foreground">
              Halaman {page} dari {pages} · {count} transaksi
            </p>
            <div className="flex gap-2">
              <Link
                href={`/akuntansi/belanja-operasional?page=${Math.max(1, page - 1)}`}
                className={`flex h-9 items-center gap-1 rounded-lg border px-3 text-sm ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}
              >
                <ChevronLeft size={15} />
                Sebelumnya
              </Link>
              <Link
                href={`/akuntansi/belanja-operasional?page=${Math.min(pages, page + 1)}`}
                className={`flex h-9 items-center gap-1 rounded-lg border px-3 text-sm ${page >= pages ? "pointer-events-none opacity-40" : ""}`}
              >
                Berikutnya
                <ChevronRight size={15} />
              </Link>
            </div>
          </div>
        </Card>
      </PageMain>
    </>
  );
}
