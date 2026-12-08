import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/components/auth/ChangePasswordForm";
import { authOptions } from "@/lib/auth";
import { Card } from "@/components/ui/card";

export default async function ChangePasswordPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const forced = session.user.mustChangePassword;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <Card padding="none" className="w-full max-w-md p-6 sm:p-8">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-sm font-bold text-white">
          PM
        </span>
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-slate-900">
          {forced ? "Buat kata sandi baru" : "Ganti kata sandi"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {forced
            ? "Ini pertama kalinya Anda masuk. Demi keamanan akun, ganti kata sandi awal sebelum melanjutkan."
            : "Masukkan kata sandi saat ini, lalu pilih kata sandi baru."}
        </p>
        <div className="mt-7">
          <ChangePasswordForm />
        </div>
      </Card>
    </main>
  );
}
