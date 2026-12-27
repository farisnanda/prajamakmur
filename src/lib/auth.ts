import type { Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import {
  getServerSession,
  type NextAuthOptions,
  type Session,
} from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { assertLoginAllowed, clientIp, recordLoginAttempt } from "@/lib/loginLimiter";
import { prisma } from "@/lib/prisma";

export const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN_KOPERASI"] as const satisfies readonly Role[];
export const FINANCE_ROLES = [
  "SUPER_ADMIN",
  "ADMIN_KOPERASI",
  "BENDAHARA",
] as const satisfies readonly Role[];
export const MEMBER_MANAGER_ROLES = [
  "SUPER_ADMIN",
  "ADMIN_KOPERASI",
  "PENGURUS",
] as const satisfies readonly Role[];
export const ACCOUNTING_WRITE_ROLES = [
  "SUPER_ADMIN",
  "ADMIN_KOPERASI",
  "BENDAHARA",
  "PENGURUS",
] as const satisfies readonly Role[];
export const LEDGER_CONFIG_ROLES = [
  "SUPER_ADMIN",
  "BENDAHARA",
] as const satisfies readonly Role[];
export const AUDIT_ROLES = [
  "SUPER_ADMIN",
  "ADMIN_KOPERASI",
  "AUDITOR",
] as const satisfies readonly Role[];
export const STAFF_ROLES = [
  "SUPER_ADMIN",
  "ADMIN_KOPERASI",
  "BENDAHARA",
  "PENGURUS",
  "AUDITOR",
  "KETUA_KOPERASI",
] as const satisfies readonly Role[];

export function hasRole(role: Role, allowed: readonly Role[]): boolean {
  return allowed.includes(role);
}

const credentialsSchema = z.object({
  // NIP/NI anggota, atau email (Super Admin dan akun lama).
  identifier: z.string().trim().min(1).max(120),
  password: z.string().min(1),
});

const SESSION_MAX_AGE = 12 * 60 * 60;
// Hash bcrypt tiruan untuk menyamakan waktu respons akun yang tidak ada.
const DUMMY_HASH = bcrypt.hashSync("tidak-dipakai", 10);

export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  // Sesi berlaku 12 jam, bukan 30 hari bawaan.
  session: { strategy: "jwt", maxAge: SESSION_MAX_AGE },
  jwt: { maxAge: SESSION_MAX_AGE },
  cookies: {
    sessionToken: {
      name: "praja-makmur.session-token",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
      },
    },
  },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "NIP/NI atau email dan kata sandi",
      credentials: {
        identifier: { label: "NIP/NI atau email", type: "text" },
        password: { label: "Kata sandi", type: "password" },
      },
      async authorize(credentials, req) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const identifier = parsed.data.identifier.toLowerCase();
        const ip = clientIp(req?.headers as Record<string, string | string[] | undefined>);
        // Terlalu banyak percobaan gagal: tolak sebelum memeriksa password.
        await assertLoginAllowed(identifier, ip);

        const user = identifier.includes("@")
          ? await prisma.user.findUnique({ where: { email: identifier } })
          : await prisma.user.findFirst({
              where: { member: { employeeNumber: parsed.data.identifier } },
            });

        // Bandingkan selalu (hash tiruan bila akun tidak ada) agar waktu respons
        // tidak membocorkan apakah NIP/email terdaftar.
        const passwordMatches = await bcrypt.compare(
          parsed.data.password,
          user?.password ?? DUMMY_HASH,
        );
        if (!user?.isActive || !passwordMatches) {
          await recordLoginAttempt(identifier, ip, false);
          return null;
        }
        await recordLoginAttempt(identifier, ip, true);

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          mustChangePassword: user.mustChangePassword,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.mustChangePassword = user.mustChangePassword;
      } else {
        // Setiap permintaan: baca ulang status dan role dari database (satu
        // pencarian by primary key). Akun yang dinonaktifkan atau dihapus
        // langsung kehilangan akses, dan perubahan role langsung berlaku.
        // Melempar error membuat next-auth membersihkan sesi (dianggap keluar).
        const fresh = await prisma.user.findUnique({
          where: { id: token.id },
          select: { isActive: true, role: true, mustChangePassword: true },
        });
        if (!fresh?.isActive) throw new Error("Akun tidak aktif.");
        token.role = fresh.role;
        token.mustChangePassword = fresh.mustChangePassword;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id;
        session.user.role = token.role;
        session.user.mustChangePassword = token.mustChangePassword;
      }
      return session;
    },
  },
};

/**
 * Ambil sesi aktif sekali per request (dideduplikasi dengan React cache agar
 * pemeriksaan status user ke database tidak berulang di halaman & audit log).
 */
export const getCurrentSession = cache(() => getServerSession(authOptions));

/**
 * Pastikan pengguna sudah masuk (dan memenuhi batasan role bila diberikan)
 * di dalam Server Component / halaman. Redirect otomatis bila tidak memenuhi.
 */
export async function requirePageSession(options?: {
  roles?: readonly Role[];
  disallowRoles?: readonly Role[];
  redirectTo?: string;
}): Promise<Session> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  const fallback = options?.redirectTo ?? "/dashboard";
  if (options?.roles && !options.roles.includes(session.user.role)) {
    redirect(fallback);
  }
  if (options?.disallowRoles?.includes(session.user.role)) {
    redirect(fallback);
  }
  return session;
}

/**
 * Pastikan pengguna sudah masuk dan memiliki salah satu role yang diizinkan
 * di dalam Server Action; lempar Error bila tidak berwenang.
 */
export async function requireActionSession(
  roles?: readonly Role[],
  errorMessage = "Anda tidak memiliki akses.",
): Promise<Session> {
  const session = await getCurrentSession();
  if (!session || (roles && !roles.includes(session.user.role))) {
    throw new Error(errorMessage);
  }
  return session;
}

/**
 * Ambil sesi saat ini bila terautentikasi dan (opsional) termasuk role yang diizinkan;
 * kembalikan null bila tidak memenuhi (cocok untuk Route Handler atau Action dengan state error).
 */
export async function getAuthorizedSession(
  roles?: readonly Role[],
): Promise<Session | null> {
  const session = await getCurrentSession();
  if (!session) return null;
  if (roles && !roles.includes(session.user.role)) return null;
  return session;
}
