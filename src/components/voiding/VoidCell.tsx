import { canRequest } from "@/server/voiding/policy";
import { RequestVoidButton } from "./RequestVoidButton";
import { VoidBadge } from "./VoidBadge";

/** Isi sel aksi pembatalan untuk satu baris transaksi (komponen server). */
export function VoidCell({
  role,
  targetType,
  targetId,
  voided,
  pending,
  summary,
}: {
  role: string;
  targetType: "SIMPANAN" | "KAS_MANUAL" | "BELANJA";
  targetId: string;
  voided: boolean;
  pending: boolean;
  summary: string;
}) {
  if (voided) return <VoidBadge state="DIBATALKAN" />;
  if (pending) return <VoidBadge state="MENUNGGU" />;
  if (!canRequest(role)) return null;
  return <RequestVoidButton targetType={targetType} targetId={targetId} summary={summary} />;
}
