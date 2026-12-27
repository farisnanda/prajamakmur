"use client";

import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";

import { useActionState } from "react";
import { CheckCircle2, LoaderCircle } from "lucide-react";
import { updateOwnProfile, type ProfileState } from "@/app/(app)/profil/actions";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

const initial: ProfileState = {};

export function ProfileForm({
  defaults,
}: {
  defaults: { nik: string; phone: string; address: string };
}) {
  const [state, action, pending] = useActionState(updateOwnProfile, initial);
  const err = (name: string) => state.errors?.[name]?.[0];

  return (
    <form action={action} className="space-y-5">
      <Label>
        NIK
        <Input
          name="nik"
          defaultValue={defaults.nik}
          inputMode="numeric"
          maxLength={16}
          placeholder="16 digit NIK sesuai KTP"
          surface="plain"
          className="mt-2 font-normal"
        />
        {err("nik") ? (
          <span className="mt-1.5 block text-xs font-normal text-red-600">
            {err("nik")}
          </span>
        ) : (
          <span className="mt-1.5 block text-xs font-normal text-muted-foreground">
            Lengkapi NIK Anda jika belum terisi.
          </span>
        )}
      </Label>
      <Label>
        Nomor telepon
        <Input
          name="phone"
          defaultValue={defaults.phone}
          inputMode="tel"
          placeholder="08xxxxxxxxxx"
          surface="plain"
          className="mt-2 font-normal"
        />
        {err("phone") && (
          <span className="mt-1.5 block text-xs font-normal text-red-600">
            {err("phone")}
          </span>
        )}
      </Label>
      <Label>
        Alamat
        <Textarea
          name="address"
          defaultValue={defaults.address}
          rows={3}
          surface="plain"
          className="mt-2 h-auto py-3 font-normal"
        />
        {err("address") && (
          <span className="mt-1.5 block text-xs font-normal text-red-600">
            {err("address")}
          </span>
        )}
      </Label>

      {state.message && !state.ok && (
        <Alert variant="error" className="rounded-xl px-4 py-3 font-medium">
          {state.message}
        </Alert>
      )}
      {state.ok && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700"
        >
          <CheckCircle2 size={18} /> {state.message}
        </p>
      )}

      <Button
        disabled={pending}
        size="lg"
        className="font-semibold disabled:bg-slate-300"
      >
        {pending && <LoaderCircle size={18} className="animate-spin" />}
        Simpan Profil
      </Button>
    </form>
  );
}
