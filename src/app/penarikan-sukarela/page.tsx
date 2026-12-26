import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { WithdrawalRequestForm } from "@/components/savings/WithdrawalRequestForm";
import { authOptions } from "@/server/auth";
import { prisma } from "@/server/prisma";
import { PageMain } from "@/components/shared/PageMain";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/shared/StatCard";
const rp = (v: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(v);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ success?: string; error?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role !== "ANGGOTA") redirect("/simpanan/sukarela/penarikan");
  const q = await searchParams;
  const member = await prisma.member.findFirst({
    where: { user: { id: session.user.id } },
    include: { withdrawalRequests: { orderBy: { createdAt: "desc" } } },
  });
  if (!member) redirect("/dashboard");
  const totals = await prisma.savingsTransaction.groupBy({
    by: ["transactionType"],
    where: { memberId: member.id, savingsType: "SUKARELA", voidedAt: null },
    _sum: { amount: true },
  });
  const saldo =
    (totals
      .find((x) => x.transactionType === "SETORAN")
      ?._sum.amount?.toNumber() ?? 0) -
    (totals
      .find((x) => x.transactionType === "PENARIKAN")
      ?._sum.amount?.toNumber() ?? 0);
  const pending = member.withdrawalRequests
    .filter((x) => x.status === "SUBMITTED")
    .reduce((s, x) => s + x.amount.toNumber(), 0);
  const available = Math.max(0, saldo - pending);
  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Penarikan Simpanan Sukarela"
        subtitle="Ajukan dan pantau transfer penarikan Anda"
      />
      <PageMain>
        {q.success && (
          <Alert variant="success" className="mb-5 rounded-xl font-bold">
            Pengajuan penarikan berhasil dikirim.
          </Alert>
        )}
        {q.error && (
          <Alert variant="error" className="mb-5 rounded-xl font-bold">
            {q.error === "balance"
              ? "Saldo tersedia tidak mencukupi."
              : "Data pengajuan tidak valid."}
          </Alert>
        )}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Saldo Sukarela" value={rp(saldo)} />
          <StatCard label="Menunggu Transfer" value={rp(pending)} />
          <StatCard label="Dapat Ditarik" value={rp(available)} />
        </section>
        <section className="mt-6 grid grid-cols-2 gap-6">
          <Card padding="none" bordered={false} className="p-7">
            <h3 className="text-lg font-bold">Ajukan Penarikan</h3>
            <p className="mb-6 text-sm text-muted-foreground">
              Dana akan diverifikasi dan ditransfer Bendahara.
            </p>
            <WithdrawalRequestForm max={available} />
          </Card>
          <Card padding="none" bordered={false} className="p-7">
            <h3 className="text-lg font-bold">Riwayat Penarikan</h3>
            <div className="mt-5 space-y-3">
              {member.withdrawalRequests.map((r) => (
                <div key={r.id} className="rounded-2xl border p-4">
                  <div className="flex justify-between">
                    <div>
                      <b>{rp(r.amount.toNumber())}</b>
                      <p className="text-xs text-muted-foreground">
                        {r.requestNumber}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${r.status === "TRANSFERRED" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
                    >
                      {r.status === "TRANSFERRED"
                        ? "Sudah Ditransfer"
                        : "Menunggu Bendahara"}
                    </span>
                  </div>
                  {r.transferReference && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Ref: {r.transferReference}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </section>
      </PageMain>
    </>
  );
}
