import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/lib/auth";
import {
  formatReportDate as formatDate,
  jakartaDayEnd,
  jakartaDayStart,
  todayJakarta,
} from "@/lib/ledger/period";
import {
  type CashDetail,
  crossCheck,
  loadBalanceSheet,
  loadCashFlow,
} from "@/lib/ledger/reports";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { prisma } from "@/lib/prisma";
import {
  Alert,
  dateParam,
  KasRekonsiliasiInfo,
  Notice,
  OpeningAlerts,
  rp,
  type SearchParams,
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

type Dec = Parameters<typeof rp>[0];

function Section({
  title,
  lines,
  subtotal,
  subtotalLabel,
}: {
  title: string;
  lines: CashDetail[];
  subtotal: Dec;
  subtotalLabel: string;
}) {
  return (
    <TableBody>
      <TableRow>
        <TableHead
          scope="colgroup"
          colSpan={2}
          className="border-b pt-5 pb-1 text-xs font-bold text-slate-400 uppercase"
        >
          {title}
        </TableHead>
      </TableRow>
      {lines.map((l) => (
        <TableRow key={l.accountCode} className="text-slate-600">
          <TableHead scope="row" className="py-1.5 pr-3 pl-3 font-normal">
            <span className="mr-2 font-mono text-xs text-slate-400">
              {l.accountCode}
            </span>
            {l.name}
          </TableHead>
          <TableCell className="text-right tabular-nums">
            {rp(l.amount)}
          </TableCell>
        </TableRow>
      ))}
      {lines.length === 0 && (
        <TableRow>
          <TableCell colSpan={2} className="py-1.5 pl-3 text-slate-400">
            Tidak ada pergerakan kas.
          </TableCell>
        </TableRow>
      )}
      <TableRow className="border-t font-bold text-slate-900">
        <TableHead scope="row" className="py-2 text-left">
          {subtotalLabel}
        </TableHead>
        <TableCell className="text-right tabular-nums">
          {rp(subtotal)}
        </TableCell>
      </TableRow>
    </TableBody>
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
  const monthStart = `${today.slice(0, 8)}01`;
  const notices: string[] = [];

  let dari = dateParam(raw.dari);
  let sampai = dateParam(raw.sampai);
  if (dari === null || sampai === null)
    notices.push(
      "Tanggal pada alamat tidak valid; tanggal bawaan dipakai untuk bagian yang salah.",
    );
  dari ||= monthStart;
  sampai ||= today;
  if (dari > sampai) {
    notices.push(
      "Tanggal mulai lebih besar dari tanggal akhir; kedua tanggal ditukar.",
    );
    [dari, sampai] = [sampai, dari];
  }

  const [flow, sheet] = await Promise.all([
    loadCashFlow(prisma, jakartaDayStart(dari), jakartaDayEnd(sampai)),
    loadBalanceSheet(prisma, jakartaDayEnd(sampai)),
  ]);
  const check = crossCheck(sheet, flow);
  const d = flow.detail;

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Laporan Arus Kas"
        subtitle="Pergerakan kas dan bank per kegiatan"
      />
      <PageMain printable>
        <Card bordered={false}>
          <h3 className="text-lg font-bold">Laporan Arus Kas</h3>
          <p className="text-sm text-slate-500">
            Periode {formatDate(dari)} sampai {formatDate(sampai)}
          </p>

          <form className="mt-5 flex flex-wrap items-end gap-3 print:hidden">
            <label className="grid gap-1 text-xs font-bold text-slate-500">
              Dari tanggal
              <Input
                name="dari"
                type="date"
                defaultValue={dari}
                size="compact"
                surface="plain"
              />
            </label>
            <label className="grid gap-1 text-xs font-bold text-slate-500">
              Sampai tanggal
              <Input
                name="sampai"
                type="date"
                defaultValue={sampai}
                size="compact"
                surface="plain"
              />
            </label>
            <Button variant="dark" className="px-5">
              Terapkan
            </Button>
          </form>
          {notices.map((n) => (
            <Notice key={n}>{n}</Notice>
          ))}

          <OpeningAlerts sheet={sheet} />
          <KasRekonsiliasiInfo sheet={sheet} />
          {!check.ok && (
            <Alert title="Saldo akhir arus kas tidak sama dengan kas di Neraca">
              Saldo akhir arus kas Rp {rp(flow.saldoAkhir)} berbeda dari kas di
              Neraca per {formatDate(sampai)}. Selisih:{" "}
              <span className="font-bold tabular-nums">
                Rp {rp(check.selisih)}
              </span>
            </Alert>
          )}

          <div className="mt-4 overflow-x-auto">
            <Table className="w-full min-w-[480px] text-left text-sm">
              <caption className="sr-only">
                Arus kas {formatDate(dari)} sampai {formatDate(sampai)}
              </caption>
              <TableHeader className="sr-only">
                <TableRow>
                  <TableHead scope="col">Uraian</TableHead>
                  <TableHead scope="col">Jumlah (Rp)</TableHead>
                </TableRow>
              </TableHeader>
              <Section
                title="Arus kas dari kegiatan operasi"
                lines={d.operasi}
                subtotal={flow.operasi}
                subtotalLabel="Kas bersih dari kegiatan operasi"
              />
              <Section
                title="Arus kas dari kegiatan investasi"
                lines={d.investasi}
                subtotal={flow.investasi}
                subtotalLabel="Kas bersih dari kegiatan investasi"
              />
              <Section
                title="Arus kas dari kegiatan pendanaan"
                lines={d.pendanaan}
                subtotal={flow.pendanaan}
                subtotalLabel="Kas bersih dari kegiatan pendanaan"
              />
              {!flow.tanpaKategori.isZero() && (
                <Section
                  title="Kas tanpa kategori / saldo awal"
                  lines={d.tanpaKategori}
                  subtotal={flow.tanpaKategori}
                  subtotalLabel="Jumlah kas tanpa kategori"
                />
              )}
              <TableFooter>
                <TableRow className="border-t-2 font-bold text-slate-900">
                  <TableHead scope="row" className="pt-4 text-left">
                    Kenaikan / (Penurunan) Kas Bersih
                  </TableHead>
                  <TableCell className="pt-4 text-right tabular-nums">
                    {rp(flow.kenaikan)}
                  </TableCell>
                </TableRow>
                <TableRow className="text-slate-600">
                  <TableHead
                    scope="row"
                    className="py-1.5 text-left font-normal"
                  >
                    Saldo kas awal ({formatDate(dari)})
                  </TableHead>
                  <TableCell className="text-right tabular-nums">
                    {rp(flow.saldoAwal)}
                  </TableCell>
                </TableRow>
                <TableRow className="border-t font-bold text-slate-900">
                  <TableHead scope="row" className="py-2 text-left">
                    Saldo kas akhir ({formatDate(sampai)})
                  </TableHead>
                  <TableCell className="text-right tabular-nums">
                    {rp(flow.saldoAkhir)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>

          {check.ok ? (
            <p className="mt-5 text-sm text-emerald-700">
              Sesuai dengan kas di Neraca per {formatDate(sampai)} (selisih 0).
              Akun kas: {flow.cashCodes.join(", ")}.
            </p>
          ) : (
            <p className="mt-5 text-sm font-bold text-red-700">
              Tidak sesuai dengan Neraca, lihat peringatan di atas.
            </p>
          )}
        </Card>
      </PageMain>
    </>
  );
}
