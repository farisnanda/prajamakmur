"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import {
  CashFlowForm,
  ExpenseForm,
  type FundOption,
} from "@/components/accounting/AccountingForms";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody } from "@/components/ui/modal";

type Account = { id: string; name: string; balance: number };

export function AccountingEntryModal({
  kind,
  accounts,
  funds,
}: {
  kind: "cash" | "expense";
  accounts: Account[];
  funds?: FundOption[];
}) {
  const [open, setOpen] = useState(false);
  const title =
    kind === "cash" ? "Catat Arus Kas" : "Catat Belanja Operasional";
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus size={17} />
        {title}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description="Lengkapi data transaksi berikut."
        closeLabel="Tutup popup pencatatan"
      >
        <ModalBody>
          {kind === "cash" ? (
            <CashFlowForm accounts={accounts} />
          ) : (
            <ExpenseForm accounts={accounts} funds={funds} />
          )}
        </ModalBody>
      </Modal>
    </>
  );
}
