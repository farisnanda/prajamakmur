"use client";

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
export function ExpenseForm({ accounts }: { accounts: A[] }) {
  return (
    <form
      data-financial-transaction
      action={createOperationalExpense}
      className="space-y-4"
    >
      <FormField label="Kategori">
        <Select name="category" size="compact" surface="plain">
          <option value="KESEJAHTERAAN_MANAJER">Kesejahteraan Manajer</option>
          <option value="KESEJAHTERAAN_PEGAWAI">Kesejahteraan Pegawai</option>
          <option value="MAKAN_MINUM">Makan Minum</option>
          <option value="BANTUAN_TRANSPORTASI">Bantuan Transportasi</option>
          <option value="HONORARIUM_NARASUMBER">Honorarium Narasumber</option>
          <option value="HONORARIUM_SIDANG">Honorarium Sidang</option>
        </Select>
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
