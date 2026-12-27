import Link from "next/link";
import { Topbar } from "@/components/layout/Topbar";
import { ProfileForm } from "@/components/members/ProfileForm";
import { requirePageSession } from "@/lib/auth";
import { formatDateLong } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { PageMain } from "@/components/shared/PageMain";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { DescriptionItem } from "@/components/shared/DescriptionItem";
import { buttonVariants } from "@/components/ui/button";

const employmentLabels = {
  PNS: "PNS",
  PPPK: "PPPK",
  PPPK_PARUH_WAKTU: "PPPK Paruh Waktu",
};

export default async function ProfilePage() {
  const session = await requirePageSession();

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { member: true },
  });
  const member = user?.member;

  return (
    <>
      <Topbar
        user={session.user}
        title="Profil Saya"
        subtitle="Data keanggotaan Anda"
      />
      <PageMain>
        {!member ? (
          <Card padding="none" className="max-w-2xl p-6 text-sm text-slate-600">
            Akun ini tidak terhubung dengan data anggota, jadi tidak ada profil
            yang bisa diubah.
          </Card>
        ) : (
          <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
            <Card>
              <CardTitle>Data keanggotaan</CardTitle>
              <CardDescription>
                Data ini diatur pengurus. Hubungi pengurus jika ada yang keliru.
              </CardDescription>
              <dl className="mt-6 grid gap-4 text-sm">
                <DescriptionItem label="Nama" value={member.name} />
                <DescriptionItem
                  label="Nomor anggota"
                  value={member.memberNumber}
                />
                <DescriptionItem
                  label="NIP / NI (untuk login)"
                  value={member.employeeNumber ?? "Belum diisi"}
                />
                <DescriptionItem
                  label="Status kepegawaian"
                  value={employmentLabels[member.employmentStatus]}
                />
                <DescriptionItem
                  label="Bergabung"
                  value={formatDateLong(member.joinedAt)}
                />
              </dl>
              <Link
                href="/ganti-password"
                className={buttonVariants({
                  variant: "outline",
                  className: "mt-7 h-10 font-semibold text-slate-700",
                })}
              >
                Ganti kata sandi
              </Link>
            </Card>

            <Card>
              <CardTitle>Data yang bisa Anda ubah</CardTitle>
              <p className="mt-1 mb-6 text-sm text-muted-foreground">
                NIK, nomor telepon, dan alamat.
              </p>
              <ProfileForm
                defaults={{
                  nik: member.nik ?? "",
                  phone: member.phone ?? "",
                  address: member.address ?? "",
                }}
              />
            </Card>
          </div>
        )}
      </PageMain>
    </>
  );
}
