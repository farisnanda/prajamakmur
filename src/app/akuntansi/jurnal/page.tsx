import type { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { Pagination } from "@/components/shared/Pagination";
import { authOptions } from "@/lib/auth";
import { formatRp } from "@/lib/ledger/format";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import {
  clampPage,
  dateRange,
  firstParam,
  pageWindow,
  parsePage,
} from "@/lib/listing";
import { prisma } from "@/lib/prisma";
import { PageMain } from "@/components/shared/PageMain";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const rp = (v: Prisma.Decimal) => (v.isZero() ? "" : formatRp(v));
const day = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeZone: "Asia/Jakarta",
});

type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: Params }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!REPORT_ROLES.includes(session.user.role)) redirect("/dashboard");

  const raw = await searchParams;
  const search = firstParam(raw.q);
  const from = firstParam(raw.from);
  const to = firstParam(raw.to);
  const where = {
    transactionDate: dateRange(from, to),
    OR: search
      ? [
          { referenceNo: { contains: search, mode: "insensitive" as const } },
          { description: { contains: search, mode: "insensitive" as const } },
        ]
      : undefined,
  };

  const total = await prisma.journal.count({ where });
  const page = clampPage(parsePage(raw.page), total);
  const journals = await prisma.journal.findMany({
    where,
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    ...pageWindow(page),
    include: {
      details: {
        include: { account: { select: { name: true } } },
        orderBy: [{ debit: "desc" }, { accountCode: "asc" }],
      },
    },
  });

  const query = { q: search, from, to };

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Jurnal"
        subtitle="Catatan jurnal otomatis dari seluruh transaksi uang"
      />
      <PageMain>
        <Card bordered={false}>
          <h3 className="text-lg font-bold">Jurnal Umum</h3>
          <p className="text-sm text-slate-500">
            Hanya baca. Koreksi dilakukan dengan jurnal balik. 25 jurnal per
            halaman.
          </p>
          <form className="mt-5 grid gap-3 sm:grid-cols-4">
            <Input
              name="q"
              defaultValue={search}
              placeholder="Cari referensi / keterangan"
              size="compact"
              surface="plain"
              className="sm:col-span-2"
            />
            <Input
              name="from"
              type="date"
              defaultValue={from}
              aria-label="Dari tanggal"
              size="compact"
              surface="plain"
            />
            <Input
              name="to"
              type="date"
              defaultValue={to}
              aria-label="Sampai tanggal"
              size="compact"
              surface="plain"
            />
            <Button variant="dark" className="sm:col-start-4">
              Terapkan
            </Button>
          </form>

          <div className="mt-5 overflow-x-auto">
            <Table className="w-full min-w-[820px] text-left text-sm">
              <TableHeader>
                <TableRow className="border-b text-xs text-slate-400 uppercase">
                  <TableHead className="py-3">Tanggal</TableHead>
                  <TableHead>Referensi</TableHead>
                  <TableHead>Keterangan</TableHead>
                  <TableHead>Akun</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Kredit</TableHead>
                  <TableHead>Sumber</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {journals.map((j) =>
                  j.details.map((d, i) => (
                    <TableRow
                      key={d.id}
                      className={`text-slate-600 ${i === j.details.length - 1 ? "border-b" : ""}`}
                    >
                      <TableCell className="py-2 align-top">
                        {i === 0 ? day.format(j.transactionDate) : ""}
                      </TableCell>
                      <TableCell className="align-top font-mono text-xs">
                        {i === 0 ? j.referenceNo : ""}
                      </TableCell>
                      <TableCell className="align-top">
                        {i === 0 ? j.description : ""}
                      </TableCell>
                      <TableCell
                        className={d.credit.greaterThan(0) ? "pl-6" : ""}
                      >
                        <span className="font-mono">{d.accountCode}</span>{" "}
                        {d.account.name}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {rp(d.debit)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {rp(d.credit)}
                      </TableCell>
                      <TableCell className="align-top text-xs text-slate-400">
                        {i === 0 ? j.sourceType : ""}
                      </TableCell>
                    </TableRow>
                  )),
                )}
                {journals.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-14 text-center text-slate-400"
                    >
                      Belum ada jurnal.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pagination
            basePath="/akuntansi/jurnal"
            query={query}
            page={page}
            total={total}
          />
        </Card>
      </PageMain>
    </>
  );
}
