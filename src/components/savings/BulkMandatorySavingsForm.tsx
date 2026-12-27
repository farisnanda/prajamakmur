"use client";

import { useActionState, useMemo, useState } from "react";
import { CheckSquare, LoaderCircle, Search, Users } from "lucide-react";
import {
  createBulkMandatorySavings,
  createBulkPrincipalSavings,
  type BulkMandatorySavingsState,
} from "@/app/(app)/simpanan/actions";
import { Alert } from "@/components/ui/alert";

import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/shared/FormField";
import { Button } from "@/components/ui/button";

type MemberOption = {
  id: string;
  memberNumber: string;
  name: string;
  employmentStatus: "PNS" | "PPPK" | "PPPK_PARUH_WAKTU";
};

const initialState: BulkMandatorySavingsState = {};

const currentLocalDate = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString();
};

const employmentLabel: Record<MemberOption["employmentStatus"], string> = {
  PNS: "PNS",
  PPPK: "PPPK",
  PPPK_PARUH_WAKTU: "PPPK Paruh Waktu",
};

export function BulkMandatorySavingsForm({
  members,
  kind = "WAJIB",
}: {
  members: MemberOption[];
  /** WAJIB: per periode bulan. POKOK: sekali per anggota, tanpa periode. */
  kind?: "WAJIB" | "POKOK";
}) {
  const principal = kind === "POKOK";
  const [state, formAction, pending] = useActionState(
    principal ? createBulkPrincipalSavings : createBulkMandatorySavings,
    initialState,
  );
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>(
    members.map((member) => member.id),
  );
  const [period, setPeriod] = useState(currentLocalDate().slice(0, 7));
  const [transactionDate, setTransactionDate] = useState(
    currentLocalDate().slice(0, 10),
  );

  const filteredMembers = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return members;

    return members.filter((member) =>
      `${member.memberNumber} ${member.name} ${employmentLabel[member.employmentStatus]}`
        .toLowerCase()
        .includes(keyword),
    );
  }, [members, query]);

  const filteredIds = filteredMembers.map((member) => member.id);
  const allFilteredChecked =
    filteredIds.length > 0 &&
    filteredIds.every((id) => selectedIds.includes(id));

  const toggleMember = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  };

  const toggleAllFiltered = () => {
    setSelectedIds((current) => {
      if (allFilteredChecked) {
        return current.filter((id) => !filteredIds.includes(id));
      }

      return Array.from(new Set([...current, ...filteredIds]));
    });
  };

  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!members.length}
        variant="success"
        size="lg"
        className="px-5 shadow-sm"
      >
        <CheckSquare size={18} />
        {principal ? "Catat Pokok Serentak" : "Catat Wajib Bulanan"}
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={principal ? "Simpanan Pokok Serentak" : "Simpanan Wajib Bulanan"}
        description="Pilih tanggal transaksi lalu tentukan anggota yang akan dicatat."
        className="max-w-4xl"
      >
        <form data-financial-transaction action={formAction}>
          <div className="space-y-6 px-7 py-6">
            {state.message && (
              <Alert
                variant="error"
                className="rounded-xl border border-red-100 px-4 py-3"
              >
                {state.message}
              </Alert>
            )}

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {!principal && (
                <FormField
                  label="Periode Bulan"
                  error={state.errors?.period?.[0]}
                >
                  <Input
                    name="period"
                    type="month"

                    value={period}
                    onChange={(event) => setPeriod(event.target.value)}
                    required
                  />
                </FormField>
              )}
              <FormField
                label="Tanggal Transaksi"
                error={state.errors?.transactionDate?.[0]}
              >
                <Input
                  name="transactionDate"
                  type="date"

                  value={transactionDate}
                  onChange={(event) => setTransactionDate(event.target.value)}
                  required
                />
              </FormField>
              <FormField
                label="Tempat Uang"
                error={state.errors?.cashChannel?.[0]}
              >
                <Select
                  name="cashChannel"

                  defaultValue="BANK"
                >
                  <option value="BANK">Rekening Bank</option>
                  <option value="TUNAI">Uang Tunai (Cash)</option>
                </Select>
              </FormField>
              <FormField label="Catatan">
                <Input
                  name="note"

                  placeholder="Opsional, mis. potongan gaji bulan ini"
                />
              </FormField>
            </div>

            <div className="rounded-3xl border border-border bg-slate-50/70 p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3 text-sm text-slate-600">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
                    <Users size={20} />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">
                      {selectedIds.length} anggota dipilih
                    </p>
                    <p>{filteredMembers.length} anggota tampil di daftar</p>
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-3 md:max-w-xl md:flex-row">
                  <label className="relative block flex-1">
                    <Search
                      size={18}
                      className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-slate-400"
                    />
                    <Input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      surface="plain"
                      className="pr-4 pl-11"
                      placeholder="Cari nama atau nomor anggota"
                    />
                  </label>

                  <Button
                    type="button"
                    onClick={toggleAllFiltered}
                    variant="outline"
                    size="lg"
                    className="px-4 text-slate-700"
                  >
                    {allFilteredChecked
                      ? "Batalkan Centang Tampil"
                      : "Centang Semua Tampil"}
                  </Button>
                </div>
              </div>

              <div className="mt-5 max-h-[360px] overflow-y-auto rounded-2xl border border-border bg-card">
                {filteredMembers.length ? (
                  <div className="divide-y divide-slate-100">
                    {filteredMembers.map((member) => {
                      const checked = selectedIds.includes(member.id);

                      return (
                        <label
                          key={member.id}
                          className="flex cursor-pointer items-start gap-4 px-5 py-4 transition hover:bg-slate-50"
                        >
                          <input
                            type="checkbox"
                            name="memberIds"
                            value={member.id}
                            checked={checked}
                            onChange={() => toggleMember(member.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900">
                              {member.name}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {member.memberNumber} ·{" "}
                              {employmentLabel[member.employmentStatus]}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-6 py-12 text-center text-sm font-medium text-muted-foreground">
                    Tidak ada anggota yang cocok dengan pencarian.
                  </div>
                )}
              </div>
              {state.errors?.memberIds?.[0] && (
                <p className="mt-3 text-xs font-semibold text-red-600">
                  {state.errors.memberIds[0]}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 px-7 py-5">
            <p className="text-sm text-muted-foreground">
              {principal
                ? "Hanya anggota aktif yang belum memiliki simpanan pokok yang ditampilkan."
                : "Anggota yang sudah tercatat pada periode yang sama akan otomatis dilewati."}
            </p>
            <div className="flex gap-3">
              <Button
                type="button"
                onClick={() => setOpen(false)}
                variant="outline"
                size="lg"
                className="px-5 text-slate-700"
              >
                Batal
              </Button>
              <Button
                disabled={pending || !selectedIds.length}
                size="lg"
                className="px-5 shadow-sm"
              >
                {pending ? (
                  <LoaderCircle size={18} className="animate-spin" />
                ) : (
                  <CheckSquare size={18} />
                )}
                {pending ? "Menyimpan..." : "Catat Sekarang"}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
