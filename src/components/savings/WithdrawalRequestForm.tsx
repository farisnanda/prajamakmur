"use client";
import { MoneyInput } from "@/components/ui/MoneyInput";
import { requestVoluntaryWithdrawal } from "@/app/(app)/penarikan-sukarela/actions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";

export function WithdrawalRequestForm({ max }: { max: number }) {
  return (
    <form
      data-financial-transaction
      action={requestVoluntaryWithdrawal}
      className="space-y-5"
    >
      <FormField label="Nominal Penarikan">
        <MoneyInput name="amount" max={max} surface="plain" />
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <label className="text-sm font-semibold">
          Nama Bank
          <Input name="bankName" required surface="plain" className="mt-2" />
        </label>
        <label className="text-sm font-semibold">
          Nomor Rekening
          <Input
            name="accountNumber"
            required
            surface="plain"
            className="mt-2"
          />
        </label>
      </div>
      <FormField label="Nama Pemilik Rekening">
        <Input name="accountHolder" required surface="plain" />
      </FormField>
      <FormField label="Catatan">
        <Input name="note" surface="plain" placeholder="Opsional" />
      </FormField>
      <Button disabled={max <= 0} size="lg">
        Ajukan Penarikan
      </Button>
    </form>
  );
}
