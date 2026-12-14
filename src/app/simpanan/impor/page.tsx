import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { PageMain } from "@/components/shared/PageMain";
import { SaldoImportForm } from "@/components/savings/SaldoImportForm";
import { Card } from "@/components/ui/card";
import { authOptions } from "@/lib/auth";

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
          <SaldoImportForm />
        </Card>
      </PageMain>
    </>
  );
}
