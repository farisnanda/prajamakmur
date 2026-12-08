import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Kerangka konten halaman terautentikasi: memberi ruang untuk
 * <Topbar /> (atas) dan <AppSidebar /> (kiri, lebar --sidebar-width).
 * `printable` menghapus offset sidebar saat dicetak (laporan).
 */
export function PageMain({
  className,
  printable = false,
  ...props
}: React.ComponentProps<"main"> & { printable?: boolean }) {
  return (
    <main
      className={cn(
        "min-h-screen bg-slate-50 px-4 pt-24 pb-12 sm:px-6 lg:ml-sidebar lg:px-10 lg:pt-28",
        printable && "print:ml-0 print:pt-4",
        className,
      )}
      {...props}
    />
  );
}
