"use client";

import { useActionState, useState } from "react";
import { Ban, Loader2 } from "lucide-react";
import { requestVoid, type VoidActionState } from "@/app/(app)/pembatalan/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";

const initial: VoidActionState = {};

export function RequestVoidButton({
  targetType,
  targetId,
  summary,
}: {
  targetType: "SIMPANAN" | "KAS_MANUAL" | "BELANJA";
  targetId: string;
  /** Ringkasan transaksi untuk judul dialog, mis. "Setoran wajib Rp300.000 - Budi". */
  summary: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(requestVoid, initial);

  return (
    <>
      <Button type="button" variant="warning" size="sm" onClick={() => setOpen(true)} aria-label={`Ajukan pembatalan: ${summary}`}>
        <Ban size={14} aria-hidden="true" /> Batalkan
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Ajukan pembatalan transaksi"
        description={summary}
        className="max-w-lg"
      >
        {state.ok ? (
          <div className="space-y-4 p-6">
            <Alert variant="success">{state.message}</Alert>
            <Button type="button" variant="dark" onClick={() => setOpen(false)}>
              Tutup
            </Button>
          </div>
        ) : (
          <form action={action} className="space-y-4 p-6">
            <input type="hidden" name="targetType" value={targetType} />
            <input type="hidden" name="targetId" value={targetId} />
            <label className="grid gap-1 text-sm font-semibold text-slate-700">
              Alasan pembatalan
              <Textarea name="reason" required minLength={5} maxLength={300} rows={3} placeholder="Mis. salah input nominal" />
            </label>
            <p className="text-xs text-muted-foreground">
              Transaksi baru dibatalkan setelah disetujui Super Admin atau Ketua Koperasi. Jurnalnya dibalik, tidak dihapus.
            </p>
            {state.message && <Alert variant="error">{state.message}</Alert>}
            <div className="flex gap-3">
              <Button disabled={pending} variant="destructive">
                {pending && <Loader2 size={16} className="animate-spin" />} Kirim pengajuan
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Batal
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
