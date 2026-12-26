import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { Info, Save } from "lucide-react";
import { updateSavingsSetting } from "./actions";
import { fillPrincipalSavings } from "./fill-actions";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { authOptions } from "@/server/auth";
import { missingPrincipalWhere } from "@/server/principalSavings";
import { ledgerMessageByCode } from "@/server/ledger/errors";
import { prisma } from "@/server/prisma";
import { PageMain } from "@/components/shared/PageMain";
import { Alert } from "@/components/ui/alert";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/shared/FormField";

const fields = [
  {
    name: "principalAmount",
    label: "Simpanan pokok",
    hint: "Dibayar sekali saat anggota mendaftar.",
    key: "principalAmount",
    fallback: 500_000,
  },
  {
    name: "mandatoryPnsAmount",
    label: "Simpanan wajib PNS",
    hint: "Dibayar setiap bulan oleh anggota PNS.",
    key: "mandatoryPnsAmount",
    fallback: 300_000,
  },
  {
    name: "mandatoryPppkAmount",
    label: "Simpanan wajib PPPK & Paruh Waktu",
    hint: "Dibayar setiap bulan oleh anggota PPPK dan Paruh Waktu.",
    key: "mandatoryPppkAmount",
    fallback: 200_000,
  },
] as const;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    success?: string;
    error?: string;
    code?: string;
    filled?: string;
  }>;
}) {
  const s = await getServerSession(authOptions);
  if (!s) redirect("/login");
  if (!["SUPER_ADMIN", "ADMIN_KOPERASI"].includes(s.user.role))
    redirect("/dashboard");

  const q = await searchParams;
  const [setting, missingCount] = await Promise.all([
    prisma.savingsSetting.findUnique({ where: { id: "default" } }),
    prisma.member.count({ where: missingPrincipalWhere }),
  ]);
  const principal = setting?.principalAmount.toNumber() ?? 500_000;
  const rupiah = (value: number) => `Rp${value.toLocaleString("id-ID")}`;

  return (
    <>
      <AppSidebar />
      <Topbar
        user={s.user}
        title="Nominal Simpanan"
        subtitle="Atur besar simpanan pokok dan simpanan wajib"
      />
      <PageMain>
        {q.success && (
          <Alert variant="success" className="mb-5">
            Nominal simpanan berhasil disimpan.
          </Alert>
        )}
        {q.filled !== undefined && (
          <Alert variant="success" className="mb-5">
            {Number(q.filled) > 0
              ? `Simpanan pokok dicatat untuk ${Number(q.filled).toLocaleString("id-ID")} anggota aktif.`
              : "Semua anggota aktif sudah memiliki simpanan pokok."}
          </Alert>
        )}
        {q.error && (
          <Alert variant="error" className="mb-5">
            {q.error === "ledger"
              ? `Pengisian dibatalkan: ${ledgerMessageByCode(q.code) ?? "jurnal gagal dicatat."}`
              : "Nominal tidak valid. Isi angka bulat antara 0 dan 100.000.000."}
          </Alert>
        )}
        <SettingsTabs active="simpanan" />

        {!setting && (
          <div className="mb-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <Info size={18} className="mt-0.5 shrink-0" />
            <p>
              Nominal simpanan belum pernah disimpan, sehingga pencatatan
              simpanan baru ditolak. Isi dan simpan form ini untuk
              mengaktifkannya.
            </p>
          </div>
        )}

        <form
          action={updateSavingsSetting}
          className="max-w-2xl rounded-card border border-slate-200/70 bg-card p-5 shadow-sm sm:p-7"
        >
          <CardTitle>Besar simpanan anggota</CardTitle>
          <CardDescription>
            Nominal ini dipakai saat mencatat simpanan dan ditampilkan di
            landing page.
          </CardDescription>

          <div className="mt-6 space-y-5">
            {fields.map((field) => (
              <label
                key={field.name}
                className="block text-sm font-semibold text-slate-700"
              >
                {field.label}
                <div className="mt-2 flex h-12 items-center rounded-xl border border-border bg-card focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-50">
                  <span className="pl-4 text-slate-400">Rp</span>
                  <input
                    name={field.name}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100000000}
                    step={1000}
                    required
                    defaultValue={
                      setting ? Number(setting[field.key]) : field.fallback
                    }
                    className="h-full w-full bg-transparent px-3 font-normal text-slate-900 tabular-nums outline-none"
                  />
                </div>
                <span className="mt-1.5 block text-xs font-normal text-muted-foreground">
                  {field.hint}
                </span>
              </label>
            ))}
          </div>

          <div className="mt-7 flex justify-end">
            <Button size="lg">
              <Save size={18} />
              Simpan Nominal
            </Button>
          </div>
        </form>

        <Card className="mt-6 max-w-2xl">
          <CardTitle>Simpanan pokok anggota aktif</CardTitle>
          <CardDescription>
            Anggota baru (tambah manual atau impor) otomatis dicatat memiliki
            simpanan pokok. Gunakan ini untuk mengisi anggota aktif yang belum
            memilikinya.
          </CardDescription>

          {missingCount === 0 ? (
            <Alert
              variant="success"
              className="mt-5 rounded-xl px-4 py-3 font-medium"
            >
              Semua anggota aktif sudah memiliki simpanan pokok.
            </Alert>
          ) : (
            <form action={fillPrincipalSavings} className="mt-5 space-y-4">
              <dl className="grid gap-4 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-medium tracking-wider text-slate-400 uppercase">
                    Anggota belum punya
                  </dt>
                  <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                    {missingCount.toLocaleString("id-ID")} anggota
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium tracking-wider text-slate-400 uppercase">
                    Total yang akan dicatat
                  </dt>
                  <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
                    {rupiah(missingCount * principal)}
                  </dd>
                </div>
              </dl>
              <FormField label="Masuk ke kas">
                <Select
                  name="channel"
                  defaultValue="BANK"
                  surface="plain"
                  className="font-normal"
                >
                  <option value="BANK">Kas Umum – Rekening Bank</option>
                  <option value="TUNAI">Kas Umum – Uang Tunai</option>
                </Select>
              </FormField>
              <label className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <input
                  type="checkbox"
                  name="confirm"
                  required
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Saya mengerti saldo kas bertambah{" "}
                  {rupiah(missingCount * principal)} dan jurnal pembukuan dibuat
                  untuk {missingCount.toLocaleString("id-ID")} anggota. Tindakan
                  ini tidak bisa dibatalkan sekaligus.
                </span>
              </label>
              <Button size="lg">
                Catat simpanan pokok {missingCount.toLocaleString("id-ID")}{" "}
                anggota
              </Button>
            </form>
          )}
        </Card>
      </PageMain>
    </>
  );
}
