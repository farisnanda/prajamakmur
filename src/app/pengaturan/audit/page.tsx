import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { ListFilters } from "@/components/shared/ListFilters";
import { Pagination } from "@/components/shared/Pagination";
import { AUDIT_ACTIONS } from "@/lib/audit";
import { authOptions } from "@/lib/auth";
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
import { Card, CardTitle } from "@/components/ui/card";

const stamp = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    action?: string;
    from?: string;
    to?: string;
    page?: string;
  }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!["SUPER_ADMIN", "ADMIN_KOPERASI", "AUDITOR"].includes(session.user.role))
    redirect("/dashboard");

  const params = await searchParams;
  const search = firstParam(params.q);
  const from = firstParam(params.from);
  const to = firstParam(params.to);
  const action = Object.keys(AUDIT_ACTIONS).includes(params.action ?? "")
    ? params.action
    : undefined;

  const where = {
    action,
    createdAt: dateRange(from, to),
    OR: search
      ? [
          { summary: { contains: search, mode: "insensitive" as const } },
          { actorName: { contains: search, mode: "insensitive" as const } },
        ]
      : undefined,
  };
  const total = await prisma.auditLog.count({ where });
  const page = clampPage(parsePage(params.page), total);
  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageWindow(page),
  });

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Jejak Audit"
        subtitle="Siapa melakukan apa dan kapan pada aksi yang sensitif"
      />
      <PageMain>
        {session.user.role !== "AUDITOR" && <SettingsTabs active="audit" />}

        <Card>
          <CardTitle>Riwayat aksi</CardTitle>
          <p className="text-sm text-slate-500">
            {total.toLocaleString("id-ID")} catatan
          </p>
          <ListFilters
            basePath="/pengaturan/audit"
            q={search}
            placeholder="Cari pelaku atau keterangan..."
            dates={{ from, to }}
            selects={[
              {
                name: "action",
                label: "Semua jenis aksi",
                value: action ?? "",
                options: Object.entries(AUDIT_ACTIONS).map(
                  ([value, label]) => ({ value, label }),
                ),
              },
            ]}
          />
          <div className="mt-5 overflow-x-auto">
            <Table className="w-full min-w-[820px] text-left text-sm">
              <TableHeader>
                <TableRow className="border-b border-slate-100 text-xs tracking-wider text-slate-400 uppercase">
                  <TableHead className="py-3">Waktu</TableHead>
                  <TableHead>Pelaku</TableHead>
                  <TableHead>Aksi</TableHead>
                  <TableHead>Keterangan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="border-b border-slate-50 align-top text-slate-600"
                  >
                    <TableCell className="py-3.5 whitespace-nowrap">
                      {stamp.format(row.createdAt)}
                    </TableCell>
                    <TableCell>
                      <p className="font-semibold text-slate-900">
                        {row.actorName}
                      </p>
                      <p className="text-xs text-slate-400">{row.actorRole}</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                        {AUDIT_ACTIONS[
                          row.action as keyof typeof AUDIT_ACTIONS
                        ] ?? row.action}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-xl">{row.summary}</TableCell>
                  </TableRow>
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="py-12 text-center text-slate-400"
                    >
                      Belum ada catatan yang sesuai.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pagination
            basePath="/pengaturan/audit"
            query={{ q: search, action, from, to }}
            page={page}
            total={total}
          />
        </Card>
      </PageMain>
    </>
  );
}
