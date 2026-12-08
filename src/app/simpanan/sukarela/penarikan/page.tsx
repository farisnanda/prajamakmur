import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { markWithdrawalTransferred } from "./actions";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/lib/auth";
import { ListFilters } from "@/components/shared/ListFilters";
import { Pagination } from "@/components/shared/Pagination";
import {
  clampPage,
  dateRange,
  firstParam,
  pageWindow,
  parsePage,
} from "@/lib/listing";
import { ledgerMessageByCode } from "@/lib/ledger/errors";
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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
const rp = (v: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(v);
const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 10);
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    success?: string;
    error?: string;
    code?: string;
    q?: string;
    status?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (
    !["BENDAHARA", "ADMIN_KOPERASI", "SUPER_ADMIN"].includes(session.user.role)
  )
    redirect("/dashboard");
  const q = await searchParams;
  const search = firstParam(q.q);
  const status = ["SUBMITTED", "TRANSFERRED"].includes(q.status ?? "")
    ? (q.status as "SUBMITTED" | "TRANSFERRED")
    : undefined;
  const from = firstParam(q.from);
  const to = firstParam(q.to);
  const where = {
    status,
    createdAt: dateRange(from, to),
    OR: search
      ? [
          { requestNumber: { contains: search, mode: "insensitive" as const } },
          { bankName: { contains: search, mode: "insensitive" as const } },
          { accountNumber: { contains: search } },
          { accountHolder: { contains: search, mode: "insensitive" as const } },
          {
            member: {
              name: { contains: search, mode: "insensitive" as const },
            },
          },
          {
            member: {
              memberNumber: { contains: search, mode: "insensitive" as const },
            },
          },
        ]
      : undefined,
  };
  const total = await prisma.savingsWithdrawalRequest.count({ where });
  const page = clampPage(parsePage(q.page), total);
  const requests = await prisma.savingsWithdrawalRequest.findMany({
    where,
    include: { member: { select: { name: true, memberNumber: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageWindow(page),
  });
  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Verifikasi Penarikan Sukarela"
        subtitle="Verifikasi transfer dan catat pembukuan otomatis"
      />
      <PageMain>
        {q.error && (
          <Alert variant="error" className="mb-5 rounded-xl font-bold">
            {q.error === "cash"
              ? "Saldo Kas Umum – Rekening Bank tidak mencukupi untuk penarikan ini."
              : q.error === "ledger"
                ? `Transfer dibatalkan: ${ledgerMessageByCode(q.code) ?? "jurnal gagal dicatat."}`
                : "Pengajuan tidak ditemukan atau sudah diproses."}
          </Alert>
        )}
        {q.success && (
          <Alert variant="success" className="mb-5 rounded-xl font-bold">
            Transfer, transaksi, dan jurnal pembukuan berhasil dicatat.
          </Alert>
        )}
        <Card padding="none" bordered={false} className="p-7">
          <h3 className="text-lg font-bold">Daftar Pengajuan Penarikan</h3>
          <ListFilters
            basePath="/simpanan/sukarela/penarikan"
            q={search}
            placeholder="Cari nama, nomor anggota, nomor pengajuan, atau rekening..."
            dates={{ from, to }}
            selects={[
              {
                name: "status",
                label: "Semua status",
                value: status ?? "",
                options: [
                  { value: "SUBMITTED", label: "Menunggu" },
                  { value: "TRANSFERRED", label: "Sudah Ditransfer" },
                ],
              },
            ]}
          />
          <div className="mt-5 overflow-x-auto">
            <Table className="w-full text-left text-sm">
              <TableHeader>
                <TableRow className="border-b text-xs text-slate-400 uppercase">
                  <TableHead className="py-4">Anggota</TableHead>
                  <TableHead>Nominal</TableHead>
                  <TableHead>Rekening</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Transfer</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id} className="border-b align-top">
                    <TableCell className="py-4">
                      <b>{r.member.name}</b>
                      <p className="text-xs text-slate-500">
                        {r.member.memberNumber} · {r.requestNumber}
                      </p>
                    </TableCell>
                    <TableCell className="py-4 font-bold">
                      {rp(r.amount.toNumber())}
                    </TableCell>
                    <TableCell className="py-4">
                      {r.bankName} · {r.accountNumber}
                      <p className="text-xs text-slate-500">
                        {r.accountHolder}
                      </p>
                    </TableCell>
                    <TableCell className="py-4">
                      {r.status === "TRANSFERRED"
                        ? "Sudah Ditransfer"
                        : "Menunggu"}
                    </TableCell>
                    <TableCell className="py-4 text-right">
                      {r.status === "SUBMITTED" ? (
                        <form
                          data-financial-transaction
                          action={markWithdrawalTransferred}
                          className="inline-flex gap-2"
                        >
                          <input type="hidden" name="requestId" value={r.id} />
                          <input
                            name="transferReference"
                            required
                            className="h-9 rounded-lg border px-3 text-xs text-slate-900"
                            placeholder="Referensi transfer"
                          />
                          <input
                            name="transferDate"
                            type="date"
                            defaultValue={today}
                            required
                            className="h-9 rounded-lg border px-2 text-xs text-slate-900"
                          />
                          <Button variant="success" size="sm" className="px-4">
                            Sudah Ditransfer
                          </Button>
                        </form>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {r.transferReference}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!requests.length && (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-12 text-center text-slate-400"
                    >
                      Tidak ada pengajuan yang sesuai.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pagination
            basePath="/simpanan/sukarela/penarikan"
            query={{ q: search, status, from, to }}
            page={page}
            total={total}
          />
        </Card>
      </PageMain>
    </>
  );
}
