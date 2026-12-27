"use client";

import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import {
  addVoluntarySavings,
  type VoluntarySavingsState,
} from "@/app/(app)/anggota/saving-actions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";

const initial: VoluntarySavingsState = {};

export function VoluntarySavingsForm({
  memberId,
  today,
}: {
  memberId: string;
  today: string;
}) {
  const [state, action, pending] = useActionState(
    addVoluntarySavings.bind(null, memberId),
    initial,
  );
  const err = (name: string) => state.errors?.[name]?.[0];

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Label>
          Saldo simpanan sukarela
          <div className="mt-2 flex h-12 items-center rounded-xl border border-border bg-card focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-50">
            <span className="pl-4 text-slate-400">Rp</span>
            <input
              name="amount"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              className="h-full w-full bg-transparent px-3 text-sm font-normal tabular-nums outline-none"
            />
          </div>
          {err("amount") && (
            <span className="mt-1.5 block text-xs font-normal text-red-600">
              {err("amount")}
            </span>
          )}
        </Label>
        <Label>
          Per tanggal
          <Input
            name="transactionDate"
            type="date"
            required
            defaultValue={today}
            surface="plain"
            className="mt-2 font-normal"
          />
          <span className="mt-1.5 block text-xs font-normal text-muted-foreground">
            Tanggal saldo ini berlaku (mis. akhir bulan data Excel).
          </span>
          {err("transactionDate") && (
            <span className="block text-xs font-normal text-red-600">
              {err("transactionDate")}
            </span>
          )}
        </Label>
      </div>
      <FormField label="Catatan (opsional)">
        <Input
          name="note"
          maxLength={200}
          placeholder="Saldo awal simpanan sukarela (migrasi dari Excel)"
          surface="plain"
          className="font-normal"
        />
      </FormField>

      <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
        Ini hanya mencatat saldo yang sudah ada:{" "}
        <b>tidak mengubah saldo kas atau jurnal</b>, karena uangnya sudah
        diterima sebelum aplikasi dipakai. Untuk setoran baru yang uangnya
        benar-benar masuk sekarang, gunakan menu Simpanan.
      </p>

      {state.message && (
        <Alert variant="error" className="rounded-xl px-4 py-3 font-medium">
          {state.message}
        </Alert>
      )}

      <Button
        disabled={pending}
        size="lg"
        className="font-semibold disabled:bg-slate-300"
      >
        {pending && <LoaderCircle size={18} className="animate-spin" />}
        Simpan saldo
      </Button>
    </form>
  );
}
