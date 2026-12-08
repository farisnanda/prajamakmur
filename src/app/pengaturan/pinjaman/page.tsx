import { getServerSession } from "next-auth";
import { ledgerMessageByCode } from "@/lib/ledger/errors";
import { redirect } from "next/navigation";
import { Info } from "lucide-react";
import { rebalanceLoans } from "./actions";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/lib/auth";
import { planRebalance } from "@/lib/loanRebalance";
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
import { Alert } from "@/components/ui/alert";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const rupiah = (value: number) =>
  `${value < 0 ? "-" : ""}Rp${Math.abs(Math.round(value)).toLocaleString("id-ID")}`;
const date = (value: Date) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(value);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string; code?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!["SUPER_ADMIN", "ADMIN_KOPERASI"].includes(session.user.role))
    redirect("/dashboard");

  const q = await searchParams;
  const plan = await planRebalance(prisma);
  const interestShift = plan.changes.reduce(
    (sum, change) => sum + (change.newInterest - change.oldInterest),
    0,
  );
  const preview = plan.changes.slice(0, 10);

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Aturan Pinjaman"
        subtitle="Pembagian bunga dan pokok pada angsuran"
      />
      <PageMain>
        {q.done !== undefined && (
          <Alert variant="success" className="mb-5">
            {Number(q.done) > 0
              ? `${Number(q.done).toLocaleString("id-ID")} angsuran berhasil dihitung ulang.`
              : "Semua angsuran sudah sesuai aturan."}
          </Alert>
        )}
        {q.error === "ledger" && (
          <Alert variant="error" className="mb-5">
            Perhitungan ulang dibatalkan:{" "}
            {ledgerMessageByCode(q.code) ?? "jurnal gagal dicatat."}
          </Alert>
        )}
        {q.error === "confirm" && (
          <Alert variant="error" className="mb-5">
            Centang konfirmasi terlebih dahulu.
          </Alert>
        )}
        <SettingsTabs active="pinjaman" />

        <Card className="max-w-3xl">
          <CardTitle>Bunga dibayar lebih dulu</CardTitle>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
            <li>
              • Cicilan per bulan tetap sama dengan hasil simulasi anuitas.
            </li>
            <li>
              • Seluruh bunga (cicilan × tenor − pokok) dibayar lebih dulu dari
              cicilan-cicilan awal. Jika satu cicilan belum cukup, bulan
              berikutnya ikut dipakai.
            </li>
            <li>
              • Sisa cicilan setelah bunga lunas mengurangi pokok. Cicilan
              berikutnya seluruhnya masuk ke pokok.
            </li>
          </ul>
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
            Contoh: pinjaman Rp50.000.000, 20 bulan, cicilan Rp2.724.496. Total
            bunga Rp4.489.920. Bulan 1: bunga Rp2.724.496. Bulan 2: bunga
            Rp1.765.424 dan pokok Rp959.072.
          </p>
        </Card>

        <Card className="mt-6 max-w-3xl">
          <CardTitle>Hitung ulang angsuran yang sudah tercatat</CardTitle>
          <CardDescription>
            Menyesuaikan pembagian bunga dan pokok pada angsuran pinjaman
            anggota yang sudah ada dengan aturan di atas.
          </CardDescription>

          {plan.changes.length === 0 ? (
            <Alert
              variant="success"
              className="mt-5 rounded-xl px-4 py-3 font-medium"
            >
              Semua angsuran ({plan.totalLoans.toLocaleString("id-ID")} pinjaman
              diperiksa) sudah sesuai aturan.
            </Alert>
          ) : (
            <form action={rebalanceLoans} className="mt-5 space-y-4">
              <dl className="grid gap-4 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3">
                <Cell
                  label="Pinjaman terdampak"
                  value={plan.loanCount.toLocaleString("id-ID")}
                />
                <Cell
                  label="Angsuran berubah"
                  value={plan.changes.length.toLocaleString("id-ID")}
                />
                <Cell
                  label="Pendapatan bunga tercatat"
                  value={`${interestShift >= 0 ? "+" : ""}${rupiah(interestShift)}`}
                />
              </dl>

              <div className="overflow-x-auto">
                <Table className="w-full min-w-[640px] text-left text-sm">
                  <TableHeader>
                    <TableRow className="border-b border-slate-100 text-xs tracking-wider text-slate-400 uppercase">
                      <TableHead className="py-3">Anggota</TableHead>
                      <TableHead>Angsuran</TableHead>
                      <TableHead className="text-right">Bunga</TableHead>
                      <TableHead className="text-right">Pokok</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((change) => (
                      <TableRow
                        key={change.paymentId}
                        className="border-b border-slate-50 text-slate-600"
                      >
                        <TableCell className="py-3">
                          <p className="font-semibold text-slate-900">
                            {change.memberName}
                          </p>
                          <p className="text-xs text-slate-400">
                            {change.loanNumber}
                          </p>
                        </TableCell>
                        <TableCell>
                          ke-{change.installmentNumber}
                          <p className="text-xs text-slate-400">
                            {date(change.paymentDate)}
                          </p>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {rupiah(change.oldInterest)} →{" "}
                          <b className="text-slate-900">
                            {rupiah(change.newInterest)}
                          </b>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {rupiah(change.oldPrincipal)} →{" "}
                          <b className="text-slate-900">
                            {rupiah(change.newPrincipal)}
                          </b>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {plan.changes.length > preview.length && (
                  <p className="mt-2 text-xs text-slate-400">
                    Menampilkan {preview.length} dari {plan.changes.length}{" "}
                    angsuran yang akan berubah.
                  </p>
                )}
              </div>

              <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <Info size={18} className="mt-0.5 shrink-0" />
                <p>
                  Total uang yang dibayar anggota dan saldo kas{" "}
                  <b>tidak berubah</b>. Yang berubah: pembagian bunga dan pokok
                  per angsuran, pendapatan bunga di Hasil Usaha, serta rincian
                  kas (pokok dan bunga). Angsuran hasil migrasi hanya diubah
                  pembagiannya. Backup database dahulu.
                </p>
              </div>
              <label className="flex items-start gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  name="confirm"
                  required
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Saya mengerti {plan.changes.length.toLocaleString("id-ID")}{" "}
                  angsuran akan dihitung ulang dan laporan pendapatan bunga
                  periode lalu ikut berubah.
                </span>
              </label>
              <Button size="lg">
                Hitung ulang {plan.changes.length.toLocaleString("id-ID")}{" "}
                angsuran
              </Button>
            </form>
          )}
        </Card>
      </PageMain>
    </>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-medium tracking-wider text-slate-400 uppercase">
        {label}
      </dt>
      <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
        {value}
      </dd>
    </div>
  );
}
