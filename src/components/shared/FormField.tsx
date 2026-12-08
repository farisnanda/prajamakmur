import * as React from "react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

/**
 * Label + kontrol + pesan error/bantuan. Satu-satunya implementasi
 * field form; kontrol (Input/Select/Textarea) cukup diletakkan sebagai children.
 */
export function FormField({
  label,
  error,
  hint,
  className,
  children,
}: {
  label: React.ReactNode;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Label className={className}>
      {label}
      <div className="mt-2">{children}</div>
      {hint && (
        <span className="mt-1.5 block text-xs font-normal text-muted-foreground">
          {hint}
        </span>
      )}
      {error && (
        <span
          className={cn("mt-1.5 block text-xs font-normal text-red-600")}
        >
          {error}
        </span>
      )}
    </Label>
  );
}
