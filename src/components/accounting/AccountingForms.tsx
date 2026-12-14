"use client";

import { useState } from "react";
import { MoneyInput } from "@/components/ui/MoneyInput";
import {
  createCashTransaction,
  createOperationalExpense,
} from "@/app/akuntansi/actions";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";

const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
type A = { id: string; name: string; balance: number };
export type FundOption = { category: string; label: string; balance: number };
const OPERATING: [string, string][] = [
  ["KESEJAHTERAAN_MANAJER", "Kesejahteraan Manajer"],
  ["KESEJAHTERAAN_PEGAWAI", "Kesejahteraan Pegawai"],
  ["MAKAN_MINUM", "Makan Minum"],
  ["BANTUAN_TRANSPORTASI", "Bantuan Transportasi"],
  ["HONORARIUM_NARASUMBER", "Honorarium Narasumber"],
  ["HONORARIUM_SIDANG", "Honorarium Sidang"],
];
const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;
export function CashFlowForm({ accounts }: { accounts: A[] }) {
  return (
    <form
      data-financial-transaction
      action={createCashTransaction}
      className="space-y-4"
    >
      <FormField label="Rekening Kas">
        <Select name="accountId" size="compact" surface="plain">
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · Rp{a.balance.toLocaleString("id-ID")}
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <label className="text-sm font-semibold">
          Jenis
          <Select name="type" size="compact" surface="plain" className="mt-2">
            <option value="INFLOW">Kas Masuk</option>
            <option value="OUTFLOW">Kas Keluar</option>
          </Select>
        </label>
        <label className="text-sm font-semibold">
          Tanggal
          <Input
            name="transactionDate"
            type="date"
            defaultValue={today()}
            size="compact"
            surface="plain"
            className="mt-2"
          />
        </label>
      </div>
      <FormField label="Nominal">
        <MoneyInput name="amount" size="compact" surface="plain" />
      </FormField>
      <FormField label="Keterangan">
        <Input name="description" required size="compact" surface="plain" />
      </FormField>
      <FormField label="Catatan">
        <Input name="note" size="compact" surface="plain" />
      </FormField>
      <Button className="px-5">Catat Arus Kas</Button>
    </form>
  );
}
export function ExpenseForm({
  accounts,
  funds = [],
}: {
  accounts: A[];
  funds?: FundOption[];
}) {
  const [category, setCategory] = useState(OPERATING[0][0]);
  const fund = funds.find((f) => f.category === category);
  return (
    <form
      data-financial-transaction
      action={createOperationalExpense}
      className="space-y-4"
    >
      <FormField label="Kategori">
        <Select
          name="category"
          size="compact"
          surface="plain"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <optgroup label="Beban operasional (mengurangi SHU)">
            {OPERATING.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </optgroup>
          {funds.length > 0 && (
            <optgroup label="Pakai dana koperasi (tidak mengurangi SHU)">
              {funds.map((f) => (
                <option
                  key={f.category}
                  value={f.category}
                  disabled={f.balance <= 0}
                >
                  {f.label} · saldo {rupiah(f.balance)}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
        <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
          {fund
            ? `Kas berkurang dan ${fund.label.replace("Dari ", "")} berkurang. Tidak dihitung sebagai beban, jadi tidak mengurangi SHU. Maksimal ${rupiah(fund.balance)}.`
            : "Dicatat sebagai beban dan mengurangi SHU tahun berjalan."}
        </p>
      </FormField>
      <FormField label="Sumber Kas">
        <Select name="accountId" size="compact" surface="plain">
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} · Rp{a.balance.toLocaleString("id-ID")}
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid grid-cols-2 gap-4">
        <label className="text-sm font-semibold">
          Tanggal
          <Input
            name="transactionDate"
            type="date"
            defaultValue={today()}
            size="compact"
            surface="plain"
            className="mt-2"
          />
        </label>
        <label className="text-sm font-semibold">
          Penerima
          <Input
            name="recipient"
            size="compact"
            surface="plain"
            className="mt-2"
          />
        </label>
      </div>
      <FormField label="Nominal">
        <MoneyInput name="amount" size="compact" surface="plain" />
      </FormField>
      <FormField label="Keterangan">
        <Input name="description" required size="compact" surface="plain" />
      </FormField>
      <FormField label="Catatan">
        <Input name="note" size="compact" surface="plain" />
      </FormField>
      <Button className="px-5">Catat Belanja</Button>
    </form>
  );
}
