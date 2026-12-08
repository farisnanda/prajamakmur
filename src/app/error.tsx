"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Detail lengkap tercatat di log server; di sini hanya kode rujukan.
    console.error("Kesalahan halaman", error.digest);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">
          Terjadi kesalahan
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Halaman ini tidak dapat dimuat. Coba lagi. Jika terus berulang,
          hubungi administrator
          {error.digest ? ` dan sebutkan kode ${error.digest}` : ""}.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button onClick={reset} className="px-5 font-semibold">
            Coba lagi
          </Button>
          <Link
            href="/"
            className={buttonVariants({
              variant: "outline",
              className: "px-5 font-semibold text-slate-700",
            })}
          >
            Ke beranda
          </Link>
        </div>
      </div>
    </main>
  );
}
