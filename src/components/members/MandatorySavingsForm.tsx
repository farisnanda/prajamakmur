"use client";

import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";

import { useActionState, useMemo, useState } from "react";
import { LoaderCircle } from "lucide-react";
import {
  addMandatorySavings,
  type VoluntarySavingsState,
} from "@/app/anggota/saving-actions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";

const initial: VoluntarySavingsState = {};
const rupiah = (value: number) =>
  `Rp${Math.round(value).toLocaleString("id-ID")}`;

export function MandatorySavingsForm({
  memberId,
  defaultAmount,
}: {
  memberId: string;
  defaultAmount: number;
}) {
  const [state, action, pending] = useActionState(
    addMandatorySavings.bind(null, memberId),
    initial,
  );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState(String(defaultAmount));
  const err = (name: string) => state.errors?.[name]?.[0];

  const months = useMemo(() => {
    if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to)) return 0;
    const [fy, fm] = from.split("-").map(Number);
    const [ty, tm] = to.split("-").map(Number);
    return Math.max(0, (ty - fy) * 12 + (tm - fm) + 1);
  }, [from, to]);
  const each = Number(amount) || 0;

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <Label>
          Dari bulan
          <Input
            name="fromMonth"
            type="month"
            required
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            surface="plain"
            className="mt-2 font-normal"
          />
          {err("fromMonth") && (
            <span className="block text-xs font-normal text-red-600">
              {err("fromMonth")}
            </span>
          )}
        </Label>
        <Label>
          Sampai bulan
          <Input
            name="toMonth"
            type="month"
            required
            value={to}
            onChange={(event) => setTo(event.target.value)}
            surface="plain"
            className="mt-2 font-normal"
          />
          {err("toMonth") && (
            <span className="block text-xs font-normal text-red-600">
              {err("toMonth")}
            </span>
          )}
        </Label>
        <Label>
          Per bulan
          <div className="mt-2 flex h-12 items-center rounded-xl border border-slate-200 bg-white focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-50">
            <span className="pl-4 text-slate-400">Rp</span>
            <input
              name="amount"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="h-full w-full bg-transparent px-3 text-sm font-normal tabular-nums outline-none"
            />
          </div>
          {err("amount") && (
            <span className="mt-1.5 block text-xs font-normal text-red-600">
              {err("amount")}
            </span>
          )}
        </Label>
      </div>

      <FormField label="Catatan (opsional)">
        <Input
          name="note"
          maxLength={200}
          placeholder="Simpanan wajib sebelum migrasi"
          surface="plain"
          className="font-normal"
        />
      </FormField>

      {months > 0 && (
        <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700 tabular-nums">
          <b className="font-semibold text-slate-900">{months} bulan</b> ×{" "}
          {rupiah(each)} ={" "}
          <b className="font-semibold text-slate-900">
            {rupiah(months * each)}
          </b>
        </p>
      )}

      <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
        Satu setoran dicatat untuk tiap bulan dalam rentang itu. Bulan yang
        sudah tercatat dilewati, jadi aman diulang.{" "}
        <b>Tidak mengubah saldo kas atau jurnal</b>, karena uangnya sudah
        diterima sebelum aplikasi dipakai. Nominal awal mengikuti pengaturan;
        ubah jika data Excel berbeda.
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
        Simpan simpanan wajib
      </Button>
    </form>
  );
}
