"use server";

import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { authOptions } from "@/server/auth";
import { audit } from "@/server/audit";
import { logError } from "@/server/logger";
import { prisma } from "@/server/prisma";
import { createRequest, decideRequest, isTargetType } from "@/server/voiding/requests";

export type VoidActionState = { message?: string; ok?: boolean };

function refresh() {
  for (const p of ["/pembatalan", "/simpanan", "/anggota", "/akuntansi/arus-kas", "/akuntansi/belanja-operasional", "/akuntansi/jurnal", "/tagihan", "/dashboard"])
    revalidatePath(p);
}

export async function requestVoid(_prev: VoidActionState, formData: FormData): Promise<VoidActionState> {
  const session = await getServerSession(authOptions);
  if (!session) return { message: "Sesi berakhir. Silakan masuk kembali." };
  const targetType = String(formData.get("targetType") ?? "");
  if (!isTargetType(targetType)) return { message: "Transaksi tidak valid." };
  try {
    const res = await createRequest(
      prisma,
      { targetType, targetId: String(formData.get("targetId") ?? ""), reason: String(formData.get("reason") ?? "") },
      { id: session.user.id, role: session.user.role },
    );
    if (!res.ok) return { message: res.message };
    await audit({ action: "VOID_REQUEST", entity: "VoidRequest", entityId: res.id, summary: `Ajukan pembatalan ${targetType} ${String(formData.get("targetId"))}` });
    refresh();
    return { ok: true, message: "Pengajuan pembatalan dikirim dan menunggu persetujuan." };
  } catch (error) {
    logError("void-request", error);
    return { message: "Pengajuan belum dapat dikirim. Silakan coba lagi." };
  }
}

export async function decideVoid(_prev: VoidActionState, formData: FormData): Promise<VoidActionState> {
  const session = await getServerSession(authOptions);
  if (!session) return { message: "Sesi berakhir. Silakan masuk kembali." };
  const decision = formData.get("decision") === "TOLAK" ? "TOLAK" : "SETUJU";
  const id = String(formData.get("id") ?? "");
  try {
    const res = await decideRequest(
      prisma,
      { id, decision, note: String(formData.get("note") ?? "") },
      { id: session.user.id, role: session.user.role },
    );
    if (!res.ok) return { message: res.message };
    await audit({
      action: decision === "SETUJU" ? "VOID_APPROVE" : "VOID_REJECT",
      entity: "VoidRequest",
      entityId: id,
      summary: `${decision === "SETUJU" ? "Setujui" : "Tolak"} pembatalan transaksi (pengajuan ${id})`,
    });
    refresh();
    return { ok: true, message: decision === "SETUJU" ? "Pembatalan disetujui dan dijalankan." : "Pengajuan ditolak." };
  } catch (error) {
    logError("void-decide", error);
    return { message: "Keputusan belum dapat diproses. Silakan coba lagi." };
  }
}
