import * as React from "react";
import { cn } from "@/lib/utils";
import { fieldVariants, type FieldVariants } from "./input";

export function Textarea({
  className,
  surface,
  ...props
}: React.ComponentProps<"textarea"> & Pick<FieldVariants, "surface">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldVariants({ surface }),
        "h-auto min-h-24 py-3 px-4",
        className,
      )}
      {...props}
    />
  );
}
