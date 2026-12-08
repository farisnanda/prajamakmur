"use client";

import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";

import { useActionState, useEffect, useRef } from "react";
import { LoaderCircle } from "lucide-react";
import {
  changePassword,
  type ChangePasswordState,
} from "@/app/ganti-password/actions";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/FormField";

const BASE_PATH = "/prajamakmur";
const initial: ChangePasswordState = {};

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, initial);
  const redirected = useRef(false);

  useEffect(() => {
    if (!state.ok || redirected.current) return;
    redirected.current = true;

    // 1) Minta sesi baru: server membaca ulang status "wajib ganti password"
    //    dari database dan menulis ulang cookie sesi.
    // 2) Baru setelah itu pindah dengan muat ulang penuh, supaya halaman
    //    berikutnya pasti memakai cookie yang sudah diperbarui.
    void fetch(`${BASE_PATH}/api/auth/session`, {
      credentials: "same-origin",
      cache: "no-store",
    })
      .catch(() => undefined)
      .finally(() => {
        window.location.assign(`${BASE_PATH}/dashboard`);
      });
  }, [state.ok]);

  return (
    <form action={action} className="space-y-5">
      <FormField label="Kata sandi saat ini">
        <Input
          name="current"
          type="password"
          autoComplete="current-password"
          required
          className="font-normal"
        />
      </FormField>
      <Label>
        Kata sandi baru
        <Input
          name="next"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="mt-2 font-normal"
        />
        <span className="mt-1.5 block text-xs font-normal text-muted-foreground">
          Minimal 8 karakter dan bukan NIP/NI atau NIK Anda.
        </span>
      </Label>
      <FormField label="Ulangi kata sandi baru">
        <Input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          className="font-normal"
        />
      </FormField>

      {state.message && (
        <Alert variant="error" className="rounded-xl px-4 py-3 font-medium">
          {state.message}
        </Alert>
      )}
      {state.ok && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700"
        >
          Kata sandi berhasil diganti. Mengalihkan ke dashboard...
        </p>
      )}

      <button
        disabled={pending || state.ok}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:bg-slate-300"
      >
        {(pending || state.ok) && (
          <LoaderCircle size={18} className="animate-spin" />
        )}
        Simpan dan lanjutkan
      </button>
    </form>
  );
}
