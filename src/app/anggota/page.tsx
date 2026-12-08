import {
  BriefcaseBusiness,
  Pencil,
  Plus,
  UserCheck,
  Users,
} from "lucide-react";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { authOptions } from "@/lib/auth";
import { ListFilters } from "@/components/shared/ListFilters";
import { Pagination } from "@/components/shared/Pagination";
import { clampPage, pageWindow, parsePage } from "@/lib/listing";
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
import { StatCard } from "@/components/shared/StatCard";
import { buttonVariants } from "@/components/ui/button";

const employmentLabels = {
  PNS: "PNS",
  PPPK: "PPPK",
  PPPK_PARUH_WAKTU: "PPPK Paruh Waktu",
};

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    aktif?: string;
    page?: string;
    success?: string;
  }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role === "ANGGOTA") redirect("/dashboard");

  const filters = await searchParams;
  const query = filters.q?.trim() ?? "";
  const employmentStatus = ["PNS", "PPPK", "PPPK_PARUH_WAKTU"].includes(
    filters.status ?? "",
  )
    ? (filters.status as "PNS" | "PPPK" | "PPPK_PARUH_WAKTU")
    : undefined;

  const isActive =
    filters.aktif === "aktif"
      ? true
      : filters.aktif === "nonaktif"
        ? false
        : undefined;
  const where = {
    employmentStatus,
    isActive,
    OR: query
      ? [
          { name: { contains: query, mode: "insensitive" as const } },
          { memberNumber: { contains: query, mode: "insensitive" as const } },
          { nik: { contains: query } },
          { employeeNumber: { contains: query, mode: "insensitive" as const } },
        ]
      : undefined,
  };

  const [matched, total, active, pns, pppk] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.count(),
    prisma.member.count({ where: { isActive: true } }),
    prisma.member.count({ where: { employmentStatus: "PNS" } }),
    prisma.member.count({
      where: { employmentStatus: { in: ["PPPK", "PPPK_PARUH_WAKTU"] } },
    }),
  ]);
  const page = clampPage(parsePage(filters.page), matched);
  const members = await prisma.member.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    ...pageWindow(page),
  });

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Master Anggota"
        subtitle="Kelola data anggota Koperasi Praja Makmur"
      />

      <PageMain>
        {filters.success && (
          <div className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50 px-5 py-4 text-sm font-semibold text-emerald-700">
            Data anggota berhasil{" "}
            {filters.success === "updated" ? "diperbarui" : "ditambahkan"}.
          </div>
        )}

        <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatCard label="Total Anggota" value={total} icon={Users} />
          <StatCard label="Anggota Aktif" value={active} icon={UserCheck} />
          <StatCard label="PNS" value={pns} icon={BriefcaseBusiness} />
          <StatCard
            label="PPPK & Paruh Waktu"
            value={pppk}
            icon={BriefcaseBusiness}
          />
        </section>

        <Card className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle>Daftar Anggota</CardTitle>
              <p className="text-sm text-slate-500">
                {matched.toLocaleString("id-ID")} anggota
                {query || employmentStatus || isActive !== undefined
                  ? " sesuai filter"
                  : " terdaftar"}
              </p>
            </div>
            <Link
              href="/anggota/tambah"
              className={buttonVariants({ className: "shadow-sm" })}
            >
              <Plus size={18} /> Tambah Anggota
            </Link>
          </div>

          <ListFilters
            basePath="/anggota"
            q={query}
            placeholder="Cari nama, nomor anggota, NIK, atau NIP..."
            selects={[
              {
                name: "status",
                label: "Semua kepegawaian",
                value: employmentStatus ?? "",
                options: [
                  { value: "PNS", label: "PNS" },
                  { value: "PPPK", label: "PPPK" },
                  { value: "PPPK_PARUH_WAKTU", label: "PPPK Paruh Waktu" },
                ],
              },
              {
                name: "aktif",
                label: "Semua status",
                value: filters.aktif ?? "",
                options: [
                  { value: "aktif", label: "Aktif" },
                  { value: "nonaktif", label: "Nonaktif" },
                ],
              },
            ]}
          />

          <div className="mt-6 overflow-x-auto">
            <Table className="w-full min-w-[720px] text-left text-sm">
              <TableHeader>
                <TableRow className="border-b border-slate-100 text-xs tracking-wider text-slate-400 uppercase">
                  <TableHead className="py-4">Anggota</TableHead>
                  <TableHead>Identitas</TableHead>
                  <TableHead>Kepegawaian</TableHead>
                  <TableHead>Bergabung</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((member) => (
                  <TableRow
                    key={member.id}
                    className="border-b border-slate-50 text-slate-600"
                  >
                    <TableCell className="py-4">
                      <Link
                        href={`/anggota/${member.id}`}
                        className="font-bold text-slate-900 hover:text-blue-600"
                      >
                        {member.name}
                      </Link>
                      <p className="text-xs text-slate-400">
                        {member.memberNumber}
                      </p>
                    </TableCell>
                    <TableCell>
                      <p>{member.nik ?? "NIK belum diisi"}</p>
                      <p className="text-xs text-slate-400">
                        {member.employeeNumber || "NIP/NI belum diisi"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                        {employmentLabels[member.employmentStatus]}
                      </span>
                    </TableCell>
                    <TableCell>
                      {new Intl.DateTimeFormat("id-ID", {
                        dateStyle: "medium",
                      }).format(member.joinedAt)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${member.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                      >
                        {member.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Link
                        href={`/anggota/${member.id}`}
                        className="inline-flex h-9 items-center rounded-xl px-3 text-sm font-semibold text-blue-600 hover:bg-blue-50"
                      >
                        Detail
                      </Link>
                      <Link
                        href={`/anggota/${member.id}/edit`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                        aria-label={`Edit ${member.name}`}
                      >
                        <Pencil size={17} />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
                {!members.length && (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="py-16 text-center text-sm text-slate-400"
                    >
                      Tidak ada anggota yang sesuai dengan pencarian atau
                      filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Pagination
            basePath="/anggota"
            query={{ q: query, status: employmentStatus, aktif: filters.aktif }}
            page={page}
            total={matched}
          />
        </Card>
      </PageMain>
    </>
  );
}
