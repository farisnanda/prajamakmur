import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { MemberDashboard } from "@/components/dashboard/MemberDashboard";
import { requirePageSession } from "@/lib/auth";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ bulan?: string }>;
}) {
  const session = await requirePageSession();

  if (session.user.role === "ANGGOTA") {
    const query = await searchParams;
    const bulanFilter = /^\d{4}-\d{2}$/.test(query.bulan ?? "")
      ? query.bulan!
      : "";
    return <MemberDashboard user={session.user} bulanFilter={bulanFilter} />;
  }

  return <AdminDashboard user={session.user} />;
}
