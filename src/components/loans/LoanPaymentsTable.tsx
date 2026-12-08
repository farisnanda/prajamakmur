"use client";

import { useState } from "react";
import { Banknote, CheckSquare, Eye } from "lucide-react";
import {
  createBulkLoanPayments,
  createLoanInstallmentPayments,
} from "@/app/pinjaman/pembayaran/actions";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal, ModalBody } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";

export type BorrowerPaymentRow = {
  id: string;
  name: string;
  memberNumber: string;
  installment: number;
  paid: number;
  paymentCount: number;
  outstanding: number;
  loans: {
    id: string;
    loanNumber: string;
    tenureMonths: number;
    installment: number;
    paid: number;
    paymentCount: number;
    outstanding: number;
  }[];
};
const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
const localToday = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

export function LoanPaymentsTable({
  borrowers,
}: {
  borrowers: BorrowerPaymentRow[];
}) {
  const [bulkOpen, setBulkOpen] = useState(false);
  const [detail, setDetail] = useState<BorrowerPaymentRow | null>(null);
  const [payment, setPayment] = useState<BorrowerPaymentRow | null>(null);
  const [selected, setSelected] = useState(
    borrowers.map((borrower) => borrower.id),
  );
  const toggleAll = () =>
    setSelected(
      selected.length === borrowers.length
        ? []
        : borrowers.map((borrower) => borrower.id),
    );
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button
          type="button"
          onClick={() => setBulkOpen(true)}
          variant="success"
        >
          <CheckSquare size={18} />
          Bayar Serentak
        </Button>
      </div>
      <div className="overflow-x-auto">
        <Table className="w-full min-w-[1180px] text-left text-sm">
          <TableHeader>
            <TableRow className="border-b border-slate-100 text-xs text-slate-400 uppercase">
              <TableHead className="py-4">Peminjam</TableHead>
              <TableHead>Pinjaman</TableHead>
              <TableHead>Angsuran/Bulan</TableHead>
              <TableHead>Sudah Dibayar</TableHead>
              <TableHead>Sisa Kewajiban</TableHead>
              <TableHead>Detail</TableHead>
              <TableHead className="text-right">Catat Pembayaran</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {borrowers.map((borrower) => (
              <TableRow
                key={borrower.id}
                className="border-b border-slate-50 align-top"
              >
                <TableCell className="py-5">
                  <p className="font-bold text-slate-900">{borrower.name}</p>
                  <p className="text-xs text-slate-500">
                    {borrower.memberNumber}
                  </p>
                </TableCell>
                <TableCell className="py-5">
                  <p className="font-semibold text-slate-800">
                    {borrower.loans.length} pinjaman aktif
                  </p>
                  <p className="max-w-44 text-xs text-slate-400">
                    {borrower.loans.map((loan) => loan.loanNumber).join(", ")}
                  </p>
                </TableCell>
                <TableCell className="py-5 font-bold text-blue-700">
                  {rupiah(borrower.installment)}
                </TableCell>
                <TableCell className="py-5">
                  <p className="font-bold text-emerald-700">
                    {rupiah(borrower.paid)}
                  </p>
                  <p className="text-xs text-slate-400">
                    {borrower.paymentCount} pembayaran
                  </p>
                </TableCell>
                <TableCell className="py-5 font-bold text-amber-700">
                  {rupiah(borrower.outstanding)}
                </TableCell>
                <TableCell className="py-4">
                  <button
                    type="button"
                    onClick={() => setDetail(borrower)}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-slate-100 px-3 text-xs font-bold text-slate-700"
                  >
                    <Eye size={15} />
                    Detail
                  </button>
                </TableCell>
                <TableCell className="py-4 text-right">
                  <Button
                    type="button"
                    onClick={() => setPayment(borrower)}
                    className="h-10 text-xs"
                  >
                    <Banknote size={16} />
                    Bayar Pinjaman
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {!borrowers.length && (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-16 text-center text-slate-400"
                >
                  Belum ada peminjam yang sesuai.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Pembayaran Pinjaman Serentak"
        description="Satu angsuran bulanan untuk setiap pinjaman aktif anggota terpilih."
        closeLabel="Tutup pembayaran serentak"
        className="max-w-3xl"
      >
        <form
          data-financial-transaction
          action={createBulkLoanPayments}
          className="p-6"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-semibold">
              Periode
              <Input
                name="period"
                type="month"
                defaultValue={localToday().slice(0, 7)}
                required
                size="compact"
                surface="plain"
                className="mt-2"
              />
            </label>
            <label className="text-sm font-semibold">
              Tanggal
              <Input
                name="paymentDate"
                type="date"
                defaultValue={localToday()}
                required
                size="compact"
                surface="plain"
                className="mt-2"
              />
            </label>
            <label className="text-sm font-semibold">
              Catatan
              <Input
                name="note"
                size="compact"
                surface="plain"
                className="mt-2"
                placeholder="Potongan gaji"
              />
            </label>
          </div>
          <div className="mt-5 flex items-center justify-between">
            <p className="text-sm font-bold text-slate-700">
              {selected.length} anggota dipilih
            </p>
            <button
              type="button"
              onClick={toggleAll}
              className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700"
            >
              {selected.length === borrowers.length
                ? "Tidak Centang Semua"
                : "Centang Semua"}
            </button>
          </div>
          <div className="mt-3 max-h-72 overflow-y-auto rounded-xl border border-slate-200">
            {borrowers.map((borrower) => (
              <label
                key={borrower.id}
                className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-4 py-3"
              >
                <input
                  type="checkbox"
                  name="memberIds"
                  value={borrower.id}
                  checked={selected.includes(borrower.id)}
                  onChange={() =>
                    setSelected((current) =>
                      current.includes(borrower.id)
                        ? current.filter((id) => id !== borrower.id)
                        : [...current, borrower.id],
                    )
                  }
                />
                <div>
                  <p className="font-bold text-slate-900">{borrower.name}</p>
                  <p className="text-xs text-slate-500">
                    {borrower.memberNumber} · {borrower.loans.length} pinjaman ·{" "}
                    {rupiah(borrower.installment)}/bulan
                  </p>
                </div>
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-end">
            <Button
              disabled={!selected.length}
              variant="success"
              className="px-5"
            >
              Catat Pembayaran Terpilih
            </Button>
          </div>
        </form>
      </Modal>
      {detail && (
        <Modal
          open
          onClose={() => setDetail(null)}
          title={`Detail Pinjaman ${detail.name}`}
          description={detail.memberNumber}
          closeLabel="Tutup detail"
        >
          <ModalBody className="space-y-4">
            {detail.loans.map((loan, index) => {
              const installmentPaid = Math.min(
                loan.tenureMonths,
                Math.floor(loan.paid / Math.max(1, loan.installment)),
              );
              const progress = loan.tenureMonths
                ? (installmentPaid / loan.tenureMonths) * 100
                : 0;
              return (
                <div
                  key={loan.id}
                  className="rounded-2xl border border-slate-200 p-5"
                >
                  <div className="flex justify-between">
                    <div>
                      <p className="text-xs font-bold text-blue-600 uppercase">
                        Pinjaman ke-{index + 1}
                      </p>
                      <p className="mt-1 font-bold text-slate-900">
                        {loan.loanNumber}
                      </p>
                    </div>
                    <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-bold text-blue-700">
                      {installmentPaid}/{loan.tenureMonths} angsuran
                    </span>
                  </div>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-blue-600"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-slate-400">Angsuran</p>
                      <b>{rupiah(loan.installment)}</b>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Terbayar</p>
                      <b className="text-emerald-700">{rupiah(loan.paid)}</b>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Sisa</p>
                      <b className="text-amber-700">
                        {rupiah(loan.outstanding)}
                      </b>
                    </div>
                  </div>
                </div>
              );
            })}
          </ModalBody>
        </Modal>
      )}
      {payment && (
        <PayLoanModal borrower={payment} onClose={() => setPayment(null)} />
      )}
    </>
  );
}

function PayLoanModal({
  borrower,
  onClose,
}: {
  borrower: BorrowerPaymentRow;
  onClose: () => void;
}) {
  const [loanId, setLoanId] = useState(borrower.loans[0]?.id ?? "");
  const loan =
    borrower.loans.find((item) => item.id === loanId) ?? borrower.loans[0];
  // Jumlah pembayaran tersisa dihitung dari sisa kewajiban, bukan sekadar
  // tenor dikurangi jumlah pembayaran, agar sisa akibat pembayaran parsial
  // tetap bisa dilunasi meski nomor angsuran sudah melewati tenor.
  const remainingCount =
    loan && loan.installment > 0
      ? Math.ceil(Math.max(0, loan.outstanding) / loan.installment)
      : 0;
  const installmentNumbers = loan
    ? Array.from(
        { length: remainingCount },
        (_, index) => loan.paymentCount + index + 1,
      )
    : [];
  const rowAmount = (index: number) =>
    loan
      ? Math.min(
          loan.installment,
          Math.max(0, loan.outstanding - loan.installment * index),
        )
      : 0;
  const [selected, setSelected] = useState<number[]>([]);
  const toggleInstallment = (installmentNumber: number) =>
    setSelected((current) =>
      current.includes(installmentNumber)
        ? current.filter((item) => item !== installmentNumber)
        : [...current, installmentNumber],
    );
  const toggleAll = () =>
    setSelected((current) =>
      current.length === installmentNumbers.length ? [] : installmentNumbers,
    );
  const estimatedTotal = loan
    ? Math.min(loan.outstanding, selected.length * loan.installment)
    : 0;

  return (
    <Modal
      open
      onClose={onClose}
      title="Bayar Pinjaman"
      description={`${borrower.name} · ${borrower.memberNumber}`}
      closeLabel="Tutup pembayaran pinjaman"
      className="max-w-xl"
    >
      <form
        data-financial-transaction
        action={createLoanInstallmentPayments}
        className="space-y-5 p-6"
      >
        <FormField label="Pilih Pinjaman">
          <Select
            name="loanId"
            required
            value={loanId}
            onChange={(event) => {
              setLoanId(event.target.value);
              setSelected([]);
            }}
            surface="plain"
          >
            {borrower.loans.map((item, index) => (
              <option key={item.id} value={item.id}>
                Pinjaman ke-{index + 1} · {item.loanNumber} · sisa{" "}
                {rupiah(item.outstanding)}
              </option>
            ))}
          </Select>
        </FormField>
        <div>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-700">
              Pilih Angsuran yang Dibayar
            </p>
            <button
              type="button"
              onClick={toggleAll}
              className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700"
            >
              {selected.length === installmentNumbers.length
                ? "Tidak Centang Semua"
                : "Centang Semua"}
            </button>
          </div>
          <div className="mt-3 max-h-56 overflow-y-auto rounded-xl border border-slate-200">
            {installmentNumbers.map((installmentNumber, index) => (
              <label
                key={installmentNumber}
                className="flex cursor-pointer items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0"
              >
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    name="installments"
                    value={installmentNumber}
                    checked={selected.includes(installmentNumber)}
                    onChange={() => toggleInstallment(installmentNumber)}
                  />
                  <span className="font-semibold text-slate-800">
                    {installmentNumber > (loan?.tenureMonths ?? 0)
                      ? "Pelunasan sisa kewajiban"
                      : `Angsuran ke-${installmentNumber}/${loan?.tenureMonths}`}
                  </span>
                </span>
                <span className="text-sm font-bold text-blue-700">
                  {rupiah(rowAmount(index))}
                </span>
              </label>
            ))}
            {!installmentNumbers.length && (
              <p className="px-4 py-6 text-center text-sm text-slate-400">
                Tidak ada angsuran yang tersisa.
              </p>
            )}
          </div>
        </div>
        <FormField label="Tanggal Pembayaran">
          <Input
            name="paymentDate"
            type="date"
            defaultValue={localToday()}
            required
            surface="plain"
          />
        </FormField>
        <FormField label="Catatan">
          <Input name="note" surface="plain" placeholder="Catatan opsional" />
        </FormField>
        <div className="flex items-center justify-between border-t border-slate-100 pt-5">
          <p className="text-sm font-bold text-slate-700">
            {selected.length} angsuran · {rupiah(estimatedTotal)}
          </p>
          <div className="flex gap-3">
            <Button
              type="button"
              onClick={onClose}
              variant="outline"
              className="px-5 text-slate-700"
            >
              Batal
            </Button>
            <Button disabled={!selected.length} className="px-5">
              <Banknote size={18} />
              Bayar Pinjaman
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
