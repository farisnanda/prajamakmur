import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-bold transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-blue-700",
        dark: "bg-secondary text-secondary-foreground hover:bg-slate-800",
        soft: "bg-accent text-accent-foreground hover:bg-blue-100",
        outline: "border border-border bg-card hover:bg-muted",
        success: "bg-success text-white hover:bg-emerald-700",
        warning:
          "border border-amber-200 text-amber-700 hover:bg-warning-soft",
        destructive: "bg-destructive text-destructive-foreground hover:bg-red-700",
        ghost: "hover:bg-muted",
        link: "text-accent-foreground underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 rounded-xl px-4 text-sm",
        sm: "h-9 rounded-lg px-3 text-xs",
        lg: "h-12 rounded-xl px-6 text-sm",
        icon: "size-10 rounded-xl",
        bare: "",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? "submit")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
