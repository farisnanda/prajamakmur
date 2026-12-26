import { ArrowLeft } from "lucide-react";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createMember } from "@/app/anggota/actions";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { MemberForm } from "@/components/members/MemberForm";
import { MemberImport } from "@/components/members/MemberImport";
import { authOptions } from "@/server/auth";
import { nextMemberNumber } from "@/server/memberNumber";
import { prisma } from "@/server/prisma";
import { PageMain } from "@/components/shared/PageMain";
import { Card, CardDescription } from "@/components/ui/card";

const modes = [
  { key: "manual", label: "Input Manual", href: "/anggota/tambah" },
  { key: "import", label: "Import Excel", href: "/anggota/tambah?mode=import" },
] as const;

export default async function AddMemberPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  if (session.user.role === "ANGGOTA") redirect("/dashboard");

  const mode = (await searchParams).mode === "import" ? "import" : "manual";
  const upcomingNumber =
    mode === "manual" ? await nextMemberNumber(prisma) : undefined;

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Tambah Anggota"
        subtitle="Daftarkan anggota baru Praja Makmur"
      />
      <PageMain>
        <Link
          href="/anggota"
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-blue-600"
        >
          <ArrowLeft size={17} /> Kembali ke daftar anggota
        </Link>

        <nav aria-label="Cara menambah anggota" className="mb-5 flex gap-2">
          {modes.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.key === mode ? "page" : undefined}
              className={`rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                item.key === mode
                  ? "border-blue-600 bg-primary text-white"
                  : "border-border bg-card text-slate-600 hover:border-slate-300"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <Card padding="none" className="p-5 sm:p-8">
          <div className="mb-8">
            <h3 className="text-xl font-semibold text-slate-900">
              {mode === "import" ? "Import dari Excel" : "Informasi Anggota"}
            </h3>
            <CardDescription>
              {mode === "import"
                ? "Tambahkan banyak anggota sekaligus dari file Excel."
                : "Lengkapi data identitas dan kepegawaian anggota."}
            </CardDescription>
          </div>
          {mode === "import" ? (
            <MemberImport />
          ) : (
            <MemberForm action={createMember} autoNumber={upcomingNumber} />
          )}
        </Card>
      </PageMain>
    </>
  );
}
