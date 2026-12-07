import { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/lib/auth";
import { formatReportDate as formatDate, jakartaDayEnd, todayJakarta } from "@/lib/ledger/period";
import { groupLines, type Line, loadBalanceSheet, SHU_ACCOUNT } from "@/lib/ledger/reports";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { prisma } from "@/lib/prisma";
import { Alert, field, KasRekonsiliasiInfo, Notice, OpeningAlerts, rp, type SearchParams, dateParam } from "../laporan";

function Side({ caption, lines, totalLabel, total }: { caption: string; lines: Line[]; totalLabel: string; total: string }) {
  return (
    <table className="w-full text-left text-sm">
      <caption className="pb-2 text-left text-xs font-bold uppercase tracking-wide text-slate-500">{caption}</caption>
      <thead className="sr-only">
        <tr>
          <th scope="col">Akun</th>
          <th scope="col">Jumlah (Rp)</th>
        </tr>
      </thead>
      {groupLines(lines).map((g) => (
        <tbody key={g.title}>
          <tr>
            <th scope="colgroup" colSpan={2} className="border-b pb-1 pt-4 text-xs font-bold uppercase text-slate-400">
              {g.title}
            </th>
          </tr>
          {g.lines.map((l) => (
            <tr key={l.code} className="text-slate-600">
              <th scope="row" className="py-1.5 pr-3 font-normal">
                <span className="mr-2 font-mono text-xs text-slate-400">{l.code}</span>
                {l.name}
                {l.code === SHU_ACCOUNT && <span className="ml-1 text-xs text-slate-400">(berjalan sampai tanggal ini)</span>}
              </th>
              <td className={`text-right tabular-nums ${l.amount.lt(0) ? "text-red-600" : ""}`}>{rp(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      ))}
      <tfoot>
        <tr className="border-t-2 font-bold text-slate-900">
          <th scope="row" className="pt-3 text-left">
            {totalLabel}
          </th>
          <td className="pt-3 text-right tabular-nums">{total}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export default async function Page({ searchParams }: { searchParams: SearchParams }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!REPORT_ROLES.includes(session.user.role)) redirect("/dashboard");

  const raw = await searchParams;
  const today = todayJakarta();
  const parsed = dateParam(raw.tanggal);
  const tanggal = parsed || today;
  const invalid = parsed === null;

  const sheet = await loadBalanceSheet(prisma, jakartaDayEnd(tanggal));
  const kas = sheet.aset.filter((l) => l.code === "1101" || l.code === "1102").reduce((s, l) => s.plus(l.amount), new Prisma.Decimal(0));

  return (
    <>
      <AppSidebar />
      <Topbar user={session.user} title="Neraca" subtitle="Posisi keuangan koperasi pada suatu tanggal" />
      <main className="min-h-screen bg-slate-50 px-4 pb-12 pt-24 sm:px-6 lg:ml-[280px] lg:px-10 lg:pt-28 print:ml-0 print:pt-4">
        <section className="rounded-card bg-white p-5 shadow-sm sm:p-7">
          <h3 className="text-lg font-bold">Neraca Koperasi (Unit Simpan Pinjam)</h3>
          <p className="text-sm text-slate-500">Per {formatDate(tanggal)}</p>

          <form className="mt-5 flex flex-wrap items-end gap-3 print:hidden">
            <label className="grid gap-1 text-xs font-bold text-slate-500">
              Per tanggal
              <input name="tanggal" type="date" defaultValue={tanggal} className={field} />
            </label>
            <button className="h-11 rounded-xl bg-slate-900 px-5 font-bold text-white">Terapkan</button>
            {/* basePath is not applied to plain URLs, so the export path is spelled out (same as MemberImport). */}
            <button
              type="submit"
              formAction="/prajamakmur/akuntansi/neraca/export"
              className="inline-flex h-11 items-center rounded-xl border border-slate-300 px-5 font-bold text-slate-700 hover:bg-slate-50"
            >
              Unduh Excel
            </button>
          </form>
          {invalid && <Notice>Tanggal pada alamat tidak valid, ditampilkan per hari ini ({formatDate(today)}).</Notice>}

          <OpeningAlerts sheet={sheet} />
          <KasRekonsiliasiInfo sheet={sheet} />
          {!sheet.seimbang && (
            <Alert title="Neraca tidak seimbang">
              Total aset berbeda dari total kewajiban dan ekuitas. Selisih (aset dikurangi kewajiban dan ekuitas):{" "}
              <span className="font-bold tabular-nums">Rp {rp(sheet.selisih)}</span>
            </Alert>
          )}

          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            <Side caption="Aset" lines={sheet.aset} totalLabel="Total Aset" total={rp(sheet.totalAset)} />
            <Side
              caption="Kewajiban dan Ekuitas"
              lines={[...sheet.kewajiban, ...sheet.ekuitas]}
              totalLabel="Total Kewajiban dan Ekuitas"
              total={rp(sheet.totalKewajibanEkuitas)}
            />
          </div>
          <p className="mt-6 text-sm text-slate-500">
            Total kas dan bank (1101 + 1102): <span className="font-bold tabular-nums text-slate-700">Rp {rp(kas)}</span>. Nilai dalam kurung
            (merah) mengurangi total.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            SHU Neraca dihitung dari jurnal dan mencakup kas manual masuk/keluar; Hasil Usaha dari pendapatan &amp; belanja operasional.
          </p>
        </section>
      </main>
    </>
  );
}
