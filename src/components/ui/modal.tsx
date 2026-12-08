"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Popup sederhana (tanpa portal): overlay + panel + header + tombol tutup.
 * Sengaja bukan Radix Dialog: FinancialTransactionGuard menampilkan konfirmasi
 * di atas popup ini, dan lapisan Radix akan memblokir klik di luar pohonnya.
 *
 *   <Modal open={open} onClose={() => setOpen(false)} title="Judul" description="...">
 *     <ModalBody>...</ModalBody>
 *   </Modal>
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  titleClassName,
  closeLabel = "Tutup",
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  titleClassName?: string;
  closeLabel?: string;
  /** Kelas panel, mis. "max-w-3xl". Default max-w-2xl. */
  className?: string;
  children: React.ReactNode;
}) {
  const titleId = React.useId();

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      data-slot="modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-slot="modal"
        className={cn(
          "max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-card bg-card shadow-2xl",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-6">
          <div>
            <h3
              id={titleId}
              className={cn("text-xl font-bold text-slate-900", titleClassName)}
            >
              {title}
            </h3>
            {description && (
              <p className="mt-1 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="text-slate-400 hover:text-slate-700"
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ModalBody({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return <div className={cn("p-6", className)} {...props} />;
}
