"use client";

import { useActionState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { decideVoid, type VoidActionState } from "@/app/(app)/pembatalan/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const initial: VoidActionState = {};

export function DecideVoidForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(decideVoid, initial);
  return (
    <form action={action} className="mt-3 grid gap-2">
      <input type="hidden" name="id" value={requestId} />
      <Input name="note" maxLength={300} placeholder="Catatan keputusan (opsional)" size="compact" surface="plain" aria-label="Catatan keputusan" />
      <div className="flex flex-wrap gap-2">
        <Button name="decision" value="SETUJU" size="sm" variant="success" disabled={pending}>
          {pending ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} aria-hidden="true" />} Setujui dan batalkan
        </Button>
        <Button name="decision" value="TOLAK" size="sm" variant="outline" disabled={pending}>
          <X size={14} aria-hidden="true" /> Tolak
        </Button>
      </div>
      {state.message && <Alert variant={state.ok ? "success" : "error"}>{state.message}</Alert>}
    </form>
  );
}
