import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { PostingRuleDef } from "@/lib/ledger/defaults";
import {
  saveAccount,
  saveCashMapping,
  saveRule,
  setAccountActive,
} from "./actions";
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
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

const VIEW_ROLES = [
  "SUPER_ADMIN",
  "ADMIN_KOPERASI",
  "BENDAHARA",
  "PENGURUS",
  "AUDITOR",
  "KETUA_KOPERASI",
];
const EDIT_ROLES = ["SUPER_ADMIN", "BENDAHARA"];

const ERRORS: Record<string, string> = {
  invalid: "Data belum valid. Periksa kembali isian Anda.",
  duplicate: "Kode akun sudah dipakai.",
  inuse:
    "Akun masih dipakai aturan posting atau pemetaan kas, jadi tidak bisa dinonaktifkan.",
  rule: "Aturan ditolak: akun harus ada dan aktif, dan debit harus sama dengan kredit.",
  inactive: "Akun yang dipilih nonaktif.",
  cash: "Akun kas harus berkategori Aset.",
};
const SUCCESS: Record<string, string> = {
  account: "Akun tersimpan.",
  active: "Status akun diperbarui.",
  rule: "Aturan posting tersimpan (versi naik satu).",
  "rule-same": "Tidak ada perubahan pada aturan.",
  cash: "Pemetaan kas tersimpan.",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!VIEW_ROLES.includes(session.user.role)) redirect("/dashboard");
  const canEdit = EDIT_ROLES.includes(session.user.role);
  const q = await searchParams;

  const [accounts, ruleRows, cashAccounts] = await Promise.all([
    prisma.account.findMany({ orderBy: { code: "asc" } }),
    prisma.postingRule.findMany({ orderBy: { eventType: "asc" } }),
    prisma.cashAccount.findMany({ orderBy: { name: "asc" } }),
  ]);
  const activeAccounts = accounts.filter((a) => a.isActive);
  const assetAccounts = activeAccounts.filter((a) => a.category === "ASET");
  const nameOf = new Map(accounts.map((a) => [a.code, a.name]));

  const error =
    q.error && Object.hasOwn(ERRORS, q.error) ? ERRORS[q.error] : null;
  const success =
    q.success && Object.hasOwn(SUCCESS, q.success) ? SUCCESS[q.success] : null;

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Pengaturan Akuntansi"
        subtitle="Daftar akun, aturan posting jurnal, dan pemetaan kas"
      />
      <PageMain>
        {error && (
          <Alert variant="error" className="mb-5">
            {error}
          </Alert>
        )}
        {success && (
          <Alert variant="success" className="mb-5">
            {success}
          </Alert>
        )}
        <SettingsTabs active="akuntansi" />
        <p className="mb-5 text-sm">
          <Link
            href="/pengaturan/akuntansi/saldo-awal"
            className="font-semibold text-blue-600 hover:underline"
          >
            Saldo awal &rarr;
          </Link>
        </p>
        {!canEdit && (
          <p className="mb-5 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
            Anda hanya dapat melihat. Perubahan hanya oleh Bendahara atau Super
            Admin.
          </p>
        )}

        <Card>
          <CardTitle>Daftar akun</CardTitle>
          <CardDescription>
            Kode tidak dapat diubah setelah dibuat. Akun yang dipakai aturan
            posting tidak bisa dinonaktifkan.
          </CardDescription>
          <div className="mt-4 overflow-x-auto">
            <Table className="w-full min-w-[760px] text-left text-sm">
              <TableHeader>
                <TableRow className="border-b border-slate-100 text-xs tracking-wider text-slate-400 uppercase">
                  <TableHead className="py-3">Kode</TableHead>
                  <TableHead>Nama</TableHead>
                  <TableHead>Kategori</TableHead>
                  <TableHead>Saldo normal</TableHead>
                  <TableHead>Laporan</TableHead>
                  <TableHead>Status</TableHead>
                  {canEdit && (
                    <TableHead className="text-right">Aksi</TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.map((a) => (
                  <TableRow
                    key={a.id}
                    className="border-b border-slate-50 text-slate-600"
                  >
                    <TableCell className="py-2 font-mono font-semibold text-slate-900">
                      {a.code}
                    </TableCell>
                    <TableCell>
                      {canEdit ? (
                        <form action={saveAccount} className="flex gap-2">
                          <input type="hidden" name="id" value={a.id} />
                          <Input
                            name="name"
                            defaultValue={a.name}
                            required
                            minLength={2}
                            maxLength={120}
                            aria-label={`Nama akun ${a.code}`}
                            surface="plain"
                            className="h-9 w-full min-w-[220px]"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            className="font-semibold text-slate-600"
                          >
                            Simpan
                          </Button>
                        </form>
                      ) : (
                        a.name
                      )}
                    </TableCell>
                    <TableCell>{a.category}</TableCell>
                    <TableCell>{a.normalBalance}</TableCell>
                    <TableCell>{a.reportType}</TableCell>
                    <TableCell>
                      <span
                        className={
                          a.isActive ? "text-emerald-700" : "text-slate-400"
                        }
                      >
                        {a.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </TableCell>
                    {canEdit && (
                      <TableCell className="text-right">
                        <form
                          action={setAccountActive.bind(
                            null,
                            a.id,
                            !a.isActive,
                          )}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            className="font-semibold text-slate-600"
                          >
                            {a.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </Button>
                        </form>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {canEdit && (
            <form
              action={saveAccount}
              className="mt-6 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-6"
            >
              <p className="text-sm font-semibold text-slate-900 sm:col-span-6">
                Tambah akun
              </p>
              <Input
                name="code"
                required
                pattern="\d{4}"
                maxLength={4}
                placeholder="Kode (4 angka)"
                aria-label="Kode akun"
                surface="plain"
              />
              <Input
                name="name"
                required
                minLength={2}
                maxLength={120}
                placeholder="Nama akun"
                aria-label="Nama akun"
                surface="plain"
                className="sm:col-span-2"
              />
              <Select
                name="category"
                required
                aria-label="Kategori"
                surface="plain"
              >
                {["ASET", "KEWAJIBAN", "EKUITAS", "PENDAPATAN", "BEBAN"].map(
                  (c) => (
                    <option key={c}>{c}</option>
                  ),
                )}
              </Select>
              <Select
                name="normalBalance"
                required
                aria-label="Saldo normal"
                surface="plain"
              >
                <option>DEBIT</option>
                <option>KREDIT</option>
              </Select>
              <Select
                name="reportType"
                required
                aria-label="Laporan"
                surface="plain"
              >
                <option>NERACA</option>
                <option>PHU</option>
              </Select>
              <div className="sm:col-span-6">
                <Button className="h-10 font-semibold">Tambah akun</Button>
              </div>
            </form>
          )}
        </Card>

        <Card className="mt-6">
          <CardTitle>Aturan posting jurnal</CardTitle>
          <CardDescription>
            Baris &ldquo;Kas&rdquo; mengikuti akun kas yang dipakai transaksi
            (lihat pemetaan di bawah). Menyimpan perubahan menaikkan versi
            aturan; jurnal lama tidak berubah.
          </CardDescription>
          <div className="mt-4 space-y-4">
            {ruleRows.map((row) => {
              const lines = row.lines as PostingRuleDef["lines"];
              return (
                <form
                  key={row.id}
                  action={saveRule}
                  className="rounded-2xl border border-slate-100 p-4"
                >
                  <input type="hidden" name="eventType" value={row.eventType} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {row.eventType}
                    </p>
                    <p className="text-xs text-slate-400">
                      Versi {row.version}
                    </p>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {lines.map((line, i) => (
                      <li
                        key={i}
                        className="flex flex-wrap items-center gap-3 text-sm text-slate-600"
                      >
                        <span className="w-16 text-xs font-semibold text-slate-400 uppercase">
                          {line.side === "DEBIT" ? "Debit" : "Kredit"}
                        </span>
                        {line.account === "KAS" ? (
                          <span className="font-medium text-slate-900">
                            Kas (sesuai pemetaan)
                          </span>
                        ) : canEdit ? (
                          <Select
                            name={`line-${i}`}
                            defaultValue={line.account}
                            aria-label={`${row.eventType} ${line.side} ${i + 1}`}
                            surface="plain"
                            className="h-9 min-w-sidebar"
                          >
                            {accounts
                              .filter(
                                (a) => a.isActive || a.code === line.account,
                              )
                              .map((a) => (
                                <option key={a.code} value={a.code}>
                                  {a.code} {a.name}
                                  {a.isActive ? "" : " (nonaktif)"}
                                </option>
                              ))}
                          </Select>
                        ) : (
                          <span className="font-medium text-slate-900">
                            {line.account} {nameOf.get(line.account)}
                          </span>
                        )}
                        <span className="text-xs text-slate-400">
                          {line.amountKey}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {canEdit && (
                    <div className="mt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        className="font-semibold text-slate-600"
                      >
                        Simpan aturan
                      </Button>
                    </div>
                  )}
                </form>
              );
            })}
            {ruleRows.length === 0 && (
              <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Aturan posting belum ada. Jalankan{" "}
                <code>npm run ledger:seed</code>.
              </p>
            )}
          </div>
        </Card>

        <Card className="mt-6 max-w-3xl">
          <CardTitle>Pemetaan kas ke akun</CardTitle>
          <div className="mt-4 space-y-3">
            {cashAccounts.map((c) => (
              <form
                key={c.id}
                action={saveCashMapping}
                className="flex flex-wrap items-center gap-3"
              >
                <input type="hidden" name="cashAccountId" value={c.id} />
                <span className="w-56 text-sm font-medium text-slate-900">
                  {c.name}
                </span>
                {canEdit ? (
                  <>
                    <Select
                      name="accountCode"
                      defaultValue={c.accountCode ?? ""}
                      required
                      aria-label={`Akun untuk ${c.name}`}
                      surface="plain"
                      className="min-w-[260px]"
                    >
                      {!c.accountCode && (
                        <option value="" disabled>
                          Belum dipetakan
                        </option>
                      )}
                      {assetAccounts.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      className="font-semibold text-slate-600"
                    >
                      Simpan
                    </Button>
                  </>
                ) : (
                  <span className="text-sm text-slate-600">
                    {c.accountCode
                      ? `${c.accountCode} ${nameOf.get(c.accountCode) ?? ""}`
                      : "Belum dipetakan"}
                  </span>
                )}
              </form>
            ))}
          </div>
        </Card>
      </PageMain>
    </>
  );
}
