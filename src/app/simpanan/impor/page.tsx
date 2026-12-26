import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { PageMain } from "@/components/shared/PageMain";
import { SaldoImportForm } from "@/components/savings/SaldoImportForm";
import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { authOptions } from "@/server/auth";

export const metadata = { title: "Impor Saldo Simpanan 2025" };

export default async function ImporSaldoPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (!["SUPER_ADMIN", "ADMIN_KOPERASI", "BENDAHARA"].includes(session.user.role)) redirect("/dashboard");

  return (
    <>
      <AppSidebar />
      <Topbar user={session.user} title="Impor Saldo 2025" subtitle="Saldo simpanan wajib dan sukarela per 31 Desember 2025" />
      <PageMain>
        <Card bordered={false}>
          <h3 className="text-lg font-bold">Impor Saldo Simpanan per 31 Des 2025</h3>
          <p className="mb-5 text-sm text-muted-foreground">
            Excel dianggap saldo benar. Aplikasi mencatat selisihnya per anggota (dicocokkan lewat NIP) sebagai satu
            transaksi bertanggal 31 Des 2025, tanpa kas dan tanpa jurnal sendiri. Simpanan pokok dan data 2026 tidak
            disentuh. Memakai file yang sama dua kali tidak menambah apa pun.
          </p>
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm">
            <a
              href="/prajamakmur/simpanan/impor/template"
              className={buttonVariants({ variant: "outline", className: "h-10 gap-2 font-semibold text-slate-800" })}
            >
              <Download size={16} aria-hidden="true" /> Unduh template
            </a>
            <span className="text-muted-foreground">
              Berisi daftar anggota aktif (Nama dan NIP). Isi kolom Simpanan Wajib dan Sukarela, lalu unggah.
            </span>
          </div>
          <SaldoImportForm />
        </Card>
      </PageMain>
    </>
  );
}
