import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";

const tones = {
  blue: "bg-blue-50 text-blue-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  red: "bg-red-50 text-red-600",
} as const;

export type StatTone = keyof typeof tones;

/** Kartu ringkasan angka: label, nilai, dan ikon opsional. */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "blue",
  highlight = false,
  className,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  /** Varian solid biru (angka utama). */
  highlight?: boolean;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <Card
      padding="compact"
      className={cn(
        "sm:p-6",
        highlight && "border-primary bg-primary text-primary-foreground",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "text-sm font-medium",
              highlight ? "text-blue-100" : "text-muted-foreground",
            )}
          >
            {label}
          </p>
          <p
            className={cn(
              "mt-1.5 truncate text-2xl font-semibold tracking-tight tabular-nums",
              !highlight && "text-slate-900",
              valueClassName,
            )}
          >
            {value}
          </p>
        </div>
        {Icon && (
          <div
            className={cn(
              "flex size-12 shrink-0 items-center justify-center rounded-2xl",
              tones[tone],
            )}
          >
            <Icon size={23} />
          </div>
        )}
      </div>
    </Card>
  );
}
