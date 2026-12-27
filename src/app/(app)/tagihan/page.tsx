import { Topbar } from "@/components/layout/Topbar";
import { PageMain } from "@/components/shared/PageMain";
import { TableEmpty } from "@/components/shared/TableEmpty";
import { DownloadExcelButton } from "@/components/shared/DownloadExcelButton";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requirePageSession, STAFF_ROLES } from "@/lib/auth";
import { formatNumber as rp } from "@/lib/format";
import { todayJakarta } from "@/lib/ledger/period";
import { prisma } from "@/lib/prisma";
import { parsePeriod, sumTagihan } from "@/lib/tagihan/compute";
import { loadTagihan } from "@/lib/tagihan/load";
import { formatPeriod } from "@/lib/tagihan/workbook";

export default async function TagihanPage({
  searchParams,
}: {
  searchParams: Promise<{ periode?: string }>;
}) {
  const session = await requirePageSession({ roles: STAFF_ROLES });

  const raw = (await searchParams).periode;
  const parsed = parsePeriod(raw);
  const period = parsed ?? todayJakarta().slice(0, 7);
  const rows = await loadTagihan(prisma, period);
  const sum = sumTagihan(rows);

  return (
    <>
      <Topbar
        user={session.user}
        title="Tagihan Bulanan"
        subtitle="Daftar potongan gaji anggota aktif per bulan"
      />
      <PageMain>
        <Card bordered={false}>
          <h3 className="text-lg font-bold">Tagihan Potongan Gaji</h3>
          <p className="text-sm text-muted-foreground">
            Periode {formatPeriod(period)}: simpanan wajib dan angsuran pinjaman
            anggota aktif yang belum dibayar bulan ini.
          </p>

          <form className="mt-5 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-xs font-bold text-muted-foreground">
              Periode
              <Input
                name="periode"
                type="month"
                defaultValue={period}
                size="compact"
                surface="plain"
              />
            </label>
            <Button variant="dark" className="px-5">
              Terapkan
            </Button>
            {rows.length > 0 && (
              <DownloadExcelButton path="/tagihan/export" field="periode" />
            )}
          </form>
          {raw && parsed === null && (
            <p className="mt-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800">
              Periode pada alamat tidak valid, ditampilkan bulan ini (
              {formatPeriod(period)}).
            </p>
          )}

          <Table className="mt-6">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">No</TableHead>
                <TableHead scope="col">No. Anggota</TableHead>
                <TableHead scope="col">NIP</TableHead>
                <TableHead scope="col">Nama</TableHead>
                <TableHead scope="col" className="text-right">
                  Simpanan Wajib
                </TableHead>
                <TableHead scope="col" className="text-right">
                  Angsuran
                </TableHead>
                <TableHead scope="col" className="text-right">
                  Total
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableEmpty colSpan={7}>
                  Tidak ada tagihan untuk periode ini.
                </TableEmpty>
              ) : (
                rows.map((r, i) => (
                  <TableRow key={r.memberNumber}>
                    <TableCell>{i + 1}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.memberNumber}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.nip || "-"}
                    </TableCell>
                    <TableCell>{r.name}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {rp(r.wajib)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {rp(r.angsuran)}
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">
                      {rp(r.total)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
            {rows.length > 0 && (
              <TableFooter>
                <TableRow className="font-bold text-slate-900">
                  <th scope="row" colSpan={4} className="pt-3 text-right">
                    Jumlah ({rows.length} anggota)
                  </th>
                  <TableCell className="text-right tabular-nums">
                    {rp(sum.wajib)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rp(sum.angsuran)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rp(sum.total)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </Card>
      </PageMain>
    </>
  );
}
