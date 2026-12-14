import { Ban, Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Status pembatalan pada baris transaksi: ikon + teks (bukan warna saja). */
export function VoidBadge({ state }: { state: "MENUNGGU" | "DIBATALKAN" }) {
  return state === "DIBATALKAN" ? (
    <Badge variant="danger" className="gap-1">
      <Ban size={12} aria-hidden="true" /> Dibatalkan
    </Badge>
  ) : (
    <Badge variant="warning" className="gap-1">
      <Clock size={12} aria-hidden="true" /> Menunggu pembatalan
    </Badge>
  );
}
