"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { SavingsForm } from "@/components/savings/SavingsForm";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody } from "@/components/ui/modal";

export function SavingsEntryModal({
  type,
  members,
}: {
  type: "POKOK" | "SUKARELA";
  members: {
    id: string;
    memberNumber: string;
    name: string;
    employmentStatus: "PNS" | "PPPK" | "PPPK_PARUH_WAKTU";
  }[];
}) {
  const [open, setOpen] = useState(false);
  const label = type === "POKOK" ? "Simpanan Pokok" : "Simpanan Sukarela";
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus size={17} />
        Tambah {label}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Tambah ${label}`}
        description="Catat transaksi anggota"
        className="max-w-3xl"
      >
        <ModalBody>
          <SavingsForm members={members} lockedType={type} />
        </ModalBody>
      </Modal>
    </>
  );
}
