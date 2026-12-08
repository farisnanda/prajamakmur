"use client";

import { Alert } from "@/components/ui/alert";

import { useState } from "react";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsPending(true);

    const formData = new FormData(event.currentTarget);
    const result = await signIn("credentials", {
      identifier: formData.get("identifier"),
      password: formData.get("password"),
      redirect: false,
    });

    if (result?.error) {
      const limited = /RATE_LIMITED:(\d+)/.exec(result.error);
      setError(
        limited
          ? `Terlalu banyak percobaan gagal. Coba lagi dalam ${limited[1]} menit.`
          : "NIP/NI, email, atau kata sandi tidak sesuai.",
      );
      setIsPending(false);
      return;
    }

    const callbackUrl = searchParams.get("callbackUrl");
    let destination = "/dashboard";
    if (callbackUrl) {
      try {
        const pathname = callbackUrl.startsWith("http")
          ? new URL(callbackUrl).pathname
          : callbackUrl;
        const normalized = pathname.replace(/^(\/prajamakmur)+/, "");
        if (
          normalized.startsWith("/") &&
          !normalized.startsWith("//") &&
          normalized !== "/login"
        )
          destination = normalized;
      } catch {
        /* Callback tidak valid: gunakan dashboard. */
      }
    }
    router.replace(destination);
    router.refresh();
  }

  return (
    <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
      <div>
        <label
          htmlFor="identifier"
          className="mb-2 block text-sm font-medium text-slate-700"
        >
          NIP/NI atau email
        </label>
        <Input
          id="identifier"
          name="identifier"
          type="text"
          inputMode="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          placeholder="Masukkan NIP/NI"
          surface="plain"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="mb-2 block text-sm font-medium text-slate-700"
        >
          Kata sandi
        </label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            placeholder="Masukkan kata sandi"
            surface="plain"
            className="pr-12"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={
              showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
            }
            className="absolute top-1.5 right-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      {error && (
        <Alert
          variant="error"
          className="rounded-xl border border-red-100 px-4 py-3 font-medium"
        >
          {error}
        </Alert>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="lp-btn lp-btn-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-70"
      >
        {isPending && <LoaderCircle size={18} className="animate-spin" />}
        {isPending ? "Memeriksa akun..." : "Masuk"}
      </button>
    </form>
  );
}
