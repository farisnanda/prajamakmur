"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

export function LoanStatusBadge({
  status,
  label,
  loanNumber,
  rejectionNote,
}: {
  status: string;
  label: string;
  loanNumber: string;
  rejectionNote?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const rejected = status === "REJECTED";
  const tone =
    status === "ACTIVE"
      ? "bg-emerald-100 text-emerald-700"
      : rejected
        ? "bg-red-100 text-red-700 hover:bg-red-200"
        : "bg-amber-100 text-amber-700";
  return (
    <>
      <button
        type="button"
        disabled={!rejected}
        onClick={() => rejected && setOpen(true)}
        className={cn(
          "rounded-full px-3 py-1 text-xs font-bold",
          tone,
          rejected ? "cursor-pointer" : "cursor-default",
        )}
      >
        {label}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Detail Penolakan"
        titleClassName="text-red-900"
        description={
          <span className="font-semibold text-red-500">{loanNumber}</span>
        }
        closeLabel="Tutup detail penolakan"
        className="max-w-lg"
      >
        <ModalBody>
          <p className="text-xs font-bold tracking-wide text-slate-400 uppercase">
            Alasan Penolakan
          </p>
          <Alert variant="error" className="mt-3 leading-6">
            {rejectionNote || "Tidak ada catatan penolakan."}
          </Alert>
          <div className="mt-5 flex justify-end">
            <Button
              type="button"
              variant="dark"
              className="h-10 px-5"
              onClick={() => setOpen(false)}
            >
              Tutup
            </Button>
          </div>
        </ModalBody>
      </Modal>
    </>
  );
}
