import { redirect } from "next/navigation";
import { Topbar } from "@/components/layout/Topbar";
import { PageMain } from "@/components/shared/PageMain";
import { DecideVoidForm } from "@/components/voiding/DecideVoidForm";
import { VoidBadge } from "@/components/voiding/VoidBadge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { requirePageSession } from "@/lib/auth";
import { formatDateTime, formatRupiahCompact as rp } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { canDecide, canRequest } from "@/lib/voiding/policy";

export const metadata = { title: "Pembatalan Transaksi" };

const LABEL = { SIMPANAN: "Simpanan", KAS_MANUAL: "Kas manual", BELANJA: "Belanja operasional" } as const;

type Req = Awaited<ReturnType<typeof prisma.voidRequest.findMany>>[number];

/** Ringkasan satu baris transaksi target, untuk ditampilkan pada pengajuan. */
async function describeTargets(requests: Req[]) {
  const savingsIds = requests.filter((r) => r.targetType === "SIMPANAN").map((r) => r.targetId);
  const cashIds = requests.filter((r) => r.targetType === "KAS_MANUAL").map((r) => r.targetId);
  const expenseIds = requests.filter((r) => r.targetType === "BELANJA").map((r) => r.targetId);

  const [savings, cash, expenses] = await Promise.all([
    savingsIds.length
      ? prisma.savingsTransaction.findMany({
          where: { id: { in: savingsIds } },
          select: { id: true, receiptNumber: true, savingsType: true, transactionType: true, amount: true, transactionDate: true, member: { select: { name: true } } },
        })
      : [],
    cashIds.length
      ? prisma.cashTransaction.findMany({
          where: { id: { in: cashIds } },
          select: { id: true, reference: true, type: true, amount: true, description: true, transactionDate: true },
        })
      : [],
    expenseIds.length
      ? prisma.operationalExpense.findMany({
          where: { id: { in: expenseIds } },
          select: { id: true, expenseNumber: true, amount: true, description: true, transactionDate: true },
        })
      : [],
  ]);
  const out = new Map<string, string>();
  for (const s of savings)
    out.set(s.id, `${s.transactionType === "SETORAN" ? "Setoran" : "Penarikan"} ${s.savingsType.toLowerCase()} ${rp(s.amount.toNumber())} · ${s.member.name} · ${s.receiptNumber}`);
  for (const c of cash) out.set(c.id, `Kas ${c.type === "INFLOW" ? "masuk" : "keluar"} ${rp(c.amount.toNumber())} · ${c.description} · ${c.reference}`);
  for (const e of expenses) out.set(e.id, `Belanja ${rp(e.amount.toNumber())} · ${e.description} · ${e.expenseNumber}`);
  return out;
}

export default async function PembatalanPage() {
  const session = await requirePageSession();
  const role = session.user.role;
  if (!canRequest(role) && !canDecide(role)) redirect("/dashboard");

  // Pengaju tanpa hak memutuskan hanya melihat pengajuannya sendiri.
  const requests = await prisma.voidRequest.findMany({
    where: canDecide(role) ? undefined : { requestedById: session.user.id },
    orderBy: { requestedAt: "desc" },
    take: 200,
  });
  const userIds = [
    ...new Set(
      requests.flatMap((r) => [r.requestedById, r.decidedById].filter(Boolean) as string[]),
    ),
  ];
  const [summaries, users] = await Promise.all([
    describeTargets(requests),
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      : [],
  ]);
  const userNames = new Map(users.map((u) => [u.id, u.name]));
  const nameOf = (id: string | null) => (id ? (userNames.get(id) ?? "-") : "-");
  const waiting = requests.filter((r) => r.status === "MENUNGGU");
  const done = requests.filter((r) => r.status !== "MENUNGGU");

  return (
    <>
      <Topbar user={session.user} title="Pembatalan" subtitle="Pengajuan pembatalan transaksi dan persetujuannya" />
      <PageMain>
        <Card bordered={false}>
          <h3 className="text-lg font-bold">Menunggu keputusan ({waiting.length})</h3>
          <p className="text-sm text-muted-foreground">
            Pembatalan tidak menghapus data: transaksi ditandai batal dan jurnalnya dibalik. Hanya Super Admin dan Ketua Koperasi yang dapat memutuskan.
          </p>
          <ul className="mt-5 space-y-4">
            {waiting.length === 0 && <li className="text-sm text-muted-foreground">Tidak ada pengajuan yang menunggu.</li>}
            {waiting.map((r) => (
              <li key={r.id} className="rounded-2xl border border-slate-200/80 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral">{LABEL[r.targetType]}</Badge>
                  <VoidBadge state="MENUNGGU" />
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-900">{summaries.get(r.targetId) ?? "Transaksi tidak ditemukan"}</p>
                <p className="mt-1 text-sm">Alasan: {r.reason}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Diajukan oleh {nameOf(r.requestedById)} · {formatDateTime(r.requestedAt)}
                </p>
                {canDecide(role) && <DecideVoidForm requestId={r.id} />}
              </li>
            ))}
          </ul>
        </Card>

        <Card bordered={false} className="mt-6">
          <h3 className="text-lg font-bold">Riwayat keputusan</h3>
          <ul className="mt-5 space-y-3">
            {done.length === 0 && <li className="text-sm text-muted-foreground">Belum ada.</li>}
            {done.map((r) => (
              <li key={r.id} className="rounded-2xl bg-slate-50 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="neutral">{LABEL[r.targetType]}</Badge>
                  <Badge variant={r.status === "DISETUJUI" ? "success" : "danger"}>{r.status === "DISETUJUI" ? "Disetujui (dibatalkan)" : "Ditolak"}</Badge>
                </div>
                <p className="mt-2 font-semibold text-slate-900">{summaries.get(r.targetId) ?? "Transaksi tidak ditemukan"}</p>
                <p className="mt-1">Alasan: {r.reason}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Diajukan {nameOf(r.requestedById)} · diputuskan {nameOf(r.decidedById)}
                  {r.decidedAt ? ` · ${formatDateTime(r.decidedAt)}` : ""}
                  {r.decisionNote ? ` · Catatan: ${r.decisionNote}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      </PageMain>
    </>
  );
}
