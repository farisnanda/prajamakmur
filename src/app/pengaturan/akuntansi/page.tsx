import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { PostingRuleDef } from "@/lib/ledger/defaults";
import { saveAccount, saveCashMapping, saveRule, setAccountActive } from "./actions";

const VIEW_ROLES = ["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA", "PENGURUS", "AUDITOR", "KETUA_KOPERASI"];
const EDIT_ROLES = ["SUPER_ADMIN", "BENDAHARA"];

const ERRORS: Record<string, string> = {
  invalid: "Data belum valid. Periksa kembali isian Anda.",
  duplicate: "Kode akun sudah dipakai.",
  inuse: "Akun masih dipakai aturan posting atau pemetaan kas, jadi tidak bisa dinonaktifkan.",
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

const input = "h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm";
const button =
  "inline-flex h-10 items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700";
const ghost =
  "inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50";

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

  const error = q.error && Object.hasOwn(ERRORS, q.error) ? ERRORS[q.error] : null;
  const success = q.success && Object.hasOwn(SUCCESS, q.success) ? SUCCESS[q.success] : null;

  return (
    <>
      <AppSidebar />
      <Topbar user={session.user} title="Pengaturan Akuntansi" subtitle="Daftar akun, aturan posting jurnal, dan pemetaan kas" />
      <main className="min-h-screen bg-slate-50 px-4 pb-12 pt-24 sm:px-6 lg:ml-[280px] lg:px-10 lg:pt-28">
        {error && (
          <div role="alert" className="mb-5 rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-5 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{success}</div>
        )}
        <SettingsTabs active="akuntansi" />
        <p className="mb-5 text-sm">
          <Link href="/pengaturan/akuntansi/saldo-awal" className="font-semibold text-blue-600 hover:underline">
            Saldo awal &rarr;
          </Link>
        </p>
        {!canEdit && (
          <p className="mb-5 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
            Anda hanya dapat melihat. Perubahan hanya oleh Bendahara atau Super Admin.
          </p>
        )}

        <section className="rounded-card border border-slate-200/70 bg-white p-5 shadow-sm sm:p-7">
          <h3 className="text-base font-semibold text-slate-900 sm:text-lg">Daftar akun</h3>
          <p className="mt-1 text-sm text-slate-500">
            Kode tidak dapat diubah setelah dibuat. Akun yang dipakai aturan posting tidak bisa dinonaktifkan.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3">Kode</th>
                  <th>Nama</th>
                  <th>Kategori</th>
                  <th>Saldo normal</th>
                  <th>Laporan</th>
                  <th>Status</th>
                  {canEdit && <th className="text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {accounts.map((a) => (
                  <tr key={a.id} className="border-b border-slate-50 text-slate-600">
                    <td className="py-2 font-mono font-semibold text-slate-900">{a.code}</td>
                    <td>
                      {canEdit ? (
                        <form action={saveAccount} className="flex gap-2">
                          <input type="hidden" name="id" value={a.id} />
                          <input name="name" defaultValue={a.name} required minLength={2} maxLength={120} aria-label={`Nama akun ${a.code}`} className={`${input} h-9 w-full min-w-[220px]`} />
                          <button className={ghost}>Simpan</button>
                        </form>
                      ) : (
                        a.name
                      )}
                    </td>
                    <td>{a.category}</td>
                    <td>{a.normalBalance}</td>
                    <td>{a.reportType}</td>
                    <td>
                      <span className={a.isActive ? "text-emerald-700" : "text-slate-400"}>
                        {a.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="text-right">
                        <form action={setAccountActive.bind(null, a.id, !a.isActive)}>
                          <button className={ghost}>{a.isActive ? "Nonaktifkan" : "Aktifkan"}</button>
                        </form>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <form action={saveAccount} className="mt-6 grid gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-6">
              <p className="text-sm font-semibold text-slate-900 sm:col-span-6">Tambah akun</p>
              <input name="code" required pattern="\d{4}" maxLength={4} placeholder="Kode (4 angka)" aria-label="Kode akun" className={input} />
              <input name="name" required minLength={2} maxLength={120} placeholder="Nama akun" aria-label="Nama akun" className={`${input} sm:col-span-2`} />
              <select name="category" required aria-label="Kategori" className={input}>
                {["ASET", "KEWAJIBAN", "EKUITAS", "PENDAPATAN", "BEBAN"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select name="normalBalance" required aria-label="Saldo normal" className={input}>
                <option>DEBIT</option>
                <option>KREDIT</option>
              </select>
              <select name="reportType" required aria-label="Laporan" className={input}>
                <option>NERACA</option>
                <option>PHU</option>
              </select>
              <div className="sm:col-span-6">
                <button className={button}>Tambah akun</button>
              </div>
            </form>
          )}
        </section>

        <section className="mt-6 rounded-card border border-slate-200/70 bg-white p-5 shadow-sm sm:p-7">
          <h3 className="text-base font-semibold text-slate-900 sm:text-lg">Aturan posting jurnal</h3>
          <p className="mt-1 text-sm text-slate-500">
            Baris &ldquo;Kas&rdquo; mengikuti akun kas yang dipakai transaksi (lihat pemetaan di bawah). Menyimpan
            perubahan menaikkan versi aturan; jurnal lama tidak berubah.
          </p>
          <div className="mt-4 space-y-4">
            {ruleRows.map((row) => {
              const lines = row.lines as PostingRuleDef["lines"];
              return (
                <form key={row.id} action={saveRule} className="rounded-2xl border border-slate-100 p-4">
                  <input type="hidden" name="eventType" value={row.eventType} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{row.eventType}</p>
                    <p className="text-xs text-slate-400">Versi {row.version}</p>
                  </div>
                  <ul className="mt-3 space-y-2">
                    {lines.map((line, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
                        <span className="w-16 text-xs font-semibold uppercase text-slate-400">
                          {line.side === "DEBIT" ? "Debit" : "Kredit"}
                        </span>
                        {line.account === "KAS" ? (
                          <span className="font-medium text-slate-900">Kas (sesuai pemetaan)</span>
                        ) : canEdit ? (
                          <select name={`line-${i}`} defaultValue={line.account} aria-label={`${row.eventType} ${line.side} ${i + 1}`} className={`${input} h-9 min-w-[280px]`}>
                            {accounts
                              .filter((a) => a.isActive || a.code === line.account)
                              .map((a) => (
                                <option key={a.code} value={a.code}>
                                  {a.code} {a.name}
                                  {a.isActive ? "" : " (nonaktif)"}
                                </option>
                              ))}
                          </select>
                        ) : (
                          <span className="font-medium text-slate-900">
                            {line.account} {nameOf.get(line.account)}
                          </span>
                        )}
                        <span className="text-xs text-slate-400">{line.amountKey}</span>
                      </li>
                    ))}
                  </ul>
                  {canEdit && (
                    <div className="mt-3">
                      <button className={ghost}>Simpan aturan</button>
                    </div>
                  )}
                </form>
              );
            })}
            {ruleRows.length === 0 && (
              <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Aturan posting belum ada. Jalankan <code>npm run ledger:seed</code>.
              </p>
            )}
          </div>
        </section>

        <section className="mt-6 max-w-3xl rounded-card border border-slate-200/70 bg-white p-5 shadow-sm sm:p-7">
          <h3 className="text-base font-semibold text-slate-900 sm:text-lg">Pemetaan kas ke akun</h3>
          <div className="mt-4 space-y-3">
            {cashAccounts.map((c) => (
              <form key={c.id} action={saveCashMapping} className="flex flex-wrap items-center gap-3">
                <input type="hidden" name="cashAccountId" value={c.id} />
                <span className="w-56 text-sm font-medium text-slate-900">{c.name}</span>
                {canEdit ? (
                  <>
                    <select name="accountCode" defaultValue={c.accountCode ?? ""} required aria-label={`Akun untuk ${c.name}`} className={`${input} min-w-[260px]`}>
                      {!c.accountCode && <option value="" disabled>Belum dipetakan</option>}
                      {assetAccounts.map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} {a.name}
                        </option>
                      ))}
                    </select>
                    <button className={ghost}>Simpan</button>
                  </>
                ) : (
                  <span className="text-sm text-slate-600">
                    {c.accountCode ? `${c.accountCode} ${nameOf.get(c.accountCode) ?? ""}` : "Belum dipetakan"}
                  </span>
                )}
              </form>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
