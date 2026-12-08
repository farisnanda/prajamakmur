import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Tabel data. Gaya header, baris hover dan sel angka (tabular) hidup di
 * sini sehingga halaman tidak perlu mengulang className.
 * Bungkus dengan <div className="overflow-x-auto"> bila perlu scroll.
 */
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <table
      data-slot="table"
      className={cn(
        "w-full border-separate border-spacing-0 text-left text-sm tabular-nums text-slate-600",
        className,
      )}
      {...props}
    />
  );
}

export function TableHeader(props: React.ComponentProps<"thead">) {
  return <thead data-slot="table-header" {...props} />;
}

export function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn(
        "[&_b]:font-semibold [&_b]:text-slate-900 [&_strong]:font-semibold [&_strong]:text-slate-900 [&_tr:last-child_td]:border-b-transparent",
        className,
      )}
      {...props}
    />
  );
}

export function TableFooter(props: React.ComponentProps<"tfoot">) {
  return <tfoot data-slot="table-footer" {...props} />;
}

export function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return <tr data-slot="table-row" className={cn("group/row", className)} {...props} />;
}

export function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "whitespace-nowrap border-y border-slate-200 bg-slate-50 px-4 py-3 text-[0.6875rem] font-semibold uppercase leading-5 tracking-[0.06em] text-slate-500 first:rounded-l-xl first:border-l last:rounded-r-xl last:border-r",
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "border-b border-slate-100 px-4 py-3.5 align-middle transition-colors first:rounded-l-[0.625rem] last:rounded-r-[0.625rem] group-hover/row:bg-accent",
        className,
      )}
      {...props}
    />
  );
}
