"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Save } from "lucide-react";
import {
  createSavingsTransaction,
  type SavingsFormState,
} from "@/app/simpanan/actions";
import { MoneyInput } from "@/components/ui/MoneyInput";
import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

const initialState: SavingsFormState = {};

const currentLocalDate = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString();
};

export function SavingsForm({
  members,
  lockedType,
}: {
  members: {
    id: string;
    memberNumber: string;
    name: string;
    employmentStatus: "PNS" | "PPPK" | "PPPK_PARUH_WAKTU";
  }[];
  lockedType?: "POKOK" | "WAJIB" | "SUKARELA";
}) {
  const [state, action, pending] = useActionState(
    createSavingsTransaction,
    initialState,
  );
  const [type, setType] = useState(lockedType ?? "WAJIB");
  const [transactionType, setTransactionType] = useState("SETORAN");
  const [memberId, setMemberId] = useState("");
  const selectedMember = members.find((member) => member.id === memberId);
  const mandatoryAmount = !selectedMember
    ? undefined
    : selectedMember.employmentStatus === "PNS"
      ? 300000
      : 200000;
  const fixedAmount =
    type === "POKOK" ? 500000 : type === "WAJIB" ? mandatoryAmount : undefined;

  return (
    <form data-financial-transaction action={action} className="space-y-6">
      {state.message && (
        <Alert variant="error" className="rounded-xl border border-red-100 px-4 py-3"
        >
          {state.message}
        </Alert>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Anggota" error={state.errors?.memberId?.[0]}>
          <Select
            name="memberId"
            className="mt-2"
            required
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
          >
            <option value="" disabled>
              Pilih anggota aktif
            </option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.memberNumber} — {m.name} (
                {m.employmentStatus === "PPPK_PARUH_WAKTU"
                  ? "PPPK Paruh Waktu"
                  : m.employmentStatus}
                )
              </option>
            ))}
          </Select>
        </Field>
        {lockedType ? (
          <input type="hidden" name="savingsType" value={lockedType} />
        ) : (
          <Field label="Jenis Simpanan" error={state.errors?.savingsType?.[0]}>
            <Select
              name="savingsType"
              className="mt-2"
              value={type}
              onChange={(e) => {
                setType(e.target.value as "POKOK" | "WAJIB" | "SUKARELA");
                if (e.target.value !== "SUKARELA")
                  setTransactionType("SETORAN");
              }}
            >
              <option value="POKOK">Simpanan Pokok</option>
              <option value="WAJIB">Simpanan Wajib</option>
              <option value="SUKARELA">Simpanan Sukarela</option>
            </Select>
          </Field>
        )}
        <Field
          label="Jenis Transaksi"
          error={state.errors?.transactionType?.[0]}
        >
          <Select
            name="transactionType"
            className="mt-2"
            value={transactionType}
            onChange={(e) => setTransactionType(e.target.value)}
          >
            <option value="SETORAN">Setoran</option>
            {type === "SUKARELA" && (
              <option value="PENARIKAN">Penarikan</option>
            )}
          </Select>
        </Field>
        <Field label="Tempat Uang" error={state.errors?.cashChannel?.[0]}>
          <Select name="cashChannel" className="mt-2" defaultValue="BANK">
            <option value="BANK">Rekening Bank</option>
            <option value="TUNAI">Uang Tunai (Cash)</option>
          </Select>
        </Field>
        <Field label="Nominal" error={state.errors?.amount?.[0]}>
          <MoneyInput
            key={`${type}-${fixedAmount ?? "free"}`}
            name="amount"
            className="mt-2"
            defaultValue={fixedAmount}
            readOnly={fixedAmount !== undefined}
          />
        </Field>
        {type === "WAJIB" && (
          <Field label="Periode Bulan" error={state.errors?.period?.[0]}>
            <Input
              name="period"
              type="month"
              className="mt-2"
              defaultValue={currentLocalDate().slice(0, 7)}
              required
            />
          </Field>
        )}
        <Field
          label="Tanggal Transaksi"
          error={state.errors?.transactionDate?.[0]}
        >
          <Input
            name="transactionDate"
            type="date"
            className="mt-2"
            defaultValue={currentLocalDate().slice(0, 10)}
            required
          />
        </Field>
      </div>
      {type === "WAJIB" && (
        <p className="rounded-xl bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">
          Nominal otomatis:{" "}
          {selectedMember
            ? selectedMember.employmentStatus === "PNS"
              ? "PNS Rp300.000"
              : "PPPK/PPPK Paruh Waktu Rp200.000"
            : "pilih anggota untuk menentukan golongan"}
          .
        </p>
      )}
      <Field label="Catatan" error={state.errors?.note?.[0]}>
        <textarea
          name="note"
          className="mt-2 min-h-24 w-full rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
          placeholder="Catatan opsional"
        />
      </Field>
      <div className="flex justify-end border-t border-slate-100 pt-6">
        <button
          disabled={pending || !members.length}
          className="flex h-12 items-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white shadow-sm disabled:opacity-50"
        >
          {pending ? (
            <LoaderCircle size={18} className="animate-spin" />
          ) : (
            <Save size={18} />
          )}
          {pending ? "Menyimpan..." : "Simpan Transaksi"}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <Label>
      {label}
      {children}
      {error && (
        <span className="mt-1 block text-xs text-red-600">{error}</span>
      )}
    </Label>
  );
}
