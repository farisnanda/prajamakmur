import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LedgerError, ledgerMessageByCode } from "@/lib/ledger/errors";
import {
  computeOpening,
  openingState,
  parseManualInputs,
  type OpeningPreview,
} from "@/lib/ledger/openingBalance";
import { postOpeningAction, voidOpeningAction } from "./actions";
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
const FREE_ROWS = 3;
const SUCCESS: Record<string, string> = {
  posted: "Saldo awal diposting.",
  voided: "Saldo awal dibatalkan; Anda dapat memposting ulang.",
};

const rupiah = (v: { toString(): string }) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 2,
  }).format(Number(v.toString()));

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!VIEW_ROLES.includes(session.user.role)) redirect("/dashboard");
  const canEdit = EDIT_ROLES.includes(session.user.role);
  const raw = await searchParams;
  const q: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );

  const [accounts, cashAccounts, state] = await Promise.all([
    prisma.account.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
    }),
    prisma.cashAccount.findMany({ orderBy: { name: "asc" } }),
    openingState(prisma),
  ]);
  const nameOf = new Map(accounts.map((a) => [a.code, a.name]));
  const fixedCodes = [
    ...new Set([
      ...cashAccounts.map((c) => c.accountCode).filter((c): c is string => !!c),
      "1201",
    ]),
  ].filter((c) => nameOf.has(c));
  const manualCodes = new Set([
    ...fixedCodes,
    "1103",
    "3101",
    "3102",
    "2101",
    "3106",
  ]);
  const freeAccounts = accounts.filter((a) => !manualCodes.has(a.code));

  let preview: OpeningPreview | null = null;
  let previewError: string | null = null;
  try {
    preview = await computeOpening(
      prisma,
      parseManualInputs((k) => q[k], fixedCodes, FREE_ROWS),
    );
  } catch (error) {
    if (!(error instanceof LedgerError)) throw error;
    previewError = ledgerMessageByCode(error.code);
  }

  const error =
    q.error === "ledger"
      ? (ledgerMessageByCode(q.code) ??
        "Terjadi kesalahan pada pencatatan jurnal.")
      : previewError;
  const success =
    q.success && Object.hasOwn(SUCCESS, q.success) ? SUCCESS[q.success] : null;
  const formKeys = [
    ...fixedCodes.map((c) => `amt-${c}`),
    ...Array.from({ length: FREE_ROWS }, (_, i) => [
      `xc-${i}`,
      `xa-${i}`,
    ]).flat(),
  ];

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Saldo Awal"
        subtitle="Saldo pembukaan buku besar dari data migrasi"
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
            href="/pengaturan/akuntansi"
            className="font-semibold text-blue-600 hover:underline"
          >
            &larr; Kembali ke Pengaturan Akuntansi
          </Link>
        </p>
        {!canEdit && (
          <p className="mb-5 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-600">
            Anda hanya dapat melihat. Posting dan pembatalan hanya oleh
            Bendahara atau Super Admin.
          </p>
        )}

        <Card>
          <CardTitle>Isian manual</CardTitle>
          <CardDescription>
            Isi saldo kas, inventaris, dan akun lain pada tanggal pembukaan.
            Piutang pinjaman dan simpanan dari data migrasi (tanpa baris kas)
            dihitung otomatis; selisih masuk ke Saldo Awal Modal (3106).
          </CardDescription>
          <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2">
            {fixedCodes.map((c) => (
              <label key={c} className="text-sm text-slate-600">
                {c} {nameOf.get(c)}
                <Input
                  name={`amt-${c}`}
                  defaultValue={q[`amt-${c}`] ?? ""}
                  inputMode="decimal"
                  placeholder="0"
                  surface="plain"
                  className="mt-1 w-full"
                />
              </label>
            ))}
            {Array.from({ length: FREE_ROWS }, (_, i) => (
              <div key={i} className="flex gap-2 sm:col-span-2">
                <Select
                  name={`xc-${i}`}
                  defaultValue={q[`xc-${i}`] ?? ""}
                  aria-label={`Akun lain ${i + 1}`}
                  surface="plain"
                  className="min-w-[260px]"
                >
                  <option value="">Akun lain (opsional)</option>
                  {freeAccounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} {a.name}
                    </option>
                  ))}
                </Select>
                <Input
                  name={`xa-${i}`}
                  defaultValue={q[`xa-${i}`] ?? ""}
                  inputMode="decimal"
                  placeholder="Nominal"
                  aria-label={`Nominal akun lain ${i + 1}`}
                  surface="plain"
                  className="w-48"
                />
              </div>
            ))}
            <div className="sm:col-span-2">
              <Button
                variant="outline"
                className="h-10 px-4 font-semibold text-slate-600"
              >
                Hitung pratinjau
              </Button>
            </div>
          </form>
        </Card>

        {preview && (
          <Card className="mt-6">
            <CardTitle>Pratinjau</CardTitle>
            <CardDescription>
              Tanggal pembukaan:{" "}
              {new Intl.DateTimeFormat("id-ID", {
                dateStyle: "long",
                timeZone: "Asia/Jakarta",
              }).format(preview.date)}
            </CardDescription>
            <dl className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-5">
              <div>
                <dt className="text-xs text-slate-400 uppercase">
                  Piutang otomatis
                </dt>
                <dd className="font-semibold text-slate-900">
                  {rupiah(preview.autoPiutang)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400 uppercase">
                  Simpanan pokok
                </dt>
                <dd className="font-semibold text-slate-900">
                  {rupiah(preview.autoSimpanan.POKOK)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400 uppercase">
                  Simpanan wajib
                </dt>
                <dd className="font-semibold text-slate-900">
                  {rupiah(preview.autoSimpanan.WAJIB)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400 uppercase">
                  Simpanan sukarela
                </dt>
                <dd className="font-semibold text-slate-900">
                  {rupiah(preview.autoSimpanan.SUKARELA)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400 uppercase">
                  Selisih (3106)
                </dt>
                <dd className="font-semibold text-slate-900">
                  {rupiah(preview.plug)}
                </dd>
              </div>
            </dl>
            <div className="mt-4 overflow-x-auto">
              <Table className="w-full min-w-[520px] text-left text-sm">
                <TableHeader>
                  <TableRow className="border-b border-slate-100 text-xs tracking-wider text-slate-400 uppercase">
                    <TableHead className="py-3">Akun</TableHead>
                    <TableHead className="text-right">Debit</TableHead>
                    <TableHead className="text-right">Kredit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.lines.map((l, i) => (
                    <TableRow
                      key={i}
                      className="border-b border-slate-50 text-slate-600"
                    >
                      <TableCell className="py-2">
                        {l.accountCode} {nameOf.get(l.accountCode)}
                      </TableCell>
                      <TableCell className="text-right">
                        {l.debit.isZero() ? "" : rupiah(l.debit)}
                      </TableCell>
                      <TableCell className="text-right">
                        {l.credit.isZero() ? "" : rupiah(l.credit)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {preview.lines.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} className="py-3 text-slate-400">
                        Belum ada saldo.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {canEdit && (
              <div className="mt-5 flex flex-wrap gap-3">
                {state.activeJournalId ? (
                  <form action={voidOpeningAction}>
                    <Button
                      variant="outline"
                      className="h-10 px-4 font-semibold text-slate-600"
                    >
                      Batalkan saldo awal
                    </Button>
                  </form>
                ) : (
                  <form action={postOpeningAction}>
                    <input
                      type="hidden"
                      name="codes"
                      value={fixedCodes.join(",")}
                    />
                    {formKeys.map((k) => (
                      <input
                        key={k}
                        type="hidden"
                        name={k}
                        value={q[k] ?? ""}
                      />
                    ))}
                    <Button
                      className="h-10 font-semibold"
                      disabled={preview.lines.length === 0}
                    >
                      Posting saldo awal
                    </Button>
                  </form>
                )}
              </div>
            )}
            {state.activeJournalId && (
              <p className="mt-3 text-sm text-slate-500">
                Saldo awal sudah diposting. Batalkan dahulu untuk memposting
                ulang.
              </p>
            )}
          </Card>
        )}
      </PageMain>
    </>
  );
}
