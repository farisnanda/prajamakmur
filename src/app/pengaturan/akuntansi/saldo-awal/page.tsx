import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LedgerError, ledgerMessageByCode } from "@/lib/ledger/errors";
import { computeOpening, openingState, parseManualInputs, type OpeningPreview } from "@/lib/ledger/openingBalance";
import { postOpeningAction, voidOpeningAction } from "./actions";

const VIEW_ROLES = ["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA", "PENGURUS", "AUDITOR", "KETUA_KOPERASI"];
const EDIT_ROLES = ["SUPER_ADMIN", "BENDAHARA"];
const FREE_ROWS = 3;
const SUCCESS: Record<string, string> = { posted: "Saldo awal diposting.", voided: "Saldo awal dibatalkan; Anda dapat memposting ulang." };

const input = "h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm";
const button =
  "inline-flex h-10 items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700";
const ghost =
  "inline-flex h-10 items-center rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50";
const rupiah = (v: { toString(): string }) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 }).format(Number(v.toString()));

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!VIEW_ROLES.includes(session.user.role)) redirect("/dashboard");
  const canEdit = EDIT_ROLES.includes(session.user.role);
  const raw = await searchParams;
  const q: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );

  const [accounts, cashAccounts, state] = await Promise.all([
    prisma.account.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    prisma.cashAccount.findMany({ orderBy: { name: "asc" } }),
    openingState(prisma),
  ]);
  const nameOf = new Map(accounts.map((a) => [a.code, a.name]));
  const fixedCodes = [...new Set([...cashAccounts.map((c) => c.accountCode).filter((c): c is string => !!c), "1201"])].filter((c) =>
    nameOf.has(c),
  );
  const manualCodes = new Set([...fixedCodes, "1103", "3101", "3102", "2101", "3106"]);
  const freeAccounts = accounts.filter((a) => !manualCodes.has(a.code));

  let preview: OpeningPreview | null = null;
  let previewError: string | null = null;
  try {
    preview = await computeOpening(prisma, parseManualInputs((k) => q[k], fixedCodes, FREE_ROWS));
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    previewError = ledgerMessageByCode(error.code);
  }

  const error =
    q.error === "ledger" ? (ledgerMessageByCode(q.code) ?? "Terjadi kesalahan pada pencatatan jurnal.") : previewError;
  const success = q.success && Object.hasOwn(SUCCESS, q.success) ? SUCCESS[q.success] : null;
  const formKeys = [...fixedCodes.map((c) => `amt-${c}`), ...Array.from({ length: FREE_ROWS }, (_, i) => [`xc-${i}`, `xa-${i}`]).flat()];

  return (
    <>
      <AppSidebar />
      <Topbar user={session.user} title="Saldo Awal" subtitle="Saldo pembukaan buku besar dari data migrasi" />
      <main className="min-h-screen bg-slate-50 px-4 pb-12 pt-24 sm:px-6 lg:ml-[280px] lg:px-10 lg:pt-28">
        {error && (
          <div role="alert" className="mb-5 rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">
            {error}
          </div>
        )}
        {success && <div className="mb-5 rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-700">{success}</div>}
        <SettingsTabs active="akuntansi" />
        <p className="mb-5 text-sm">
          <Link href="/pengaturan/akuntansi" className="font-semibold text-blue-600 hover:underline">
            &larr; Kembali ke Pengaturan Akuntansi
          </Link>
        </p>
        {!canEdit && (
          <p className="mb-5 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
            Anda hanya dapat melihat. Posting dan pembatalan hanya oleh Bendahara atau Super Admin.
          </p>
        )}

        <section className="rounded-card border border-slate-200/70 bg-white p-5 shadow-sm sm:p-7">
          <h3 className="text-base font-semibold text-slate-900 sm:text-lg">Isian manual</h3>
          <p className="mt-1 text-sm text-slate-500">
            Isi saldo kas, inventaris, dan akun lain pada tanggal pembukaan. Piutang pinjaman dan simpanan dari data migrasi (tanpa baris kas)
            dihitung otomatis; selisih masuk ke Saldo Awal Modal (3106).
          </p>
          <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2">
            {fixedCodes.map((c) => (
              <label key={c} className="text-sm text-slate-600">
                {c} {nameOf.get(c)}
                <input name={`amt-${c}`} defaultValue={q[`amt-${c}`] ?? ""} inputMode="decimal" placeholder="0" className={`${input} mt-1 w-full`} />
              </label>
            ))}
            {Array.from({ length: FREE_ROWS }, (_, i) => (
              <div key={i} className="flex gap-2 sm:col-span-2">
                <select name={`xc-${i}`} defaultValue={q[`xc-${i}`] ?? ""} aria-label={`Akun lain ${i + 1}`} className={`${input} min-w-[260px]`}>
                  <option value="">Akun lain (opsional)</option>
                  {freeAccounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} {a.name}
                    </option>
                  ))}
                </select>
                <input name={`xa-${i}`} defaultValue={q[`xa-${i}`] ?? ""} inputMode="decimal" placeholder="Nominal" aria-label={`Nominal akun lain ${i + 1}`} className={`${input} w-48`} />
              </div>
            ))}
            <div className="sm:col-span-2">
              <button className={ghost}>Hitung pratinjau</button>
            </div>
          </form>
        </section>

        {preview && (
          <section className="mt-6 rounded-card border border-slate-200/70 bg-white p-5 shadow-sm sm:p-7">
            <h3 className="text-base font-semibold text-slate-900 sm:text-lg">Pratinjau</h3>
            <p className="mt-1 text-sm text-slate-500">
              Tanggal pembukaan: {new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: "Asia/Jakarta" }).format(preview.date)}
            </p>
            <dl className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-5">
              <div><dt className="text-xs uppercase text-slate-400">Piutang otomatis</dt><dd className="font-semibold text-slate-900">{rupiah(preview.autoPiutang)}</dd></div>
              <div><dt className="text-xs uppercase text-slate-400">Simpanan pokok</dt><dd className="font-semibold text-slate-900">{rupiah(preview.autoSimpanan.POKOK)}</dd></div>
              <div><dt className="text-xs uppercase text-slate-400">Simpanan wajib</dt><dd className="font-semibold text-slate-900">{rupiah(preview.autoSimpanan.WAJIB)}</dd></div>
              <div><dt className="text-xs uppercase text-slate-400">Simpanan sukarela</dt><dd className="font-semibold text-slate-900">{rupiah(preview.autoSimpanan.SUKARELA)}</dd></div>
              <div><dt className="text-xs uppercase text-slate-400">Selisih (3106)</dt><dd className="font-semibold text-slate-900">{rupiah(preview.plug)}</dd></div>
            </dl>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-slate-400">
                    <th className="py-3">Akun</th>
                    <th className="text-right">Debit</th>
                    <th className="text-right">Kredit</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.map((l, i) => (
                    <tr key={i} className="border-b border-slate-50 text-slate-600">
                      <td className="py-2">{l.accountCode} {nameOf.get(l.accountCode)}</td>
                      <td className="text-right">{l.debit.isZero() ? "" : rupiah(l.debit)}</td>
                      <td className="text-right">{l.credit.isZero() ? "" : rupiah(l.credit)}</td>
                    </tr>
                  ))}
                  {preview.lines.length === 0 && (
                    <tr><td colSpan={3} className="py-3 text-slate-400">Belum ada saldo.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {canEdit && (
              <div className="mt-5 flex flex-wrap gap-3">
                {state.activeJournalId ? (
                  <form action={voidOpeningAction}>
                    <button className={ghost}>Batalkan saldo awal</button>
                  </form>
                ) : (
                  <form action={postOpeningAction}>
                    <input type="hidden" name="codes" value={fixedCodes.join(",")} />
                    {formKeys.map((k) => (
                      <input key={k} type="hidden" name={k} value={q[k] ?? ""} />
                    ))}
                    <button className={button} disabled={preview.lines.length === 0}>Posting saldo awal</button>
                  </form>
                )}
              </div>
            )}
            {state.activeJournalId && (
              <p className="mt-3 text-sm text-slate-500">Saldo awal sudah diposting. Batalkan dahulu untuk memposting ulang.</p>
            )}
          </section>
        )}
      </main>
    </>
  );
}
