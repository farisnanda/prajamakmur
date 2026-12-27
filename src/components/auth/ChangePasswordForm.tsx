"use client";

import { Alert } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";

import { useActionState, useEffect, useRef, useState } from "react";
import { Check, Circle, Eye, EyeOff, LoaderCircle } from "lucide-react";
import {
  changePassword,
  type ChangePasswordState,
} from "@/app/ganti-password/actions";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/shared/FormField";
import { PASSWORD_RULES } from "@/lib/passwordPolicy";
import { BASE_PATH } from "@/lib/basePath";

const initial: ChangePasswordState = {};

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePassword, initial);
  const redirected = useRef(false);
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const fieldType = visible ? "text" : "password";
  const allMet = PASSWORD_RULES.every((rule) => rule.test(next));
  const mismatch = confirm.length > 0 && confirm !== next;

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
          type={fieldType}
          autoComplete="current-password"
          required
          className="font-normal"
        />
      </FormField>
      <div>
        <Label>
          Kata sandi baru
          <Input
            name="next"
            type={fieldType}
            autoComplete="new-password"
            required
            value={next}
            onChange={(event) => setNext(event.target.value)}
            aria-describedby="password-rules"
            className="mt-2 font-normal"
          />
        </Label>
        <ul
          id="password-rules"
          aria-label="Syarat kata sandi"
          className="mt-3 space-y-1.5 text-sm"
        >
          {PASSWORD_RULES.map((rule) => {
            const met = rule.test(next);
            return (
              <li
                key={rule.id}
                className={`flex items-center gap-2 ${met ? "text-emerald-700" : "text-muted-foreground"}`}
              >
                {met ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Circle size={16} aria-hidden="true" />
                )}
                <span>{rule.label}</span>
                <span className="sr-only">
                  {met ? "terpenuhi" : "belum terpenuhi"}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">
          Jangan memakai NIP/NI atau NIK Anda sebagai kata sandi.
        </p>
      </div>
      <FormField
        label="Ulangi kata sandi baru"
        error={
          mismatch ? "Konfirmasi belum sama dengan kata sandi baru." : undefined
        }
      >
        <Input
          name="confirm"
          type={fieldType}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          aria-invalid={mismatch || undefined}
          className="font-normal"
        />
      </FormField>

      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-pressed={visible}
        className="inline-flex h-11 items-center gap-2 rounded-lg px-1 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        {visible ? (
          <EyeOff size={18} aria-hidden="true" />
        ) : (
          <Eye size={18} aria-hidden="true" />
        )}
        Tampilkan kata sandi
      </button>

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
          Kata sandi berhasil diganti. Mengalihkan ke dashboard...{" "}
          <a
            href={`${BASE_PATH}/dashboard`}
            className="font-semibold underline"
          >
            Lanjut sekarang
          </a>
        </p>
      )}

      <button
        disabled={pending || state.ok || !allMet || next !== confirm}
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
