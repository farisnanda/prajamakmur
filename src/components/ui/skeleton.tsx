import * as React from "react";
import { cn } from "@/lib/utils";

/** Blok placeholder untuk konten yang sedang dimuat. Berdenyut hanya bila pengguna tidak meminta gerakan dikurangi. */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "rounded-xl bg-slate-200/80 motion-safe:animate-pulse",
        className,
      )}
      {...props}
    />
  );
}
