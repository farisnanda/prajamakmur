import { getServerSession } from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import type { Role } from "@prisma/client";
import { authOptions } from "@/server/auth";
import { REPORT_ROLES } from "@/server/ledger/roles";
import { logError } from "@/server/logger";
import { prisma } from "@/server/prisma";
import { jakartaDayEnd, jakartaDayStart, parseReportDate } from "@/server/ledger/period";

/*
 * REST API v1 (hanya-baca). Satu bentuk respons:
 *   sukses  { data, meta? }          meta = { page, perPage, total, totalPages } untuk daftar
 *   galat   { error: { code, message } }
 * Otentikasi memakai sesi next-auth yang sama dengan aplikasi (cookie). Otorisasi dicek di sini,
 * bukan di proxy.
 */

export const STAFF_ROLES: readonly Role[] = REPORT_ROLES as Role[];
export const VOID_VIEW_ROLES: readonly Role[] = ["SUPER_ADMIN", "KETUA_KOPERASI", "ADMIN_KOPERASI", "BENDAHARA"];
export const ANY_ROLE: readonly Role[] = [...STAFF_ROLES, "ANGGOTA"];

const NO_STORE = { "Cache-Control": "no-store" };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const apiError = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });

export const ok = (data: unknown, meta?: Record<string, unknown>) =>
  NextResponse.json(meta ? { data, meta } : { data }, { headers: NO_STORE });

export type ApiUser = { id: string; role: Role; mustChangePassword: boolean };

/** Murni: 401 bila tak ada sesi, 403 bila wajib ganti sandi atau peran tak cukup. */
export function authorize(user: ApiUser | null | undefined, roles: readonly Role[]): ApiError | null {
  if (!user) return new ApiError(401, "UNAUTHENTICATED", "Belum login.");
  if (user.mustChangePassword) return new ApiError(403, "PASSWORD_CHANGE_REQUIRED", "Ganti kata sandi awal terlebih dahulu.");
  if (!roles.includes(user.role)) return new ApiError(403, "FORBIDDEN", "Peran Anda tidak diizinkan.");
  return null;
}

export type Ctx<P> = { user: ApiUser; req: NextRequest; params: P; sp: URLSearchParams };

/** Bungkus handler: sesi, peran, penanganan galat (500 tidak membocorkan detail). */
export function route<P = Record<string, never>>(roles: readonly Role[], fn: (c: Ctx<P>) => Promise<Response>) {
  return async (req: NextRequest, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const session = await getServerSession(authOptions);
      const user = (session?.user as ApiUser | undefined) ?? null;
      const denied = authorize(user, roles);
      if (denied) return apiError(denied.status, denied.code, denied.message);
      const params = await context.params;
      return await fn({ user: user!, req, params, sp: req.nextUrl.searchParams });
    } catch (error) {
      if (error instanceof ApiError) return apiError(error.status, error.code, error.message);
      logError("api-v1", error, { path: req.nextUrl.pathname });
      return apiError(500, "INTERNAL", "Terjadi kesalahan pada server.");
    }
  };
}

export type Paging = { page: number; perPage: number; skip: number };

/** ?page (>=1, bawaan 1) dan ?perPage (1..100, bawaan 25). Nilai tak valid → 400. */
export function parsePaging(sp: URLSearchParams): Paging {
  const int = (key: string, def: number, min: number, max: number) => {
    const raw = sp.get(key);
    if (raw === null || raw === "") return def;
    if (!/^\d{1,6}$/.test(raw)) throw new ApiError(400, "BAD_REQUEST", `Parameter ${key} tidak valid.`);
    const n = Number(raw);
    if (n < min || n > max) throw new ApiError(400, "BAD_REQUEST", `Parameter ${key} harus ${min}..${max}.`);
    return n;
  };
  const page = int("page", 1, 1, 100_000);
  const perPage = int("perPage", 25, 1, 100);
  return { page, perPage, skip: (page - 1) * perPage };
}

export const pageMeta = (p: Paging, total: number) => ({
  page: p.page,
  perPage: p.perPage,
  total,
  totalPages: Math.max(1, Math.ceil(total / p.perPage)),
});

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (hari Jakarta, inklusif) → filter Prisma, atau undefined. */
export function parseDateRange(sp: URLSearchParams): { gte?: Date; lte?: Date } | undefined {
  const one = (key: string) => {
    const raw = sp.get(key);
    if (!raw) return null;
    const d = parseReportDate(raw);
    if (!d) throw new ApiError(400, "BAD_REQUEST", `Parameter ${key} harus YYYY-MM-DD.`);
    return d;
  };
  const from = one("from");
  const to = one("to");
  if (from && to && from > to) throw new ApiError(400, "BAD_REQUEST", "from tidak boleh setelah to.");
  if (!from && !to) return undefined;
  return { ...(from ? { gte: jakartaDayStart(from) } : {}), ...(to ? { lte: jakartaDayEnd(to) } : {}) };
}

/** Nilai ?key harus salah satu dari `allowed`; kosong → undefined. */
export function parseEnum<T extends string>(sp: URLSearchParams, key: string, allowed: readonly T[]): T | undefined {
  const raw = sp.get(key);
  if (!raw) return undefined;
  if (!(allowed as readonly string[]).includes(raw)) throw new ApiError(400, "BAD_REQUEST", `Parameter ${key} harus salah satu: ${allowed.join(", ")}.`);
  return raw as T;
}

export const parseBool = (sp: URLSearchParams, key: string) => sp.get(key) === "true";

/** Anggota biasa hanya boleh melihat datanya sendiri; staf bebas. Mengembalikan memberId yang dikunci, atau undefined untuk staf. */
export async function scopedMemberId(user: ApiUser): Promise<string | undefined> {
  if (user.role !== "ANGGOTA") return undefined;
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { memberId: true } });
  if (!u?.memberId) throw new ApiError(403, "FORBIDDEN", "Akun belum terhubung ke data anggota.");
  return u.memberId;
}
