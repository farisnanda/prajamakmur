import { ArrowLeft } from "lucide-react";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { updateMember } from "@/app/anggota/actions";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Topbar } from "@/components/layout/Topbar";
import { MemberForm } from "@/components/members/MemberForm";
import { authOptions } from "@/server/auth";
import { prisma } from "@/server/prisma";
import { PageMain } from "@/components/shared/PageMain";
import { CardDescription } from "@/components/ui/card";

export default async function EditMemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const { id } = await params;
  const member = await prisma.member.findUnique({ where: { id } });
  if (!member) notFound();

  const action = updateMember.bind(null, member.id);

  return (
    <>
      <AppSidebar />
      <Topbar
        user={session.user}
        title="Edit Anggota"
        subtitle={`Perbarui data ${member.name}`}
      />
      <PageMain>
        <Link
          href="/anggota"
          className="mb-5 inline-flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-blue-600"
        >
          <ArrowLeft size={17} /> Kembali ke daftar anggota
        </Link>
        <section className="rounded-card border border-slate-100 bg-card p-8 shadow-sm">
          <div className="mb-8">
            <h3 className="text-xl font-bold text-slate-900">
              Informasi Anggota
            </h3>
            <CardDescription>
              Perubahan akan langsung diterapkan pada data anggota.
            </CardDescription>
          </div>
          <MemberForm
            action={action}
            defaults={{
              memberNumber: member.memberNumber,
              nik: member.nik ?? "",
              employeeNumber: member.employeeNumber,
              name: member.name,
              employmentStatus: member.employmentStatus,
              phone: member.phone,
              address: member.address,
              joinedAt: member.joinedAt.toISOString().slice(0, 10),
              isActive: member.isActive,
            }}
          />
        </section>
      </PageMain>
    </>
  );
}
