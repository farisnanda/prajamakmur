import type { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { Pagination } from "@/components/shared/Pagination";
import { authOptions } from "@/lib/auth";
import { formatRp } from "@/lib/ledger/format";
import { REPORT_ROLES } from "@/lib/ledger/roles";
import { clampPage, dateRange, firstParam, pageWindow, parsePage } from "@/lib/listing";
import { prisma } from "@/lib/prisma";

const rp = (v: Prisma.Decimal) => (v.isZero() ? "" : formatRp(v));
const day = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" });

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
      details: { include: { account: { select: { name: true } } }, orderBy: [{ debit: "desc" }, { accountCode: "asc" }] },
    },
  });

  const query = { q: search, from, to };
  const field = "h-11 rounded-xl border px-3 text-sm";

  return (
    <>
      <AppSidebar />
      <Topbar user={session.user} title="Jurnal" subtitle="Catatan jurnal otomatis dari seluruh transaksi uang" />
      <main className="min-h-screen bg-slate-50 px-4 pb-12 pt-24 sm:px-6 lg:ml-[280px] lg:px-10 lg:pt-28">
        <section className="rounded-card bg-white p-5 shadow-sm sm:p-7">
          <h3 className="text-lg font-bold">Jurnal Umum</h3>
          <p className="text-sm text-slate-500">Hanya baca. Koreksi dilakukan dengan jurnal balik. 25 jurnal per halaman.</p>
          <form className="mt-5 grid gap-3 sm:grid-cols-4">
            <input name="q" defaultValue={search} placeholder="Cari referensi / keterangan" className={`${field} sm:col-span-2`} />
            <input name="from" type="date" defaultValue={from} aria-label="Dari tanggal" className={field} />
            <input name="to" type="date" defaultValue={to} aria-label="Sampai tanggal" className={field} />
            <button className="h-11 rounded-xl bg-slate-900 font-bold text-white sm:col-start-4">Terapkan</button>
          </form>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b text-xs uppercase text-slate-400">
                  <th className="py-3">Tanggal</th>
                  <th>Referensi</th>
                  <th>Keterangan</th>
                  <th>Akun</th>
                  <th className="text-right">Debit</th>
                  <th className="text-right">Kredit</th>
                  <th>Sumber</th>
                </tr>
              </thead>
              <tbody>
                {journals.map((j) =>
                  j.details.map((d, i) => (
                    <tr key={d.id} className={`text-slate-600 ${i === j.details.length - 1 ? "border-b" : ""}`}>
                      <td className="py-2 align-top">{i === 0 ? day.format(j.transactionDate) : ""}</td>
                      <td className="align-top font-mono text-xs">{i === 0 ? j.referenceNo : ""}</td>
                      <td className="align-top">{i === 0 ? j.description : ""}</td>
                      <td className={d.credit.greaterThan(0) ? "pl-6" : ""}>
                        <span className="font-mono">{d.accountCode}</span> {d.account.name}
                      </td>
                      <td className="text-right tabular-nums">{rp(d.debit)}</td>
                      <td className="text-right tabular-nums">{rp(d.credit)}</td>
                      <td className="align-top text-xs text-slate-400">{i === 0 ? j.sourceType : ""}</td>
                    </tr>
                  )),
                )}
                {journals.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-14 text-center text-slate-400">
                      Belum ada jurnal.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination basePath="/akuntansi/jurnal" query={query} page={page} total={total} />
        </section>
      </main>
    </>
  );
}
