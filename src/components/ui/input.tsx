import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** Gaya dasar bersama untuk Input, Select dan Textarea. */
export const fieldVariants = cva(
  "w-full rounded-xl border border-input text-base text-slate-900 transition outline-none placeholder:text-slate-500 read-only:cursor-not-allowed focus:border-ring focus:ring-4 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive md:text-sm",
  {
    variants: {
      size: {
        default: "h-12 px-4",
        compact: "h-11 px-3",
        dense: "h-9 px-3",
      },
      surface: {
        muted: "bg-slate-50 focus:bg-white",
        plain: "bg-card",
      },
    },
    defaultVariants: { size: "default", surface: "muted" },
  },
);

export type FieldVariants = VariantProps<typeof fieldVariants>;

export function Input({
  className,
  size,
  surface,
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & FieldVariants) {
  return (
    <input
      data-slot="input"
      className={cn(fieldVariants({ size, surface }), className)}
      {...props}
    />
  );
}
