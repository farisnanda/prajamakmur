"use client";

import { SessionProvider } from "next-auth/react";
import { withBasePath } from "@/lib/basePath";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider basePath={withBasePath("/api/auth")}>
      {children}
    </SessionProvider>
  );
}
