"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Send } from "lucide-react";
import {
  createLoanApplication,
  type LoanFormState,
} from "@/app/(app)/pinjaman/actions";
import { MoneyInput } from "@/components/ui/MoneyInput";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";
import { Textarea } from "@/components/ui/textarea";

const initialState: LoanFormState = {};

const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

export function LoanApplicationForm({
  members,
}: {
  members: {
    id: string;
    memberNumber: string;
    name: string;
    employmentStatus: "PNS" | "PPPK" | "PPPK_PARUH_WAKTU";
  }[];
}) {
  const [state, action, pending] = useActionState(
    createLoanApplication,
    initialState,
  );
  const [memberId, setMemberId] = useState("");
  const selectedMember = members.find((member) => member.id === memberId);
  const maximumAmount =
    selectedMember?.employmentStatus === "PNS" ? 50_000_000 : 40_000_000;
  return (
    <form data-financial-transaction action={action} className="space-y-5">
      {state.message && (
        <Alert variant="error" className="rounded-xl px-4 py-3">
          {state.message}
        </Alert>
      )}
      <FormField label="Anggota" error={state.errors?.memberId?.[0]}>
        <Select
          name="memberId"
          surface="plain"
          className="font-semibold"
          required
          value={memberId}
          onChange={(event) => setMemberId(event.target.value)}
        >
          <option value="" disabled>
            Pilih anggota aktif
          </option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.memberNumber} — {member.name} (
              {member.employmentStatus === "PPPK_PARUH_WAKTU"
                ? "PPPK Paruh Waktu"
                : member.employmentStatus}
              )
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <FormField
          label="Nominal Pinjaman"
          error={state.errors?.principalAmount?.[0]}
        >
          <MoneyInput
            name="principalAmount"
            max={maximumAmount}
            surface="plain"
            className="font-semibold"
            placeholder="Contoh: 10000000"
          />
        </FormField>
        <FormField
          label="Tenor (bulan)"
          error={state.errors?.tenureMonths?.[0]}
        >
          <Input
            name="tenureMonths"
            type="number"
            min="1"
            max="20"
            defaultValue="12"
            surface="plain"
            className="font-semibold"
            required
          />
        </FormField>
        <FormField
          label="Bunga per tahun (%)"
          error={state.errors?.interestRate?.[0]}
        >
          <Input
            name="interestRate"
            type="number"
            value="10"
            readOnly
            surface="plain"
            className="cursor-not-allowed bg-slate-100 font-semibold text-slate-600"
            required
          />
        </FormField>
        <FormField
          label="Tanggal Pengajuan"
          error={state.errors?.applicationDate?.[0]}
        >
          <Input
            name="applicationDate"
            type="date"
            defaultValue={today()}
            surface="plain"
            className="font-semibold"
            required
          />
        </FormField>
      </div>
      <p className="rounded-xl bg-blue-50 px-4 py-3 text-xs leading-5 font-semibold text-blue-700">
        Batas{" "}
        {selectedMember?.employmentStatus === "PNS"
          ? "PNS"
          : "PPPK/PPPK Paruh Waktu"}
        : maksimal Rp{maximumAmount.toLocaleString("id-ID")} dengan tenor
        maksimal 20 bulan. Angsuran dihitung menggunakan bunga anuitas.
      </p>
      <FormField label="Tujuan Pinjaman" error={state.errors?.purpose?.[0]}>
        <Input
          name="purpose"
          surface="plain"
          className="font-semibold"
          placeholder="Contoh: Renovasi rumah"
          required
        />
      </FormField>
      <FormField label="Catatan" error={state.errors?.note?.[0]}>
        <Textarea
          name="note"
          className="min-h-20"
          placeholder="Catatan opsional"
        />
      </FormField>
      <Button
        disabled={pending || !members.length}
        size="lg"
        className="w-full px-5 shadow-sm"
      >
        {pending ? (
          <LoaderCircle size={18} className="animate-spin" />
        ) : (
          <Send size={18} />
        )}
        {pending ? "Menyimpan..." : "Ajukan Pinjaman"}
      </Button>
    </form>
  );
}
