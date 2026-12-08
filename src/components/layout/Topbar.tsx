import type { Session } from "next-auth";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { MobileNavButton } from "./MobileNavButton";

const roleLabels = {
  SUPER_ADMIN: "Super Admin",
  ADMIN_KOPERASI: "Admin Koperasi",
  BENDAHARA: "Bendahara",
  PENGURUS: "Pengurus",
  ANGGOTA: "Anggota",
  AUDITOR: "Auditor",
  KETUA_KOPERASI: "Ketua Koperasi",
};

export function Topbar({
  user,
  title = "Dashboard",
  subtitle = "Ringkasan Koperasi Praja Makmur",
}: {
  user: Session["user"];
  title?: string;
  subtitle?: string;
}) {
  const initial = user.name?.charAt(0).toUpperCase() ?? "P";

  return (
    <header className="fixed top-0 right-0 left-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:left-sidebar lg:h-20 lg:px-10">
      <MobileNavButton />

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg lg:text-xl">
          {title}
        </h1>
        {subtitle && (
          <p className="hidden truncate text-sm text-muted-foreground sm:block">
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 rounded-2xl border border-slate-200/80 bg-card py-1 pr-1 pl-1 shadow-sm sm:gap-3 sm:pr-1.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-sm font-semibold text-white">
          {initial}
        </div>
        <div className="hidden max-w-[180px] min-w-0 md:block">
          <p className="truncate text-sm leading-tight font-semibold text-slate-900">
            {user.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {roleLabels[user.role]}
          </p>
        </div>
        <LogoutButton />
      </div>
    </header>
  );
}
