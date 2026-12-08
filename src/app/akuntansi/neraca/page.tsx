import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/lib/auth";
import {
  formatReportDate as formatDate,
  jakartaDayEnd,
  todayJakarta,
} from "@/lib/ledger/period";
import {
  groupLines,
  type Line,
  loadBalanceSheet,
  SHU_ACCOUNT,
} from "@/lib/ledger/reports";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { prisma } from "@/lib/prisma";
import {
  Alert,
  KasRekonsiliasiInfo,
  Notice,
  OpeningAlerts,
  rp,
  type SearchParams,
  dateParam,
} from "../laporan";
import { PageMain } from "@/components/shared/PageMain";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

function Side({
  caption,
  lines,
  totalLabel,
  total,
}: {
  caption: string;
  lines: Line[];
  totalLabel: string;
  total: string;
}) {
  return (
    <Table className="w-full text-left text-sm">
      <caption className="pb-2 text-left text-xs font-bold tracking-wide text-slate-500 uppercase">
        {caption}
      </caption>
      <TableHeader className="sr-only">
        <TableRow>
          <TableHead scope="col">Akun</TableHead>
          <TableHead scope="col">Jumlah (Rp)</TableHead>
        </TableRow>
      </TableHeader>
      {groupLines(lines).map((g) => (
        <TableBody key={g.title}>
          <TableRow>
            <TableHead
              scope="colgroup"
              colSpan={2}
              className="border-b pt-4 pb-1 text-xs font-bold text-slate-400 uppercase"
            >
              {g.title}
            </TableHead>
          </TableRow>
          {g.lines.map((l) => (
            <TableRow key={l.code} className="text-slate-600">
              <TableHead scope="row" className="py-1.5 pr-3 font-normal">
                <span className="mr-2 font-mono text-xs text-slate-400">
                  {l.code}
                </span>
                {l.name}
                {l.code === SHU_ACCOUNT && (
                  <span className="ml-1 text-xs text-slate-400">
                    (berjalan sampai tanggal ini)
                  </span>
                )}
              </TableHead>
              <TableCell
                className={`text-right tabular-nums ${l.amount.lt(0) ? "text-red-600" : ""}`}
              >
                {rp(l.amount)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      ))}
      <TableFooter>
        <TableRow className="border-t-2 font-bold text-slate-900">
          <TableHead scope="row" className="pt-3 text-left">
            {totalLabel}
          </TableHead>
          <TableCell className="pt-3 text-right tabular-nums">
            {total}
          </TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!REPORT_ROLES.includes(session.user.role)) redirect("/dashboard");

  const raw = await searchParams;
  const today = todayJakarta();
  const parsed = dateParam(raw.tanggal);
  const tanggal = parsed || today;
  const invalid = parsed === null;

  const sheet = await loadBalanceSheet(prisma, jakartaDayEnd(tanggal));
  const kas = sheet.aset
    .filter((l) => l.code === "1101" || l.code === "1102")
    .reduce((s, l) => s.plus(l.amount), new Prisma.Decimal(0));

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Neraca"
        subtitle="Posisi keuangan koperasi pada suatu tanggal"
      />
      <PageMain printable>
        <Card bordered={false}>
          <h3 className="text-lg font-bold">
            Neraca Koperasi (Unit Simpan Pinjam)
          </h3>
          <p className="text-sm text-slate-500">Per {formatDate(tanggal)}</p>

          <form className="mt-5 flex flex-wrap items-end gap-3 print:hidden">
            <label className="grid gap-1 text-xs font-bold text-slate-500">
              Per tanggal
              <Input
                name="tanggal"
                type="date"
                defaultValue={tanggal}
                size="compact"
                surface="plain"
              />
            </label>
            <Button variant="dark" className="px-5">
              Terapkan
            </Button>
            {/* basePath is not applied to plain URLs, so the export path is spelled out (same as MemberImport). */}
            <Button
              type="submit"
              formAction="/prajamakmur/akuntansi/neraca/export"
              variant="outline"
              className="border-slate-300 px-5 text-slate-700"
            >
              Unduh Excel
            </Button>
          </form>
          {invalid && (
            <Notice>
              Tanggal pada alamat tidak valid, ditampilkan per hari ini (
              {formatDate(today)}).
            </Notice>
          )}

          <OpeningAlerts sheet={sheet} />
          <KasRekonsiliasiInfo sheet={sheet} />
          {!sheet.seimbang && (
            <Alert title="Neraca tidak seimbang">
              Total aset berbeda dari total kewajiban dan ekuitas. Selisih (aset
              dikurangi kewajiban dan ekuitas):{" "}
              <span className="font-bold tabular-nums">
                Rp {rp(sheet.selisih)}
              </span>
            </Alert>
          )}

          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            <Side
              caption="Aset"
              lines={sheet.aset}
              totalLabel="Total Aset"
              total={rp(sheet.totalAset)}
            />
            <Side
              caption="Kewajiban dan Ekuitas"
              lines={[...sheet.kewajiban, ...sheet.ekuitas]}
              totalLabel="Total Kewajiban dan Ekuitas"
              total={rp(sheet.totalKewajibanEkuitas)}
            />
          </div>
          <p className="mt-6 text-sm text-slate-500">
            Total kas dan bank (1101 + 1102):{" "}
            <span className="font-bold text-slate-700 tabular-nums">
              Rp {rp(kas)}
            </span>
            . Nilai dalam kurung (merah) mengurangi total.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            SHU Neraca dihitung dari jurnal dan mencakup kas manual
            masuk/keluar; Hasil Usaha dari pendapatan &amp; belanja operasional.
          </p>
        </Card>
      </PageMain>
    </>
  );
}
