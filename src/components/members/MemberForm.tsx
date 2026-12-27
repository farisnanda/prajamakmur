"use client";

import { Alert } from "@/components/ui/alert";

import { useActionState } from "react";
import { LoaderCircle, Save } from "lucide-react";
import type { MemberFormState } from "@/app/(app)/anggota/actions";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/shared/FormField";
import { Textarea } from "@/components/ui/textarea";

type MemberDefaults = {
  memberNumber?: string;
  nik?: string;
  employeeNumber?: string | null;
  name?: string;
  employmentStatus?: "PNS" | "PPPK" | "PPPK_PARUH_WAKTU";
  phone?: string | null;
  address?: string | null;
  joinedAt?: string;
  isActive?: boolean;
};

const initialState: MemberFormState = {};

export function MemberForm({
  action,
  defaults = {},
  autoNumber,
}: {
  action: (
    state: MemberFormState,
    formData: FormData,
  ) => Promise<MemberFormState>;
  defaults?: MemberDefaults;
  /** Tampilkan nomor anggota otomatis (read-only) alih-alih isian manual. */
  autoNumber?: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const error = (name: string) => state.errors?.[name]?.[0];

  return (
    <form action={formAction} className="space-y-7">
      {state.message && (
        <Alert
          variant="error"
          className="rounded-xl border border-red-100 px-4 py-3 font-medium"
        >
          {state.message}
        </Alert>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <FormField label="Nomor Anggota" error={error("memberNumber")}>
          {autoNumber ? (
            <>
              <Input
                className="cursor-not-allowed font-semibold text-slate-700 tabular-nums"
                value={autoNumber}
                readOnly
                aria-describedby="member-number-hint"
              />
              <span
                id="member-number-hint"
                className="mt-1.5 block text-xs text-muted-foreground"
              >
                Dibuat otomatis saat disimpan, melanjutkan nomor terakhir.
              </span>
            </>
          ) : (
            <Input
              name="memberNumber"
              defaultValue={defaults.memberNumber}
              placeholder="PM-0001"
              required
            />
          )}
        </FormField>
        <FormField label="Nama Lengkap" error={error("name")}>
          <Input
            name="name"
            defaultValue={defaults.name}
            placeholder="Nama sesuai dokumen"
            required
          />
        </FormField>
        <FormField label="NIK" error={error("nik")}>
          <Input
            name="nik"
            defaultValue={defaults.nik}
            inputMode="numeric"
            maxLength={16}
            placeholder="Opsional, 16 digit. Bisa dilengkapi nanti"
          />
        </FormField>
        <FormField label="NIP / NI PPPK" error={error("employeeNumber")}>
          <Input
            name="employeeNumber"
            defaultValue={defaults.employeeNumber ?? ""}
            placeholder="Opsional"
          />
        </FormField>
        <FormField label="Status Kepegawaian" error={error("employmentStatus")}>
          <Select
            name="employmentStatus"
            defaultValue={defaults.employmentStatus ?? "PNS"}
          >
            <option value="PNS">PNS</option>
            <option value="PPPK">PPPK</option>
            <option value="PPPK_PARUH_WAKTU">PPPK Paruh Waktu</option>
          </Select>
        </FormField>
        <FormField label="Nomor Telepon" error={error("phone")}>
          <Input
            name="phone"
            defaultValue={defaults.phone ?? ""}
            inputMode="tel"
            placeholder="08xxxxxxxxxx"
          />
        </FormField>
        <FormField label="Tanggal Bergabung" error={error("joinedAt")}>
          <Input
            name="joinedAt"
            type="date"
            defaultValue={
              defaults.joinedAt ?? new Date().toISOString().slice(0, 10)
            }
            required
          />
        </FormField>
        <FormField label="Status Keanggotaan" error={error("isActive")}>
          <Select
            name="isActive"
            defaultValue={String(defaults.isActive ?? true)}
          >
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </Select>
        </FormField>
      </div>

      <FormField label="Alamat" error={error("address")}>
        <Textarea
          className="min-h-28"
          name="address"
          defaultValue={defaults.address ?? ""}
          placeholder="Alamat lengkap anggota"
        />
      </FormField>

      <div className="flex justify-end border-t border-slate-100 pt-6">
        <Button
          disabled={pending}
          size="lg"
          className="shadow-sm disabled:opacity-60"
        >
          {pending ? (
            <LoaderCircle size={18} className="animate-spin" />
          ) : (
            <Save size={18} />
          )}
          {pending ? "Menyimpan..." : "Simpan Anggota"}
        </Button>
      </div>
    </form>
  );
}
