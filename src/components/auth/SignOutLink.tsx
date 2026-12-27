"use client";

import { signOut } from "next-auth/react";
import { withBasePath } from "@/lib/basePath";

/** Teks "Keluar" untuk halaman yang tidak punya Topbar (mis. wajib ganti kata sandi). */
export function SignOutLink({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: withBasePath("/login") })}
      className={className}
    >
      Keluar dari akun ini
    </button>
  );
}
