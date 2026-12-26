import { VoidCell } from "@/components/voiding/VoidCell";
import { loadPendingIds } from "@/server/voiding/requests";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { BulkMandatorySavingsForm } from "@/components/savings/BulkMandatorySavingsForm";
import { SavingsEntryModal } from "@/components/savings/SavingsEntryModal";
import { missingPrincipalWhere } from "@/server/principalSavings";
import { authOptions } from "@/server/auth";
import { prisma } from "@/server/prisma";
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
import { StatCard } from "@/components/shared/StatCard";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TableEmpty } from "@/components/shared/TableEmpty";

const SIZE = 25,
  labels = { POKOK: "Pokok", WAJIB: "Wajib", SUKARELA: "Sukarela" };
const rupiah = (v: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(v);
type Filters = {
  q?: string;
  from?: string;
  to?: string;
  savingsType?: string;
  transactionType?: string;
  success?: string;
  created?: string;
  skipped?: string;
  page?: string;
};

export async function SavingsLedger({
  type,
  filters,
}: {
  type?: "POKOK" | "WAJIB" | "SUKARELA";
  filters: Filters;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role === "ANGGOTA") redirect("/dashboard");
  const q = filters.q?.trim() ?? "",
    validType = ["POKOK", "WAJIB", "SUKARELA"].includes(
      filters.savingsType ?? "",
    )
      ? (filters.savingsType as keyof typeof labels)
      : undefined,
    trxType = ["SETORAN", "PENARIKAN"].includes(filters.transactionType ?? "")
      ? (filters.transactionType as "SETORAN" | "PENARIKAN")
      : undefined;
  const from = filters.from ? new Date(`${filters.from}T00:00:00`) : undefined,
    to = filters.to ? new Date(`${filters.to}T23:59:59.999`) : undefined;
  const where = {
    savingsType: type ?? validType,
    transactionType: trxType,
    transactionDate: from || to ? { gte: from, lte: to } : undefined,
    member: q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" as const } },
            { memberNumber: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : undefined,
  };
  const requested = Math.max(1, Number(filters.page) || 1);
  const [count, totals, members] = await Promise.all([
    prisma.savingsTransaction.count({ where }),
    prisma.savingsTransaction.groupBy({
      by: ["transactionType"],
      where: { savingsType: type, voidedAt: null },
      _sum: { amount: true },
    }),
    prisma.member.findMany({
      // Simpanan pokok sekali per anggota: tampilkan yang belum punya saja.
      where: type === "POKOK" ? missingPrincipalWhere : { isActive: true },
      select: {
        id: true,
        name: true,
        memberNumber: true,
        employmentStatus: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(count / SIZE)),
    page = Math.min(requested, pages);
  const transactions = await prisma.savingsTransaction.findMany({
    where,
    select: {
      id: true,
      transactionDate: true,
      savingsType: true,
      transactionType: true,
      amount: true,
      periodKey: true,
      voidedAt: true,
      member: { select: { name: true, memberNumber: true } },
    },
    orderBy: { transactionDate: "desc" },
    skip: (page - 1) * SIZE,
    take: SIZE,
  });
  const pendingVoid = await loadPendingIds(prisma, "SIMPANAN", transactions.map((t) => t.id));
  const deposits =
      totals
        .find((x) => x.transactionType === "SETORAN")
        ?._sum.amount?.toNumber() ?? 0,
    withdrawals =
      totals
        .find((x) => x.transactionType === "PENARIKAN")
        ?._sum.amount?.toNumber() ?? 0,
    title = type ? `Simpanan ${labels[type]}` : "Semua Simpanan";
  const href = (p: number) => {
    const x = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (
        v &&
        k !== "page" &&
        k !== "success" &&
        k !== "created" &&
        k !== "skipped"
      )
        x.set(k, v);
    });
    x.set("page", String(p));
    return `?${x}`;
  };
  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title={title}
        subtitle="Ledger transaksi simpanan anggota"
      />
      <PageMain>
        {filters.success && (
          <Alert variant="success" className="mb-5 rounded-xl font-bold">
            {filters.success === "batch"
              ? `${Number(filters.created) || 0} transaksi berhasil dicatat.${
                  Number(filters.skipped) > 0
                    ? ` ${Number(filters.skipped)} anggota dilewati karena sudah tercatat.`
                    : ""
                }`
              : "Transaksi berhasil dicatat."}
          </Alert>
        )}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Total Simpanan"
            value={rupiah(deposits - withdrawals)}
          />
          <StatCard label="Total Setoran" value={rupiah(deposits)} />
          <StatCard label="Total Penarikan" value={rupiah(withdrawals)} />
        </section>
        <Card padding="none" bordered={false} className="mt-6 p-7">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold">Transaksi {title}</h3>
              <p className="text-sm text-muted-foreground">
                25 transaksi per halaman
              </p>
            </div>
            {type === "WAJIB" ? (
              <BulkMandatorySavingsForm members={members} />
            ) : type === "POKOK" ? (
              <div className="flex flex-wrap gap-3">
                <BulkMandatorySavingsForm members={members} kind="POKOK" />
                <SavingsEntryModal type="POKOK" members={members} />
              </div>
            ) : type ? (
              <SavingsEntryModal
                type={type as "POKOK" | "SUKARELA"}
                members={members}
              />
            ) : null}
          </div>
          <form className="mt-6 grid grid-cols-6 gap-3">
            <Input
              name="q"
              defaultValue={q}
              size="compact"
              surface="plain"
              className="col-span-2"
              placeholder="Cari nama atau nomor anggota"
            />
            <Input
              name="from"
              type="date"
              defaultValue={filters.from}
              size="compact"
              surface="plain"
            />
            <Input
              name="to"
              type="date"
              defaultValue={filters.to}
              size="compact"
              surface="plain"
            />
            {!type ? (
              <Select
                name="savingsType"
                defaultValue={validType ?? ""}
                size="compact"
                surface="plain"
              >
                <option value="">Semua jenis</option>
                <option value="POKOK">Pokok</option>
                <option value="WAJIB">Wajib</option>
                <option value="SUKARELA">Sukarela</option>
              </Select>
            ) : (
              <Select
                name="transactionType"
                defaultValue={trxType ?? ""}
                size="compact"
                surface="plain"
              >
                <option value="">Semua transaksi</option>
                <option value="SETORAN">Setoran</option>
                <option value="PENARIKAN">Penarikan</option>
              </Select>
            )}
            <Button variant="dark">Terapkan</Button>
          </form>
          <div className="mt-6 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Anggota</TableHead>
                  <TableHead>Tanggal</TableHead>
                  <TableHead>Jenis</TableHead>
                  <TableHead>Transaksi</TableHead>
                  <TableHead>Periode</TableHead>
                  <TableHead className="text-right">Nominal</TableHead>
                  <TableHead>Pembatalan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((t) => (
                  <TableRow key={t.id} className={t.voidedAt ? "text-slate-400 line-through" : undefined}>
                    <TableCell>
                      <b>{t.member.name}</b>
                      <p className="text-xs text-slate-400">
                        {t.member.memberNumber}
                      </p>
                    </TableCell>
                    <TableCell>
                      {new Intl.DateTimeFormat("id-ID").format(
                        t.transactionDate,
                      )}
                    </TableCell>
                    <TableCell>{labels[t.savingsType]}</TableCell>
                    <TableCell>
                      {t.transactionType === "SETORAN"
                        ? "Setoran"
                        : "Penarikan"}
                    </TableCell>
                    <TableCell>{t.periodKey?.split("~")[0] ?? "-"}</TableCell>
                    <TableCell className="text-right font-bold">
                      {rupiah(t.amount.toNumber())}
                    </TableCell>
                    <TableCell className="no-underline">
                      <VoidCell
                        role={session.user.role}
                        targetType="SIMPANAN"
                        targetId={t.id}
                        voided={!!t.voidedAt}
                        pending={pendingVoid.has(t.id)}
                        summary={`${t.transactionType === "SETORAN" ? "Setoran" : "Penarikan"} ${labels[t.savingsType]} ${rupiah(t.amount.toNumber())} - ${t.member.name}`}
                      />
                    </TableCell>
                  </TableRow>
                ))}
                {!transactions.length && (
                  <TableEmpty colSpan={7}>Belum ada transaksi.</TableEmpty>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="mt-5 flex justify-between border-t pt-5">
            <p className="text-sm text-muted-foreground">
              Halaman {page} dari {pages} · {count} transaksi
            </p>
            <div className="flex gap-2">
              <Link
                href={href(page - 1)}
                className={`rounded-lg border px-3 py-2 text-sm ${page <= 1 ? "pointer-events-none opacity-40" : ""}`}
              >
                Sebelumnya
              </Link>
              <Link
                href={href(page + 1)}
                className={`rounded-lg border px-3 py-2 text-sm ${page >= pages ? "pointer-events-none opacity-40" : ""}`}
              >
                Berikutnya
              </Link>
            </div>
          </div>
        </Card>
      </PageMain>
    </>
  );
}
