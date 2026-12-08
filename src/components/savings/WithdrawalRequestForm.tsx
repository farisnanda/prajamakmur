"use client";
import { MoneyInput } from "@/components/ui/MoneyInput";
import { requestVoluntaryWithdrawal } from "@/app/penarikan-sukarela/actions";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

export function WithdrawalRequestForm({ max }: { max: number }) {
  return (
    <form
      data-financial-transaction
      action={requestVoluntaryWithdrawal}
      className="space-y-5"
    >
      <Label>
        Nominal Penarikan
        <MoneyInput name="amount" max={max} surface="plain" className="mt-2" />
      </Label>
      <div className="grid grid-cols-2 gap-4">
        <label className="text-sm font-semibold">
          Nama Bank
          <Input name="bankName" required surface="plain" className="mt-2" />
        </label>
        <label className="text-sm font-semibold">
          Nomor Rekening
          <Input name="accountNumber" required surface="plain" className="mt-2" />
        </label>
      </div>
      <Label>
        Nama Pemilik Rekening
        <Input name="accountHolder" required surface="plain" className="mt-2" />
      </Label>
      <Label>
        Catatan
        <Input name="note" surface="plain" className="mt-2" placeholder="Opsional" />
      </Label>
      <button
        disabled={max <= 0}
        className="h-12 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white disabled:opacity-50"
      >
        Ajukan Penarikan
      </button>
    </form>
  );
}
