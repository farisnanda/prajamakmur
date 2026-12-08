"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);

export function MoneyInput({
  name,
  defaultValue,
  max,
  readOnly = false,
  required = true,
  placeholder = "Masukkan nominal",
  className,
  size,
  surface,
}: {
  name: string;
  defaultValue?: number;
  max?: number;
  readOnly?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  size?: "default" | "compact" | "dense";
  surface?: "muted" | "plain";
}) {
  const [value, setValue] = useState(defaultValue ?? 0);
  const exceeds = max !== undefined && value > max;
  return (
    <div>
      <Input
        name={name}
        type="number"
        min="1"
        max={max}
        value={value || ""}
        onChange={(event) => setValue(Number(event.target.value))}
        readOnly={readOnly}
        required={required}
        placeholder={placeholder}
        className={className}
        size={size}
        surface={surface}
      />
      <span
        aria-live="polite"
        className={cn(
          "mt-2 block rounded-lg px-3 py-2 text-sm font-bold",
          exceeds
            ? "bg-danger-soft text-danger-soft-foreground"
            : "bg-accent text-accent-foreground",
        )}
      >
        {value > 0 ? rupiah(value) : "Rp 0"}
        {exceeds ? " · melebihi batas" : ""}
      </span>
    </div>
  );
}
