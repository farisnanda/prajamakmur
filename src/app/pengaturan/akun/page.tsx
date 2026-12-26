import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { KeyRound, UserPlus, Users } from "lucide-react";
import {
  createMemberAccount,
  resetAccountPassword,
  resetPasswordToNip,
  updateAccount,
} from "./actions";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/server/auth";
import { ListFilters } from "@/components/shared/ListFilters";
import { Pagination } from "@/components/shared/Pagination";
import { clampPage, pageWindow, parsePage } from "@/lib/listing";
import { prisma } from "@/server/prisma";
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
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
const roleLabels = {
  SUPER_ADMIN: "Super Admin",
  ADMIN_KOPERASI: "Admin Koperasi",
  BENDAHARA: "Bendahara",
  KETUA_KOPERASI: "Ketua Koperasi",
  PENGURUS: "Pengurus",
  AUDITOR: "Auditor",
  ANGGOTA: "Anggota",
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    success?: string;
    error?: string;
    q?: string;
    role?: string;
    aktif?: string;
    page?: string;
  }>;
}) {
  const s = await getServerSession(authOptions);
  if (!s) redirect("/login");
  if (!["SUPER_ADMIN", "ADMIN_KOPERASI"].includes(s.user.role))
    redirect("/dashboard");
  const q = await searchParams,
    query = q.q?.trim() ?? "",
    isSuper = s.user.role === "SUPER_ADMIN",
    roleFilter = Object.keys(roleLabels).includes(q.role ?? "")
      ? (q.role as keyof typeof roleLabels)
      : undefined,
    activeFilter =
      q.aktif === "aktif" ? true : q.aktif === "nonaktif" ? false : undefined,
    where = {
      role: roleFilter,
      isActive: activeFilter,
      OR: query
        ? [
            { name: { contains: query, mode: "insensitive" as const } },
            { email: { contains: query, mode: "insensitive" as const } },
            { member: { employeeNumber: { contains: query } } },
            {
              member: {
                memberNumber: { contains: query, mode: "insensitive" as const },
              },
            },
          ]
        : undefined,
    },
    [userCount, members] = await Promise.all([
      prisma.user.count({ where }),
      prisma.member.findMany({
        where: { isActive: true, user: null, employeeNumber: { not: null } },
        select: {
          id: true,
          name: true,
          memberNumber: true,
          employeeNumber: true,
        },
        orderBy: { name: "asc" },
      }),
    ]),
    page = clampPage(parsePage(q.page), userCount),
    users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        member: { select: { memberNumber: true, employeeNumber: true } },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      ...pageWindow(page),
    });
  const error = {
    invalid: "Data akun belum valid atau email sudah digunakan.",
    linked: "Anggota tersebut sudah memiliki akun.",
    self: "Anda tidak dapat menonaktifkan atau mengubah role akun sendiri.",
    password: "Password baru minimal 8 karakter.",
    permission: "Admin Koperasi tidak dapat mengubah akun Super Admin.",
    role: "Hanya Super Admin yang dapat mengubah role pengguna.",
    nip: "Anggota ini belum memiliki NIP/NI, sehingga akun login belum bisa dibuat. Isi NIP/NI di data anggota.",
  }[q.error ?? ""];
  return (
    <>
      <AppSidebar />
      <Topbar
        user={s.user}
        title="Pengaturan Akun"
        subtitle="Kelola akses pengguna dan akun anggota"
      />
      <PageMain>
        {q.success && (
          <Alert variant="success" className="mb-5 font-bold">
            Perubahan akun berhasil disimpan.
          </Alert>
        )}
        {error && (
          <Alert variant="error" className="mb-5 font-bold">
            {error}
          </Alert>
        )}
        <SettingsTabs active="akun" />
        <Card padding="none" bordered={false} className="p-7">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <UserPlus />
            </span>
            <div>
              <h3 className="font-bold">Buat Akun Anggota</h3>
              <p className="text-sm text-muted-foreground">
                {members.length} anggota aktif ber-NIP/NI belum memiliki akun
              </p>
            </div>
          </div>
          <form
            action={createMemberAccount}
            className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]"
          >
            <Select name="memberId" required size="compact" surface="plain">
              <option value="">Pilih anggota (punya NIP/NI)</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.employeeNumber} · {m.name}
                </option>
              ))}
            </Select>
            <Button
              disabled={!members.length}
              className="px-5 disabled:opacity-40"
            >
              Buat Akun Anggota
            </Button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Login memakai NIP/NI. Kata sandi awal sama dengan NIP/NI, dan
            anggota wajib menggantinya saat masuk pertama kali. Anggota tanpa
            NIP/NI tidak muncul di daftar ini.
          </p>
        </Card>
        <Card padding="none" bordered={false} className="mt-6 p-7">
          <div className="flex items-center gap-3">
            <Users className="text-blue-600" />
            <div>
              <h3 className="font-bold">Daftar Akun</h3>
              <p className="text-sm text-muted-foreground">
                {userCount.toLocaleString("id-ID")} akun
              </p>
            </div>
          </div>
          <ListFilters
            basePath="/pengaturan/akun"
            q={query}
            placeholder="Cari NIP/NI, nama, atau email..."
            selects={[
              {
                name: "role",
                label: "Semua role",
                value: roleFilter ?? "",
                options: Object.entries(roleLabels).map(([value, label]) => ({
                  value,
                  label,
                })),
              },
              {
                name: "aktif",
                label: "Semua status",
                value: q.aktif ?? "",
                options: [
                  { value: "aktif", label: "Aktif" },
                  { value: "nonaktif", label: "Nonaktif" },
                ],
              },
            ]}
          />
          {!isSuper && (
            <p className="mt-3 text-xs text-muted-foreground">
              Role hanya dapat diubah oleh Super Admin.
            </p>
          )}
          <div className="mt-5 overflow-x-auto">
            <Table className="min-w-[1100px]">
              <TableHeader>
                <TableRow>
                  <TableHead>NIP/NI</TableHead>
                  <TableHead>Nama & Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Simpan</TableHead>
                  <TableHead>Reset Password</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <b>{u.member?.employeeNumber ?? "Akun Pengelola"}</b>
                      <p className="text-xs text-slate-400">
                        {u.member?.memberNumber ?? ""}
                        {u.id === s.user.id ? " · Akun Anda" : ""}
                      </p>
                      {u.mustChangePassword && (
                        <p className="mt-1 text-xs font-semibold text-amber-600">
                          Belum ganti password
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <form
                        id={`account-${u.id}`}
                        action={updateAccount}
                        className="grid gap-2"
                      >
                        <input type="hidden" name="userId" value={u.id} />
                        <Input
                          name="name"
                          defaultValue={u.name}
                          required
                          size="compact"
                          surface="plain"
                        />
                        {u.member ? (
                          <>
                            <input type="hidden" name="email" value={u.email} />
                            <p className="truncate px-1 text-xs text-slate-400">
                              Login: NIP/NI
                            </p>
                          </>
                        ) : (
                          <Input
                            name="email"
                            type="email"
                            defaultValue={u.email}
                            required
                            size="compact"
                            surface="plain"
                          />
                        )}
                      </form>
                    </TableCell>
                    <TableCell>
                      {!isSuper && (
                        <input
                          type="hidden"
                          form={`account-${u.id}`}
                          name="role"
                          value={u.role}
                        />
                      )}
                      <Select
                        form={`account-${u.id}`}
                        name={isSuper ? "role" : undefined}
                        defaultValue={u.role}
                        disabled={!isSuper}
                        size="compact"
                        surface="plain"
                      >
                        {Object.entries(roleLabels).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Select
                        form={`account-${u.id}`}
                        name="isActive"
                        defaultValue={String(u.isActive)}
                        size="compact"
                        surface="plain"
                      >
                        <option value="true">Aktif</option>
                        <option value="false">Nonaktif</option>
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Button form={`account-${u.id}`} className="h-10 text-xs">
                        Simpan
                      </Button>
                    </TableCell>
                    <TableCell>
                      {u.member?.employeeNumber && (
                        <form action={resetPasswordToNip} className="mb-2">
                          <input type="hidden" name="userId" value={u.id} />
                          <Button
                            variant="warning"
                            size="sm"
                            className="font-semibold"
                          >
                            Reset ke NIP/NI
                          </Button>
                        </form>
                      )}
                      <form
                        action={resetAccountPassword}
                        className="flex gap-2"
                      >
                        <input type="hidden" name="userId" value={u.id} />
                        <Input
                          name="password"
                          type="password"
                          minLength={8}
                          required
                          placeholder="Password baru"
                          size="compact"
                          surface="plain"
                          className="w-40"
                        />
                        <button
                          title="Reset password"
                          className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700"
                        >
                          <KeyRound size={17} />
                        </button>
                      </form>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination
            basePath="/pengaturan/akun"
            query={{ q: query, role: roleFilter, aktif: q.aktif }}
            page={page}
            total={userCount}
          />
        </Card>
      </PageMain>
    </>
  );
}
