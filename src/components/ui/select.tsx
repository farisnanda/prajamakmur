import * as React from "react";
import { cn } from "@/lib/utils";
import { fieldVariants, type FieldVariants } from "./input";

/**
 * Select native (bukan Radix): semua form di aplikasi ini memakai
 * server action + FormData, dan <select name> native langsung ikut terkirim.
 */
export function Select({
  className,
  size,
  surface,
  ...props
}: Omit<React.ComponentProps<"select">, "size"> & FieldVariants) {
  return (
    <select
      data-slot="select"
      className={cn(fieldVariants({ size, surface }), className)}
      {...props}
    />
  );
}
