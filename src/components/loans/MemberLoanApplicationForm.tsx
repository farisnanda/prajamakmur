"use client";

import { useActionState } from "react";
import { LoaderCircle, Send } from "lucide-react";
import {
  createMemberLoanApplication,
  type LoanFormState,
} from "@/app/(app)/pinjaman/actions";
import { MoneyInput } from "@/components/ui/MoneyInput";
import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";
import { Textarea } from "@/components/ui/textarea";

const initialState: LoanFormState = {};

export function MemberLoanApplicationForm({
  remainingLimit,
}: {
  remainingLimit: number;
}) {
  const [state, action, pending] = useActionState(
    createMemberLoanApplication,
    initialState,
  );
  return (
    <form data-financial-transaction action={action} className="mt-5 space-y-4">
      {state.message && (
        <Alert variant="error" className="rounded-xl px-4 py-3">
          {state.message}
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-semibold text-slate-700">
          Nominal
          <MoneyInput
            name="principalAmount"
            max={remainingLimit}
            surface="plain"
            className="mt-2 font-semibold"
            placeholder="Nominal pengajuan"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Tenor (bulan)
          <Input
            name="tenureMonths"
            type="number"
            min="1"
            max="20"
            defaultValue="12"
            surface="plain"
            className="mt-2 font-semibold"
            required
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Bunga / tahun (%)
          <Input
            name="interestRate"
            type="number"
            value="10"
            readOnly
            surface="plain"
            className="mt-2 cursor-not-allowed bg-slate-100 font-semibold text-slate-600"
            required
          />
        </label>
      </div>
      <FormField label="Tujuan Pinjaman">
        <Input
          name="purpose"
          surface="plain"
          className="font-semibold"
          placeholder="Contoh: renovasi rumah"
          required
        />
      </FormField>
      <Label>
        Catatan
        <Textarea
          name="note"
          surface="plain"
          className="mt-2 min-h-20"
          placeholder="Opsional"
        />
      </Label>
      <Button disabled={pending || remainingLimit <= 0} size="lg">
        {pending ? (
          <LoaderCircle size={18} className="animate-spin" />
        ) : (
          <Send size={18} />
        )}
        {pending ? "Mengirim..." : "Ajukan Pinjaman"}
      </Button>
    </form>
  );
}
