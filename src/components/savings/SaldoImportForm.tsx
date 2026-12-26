"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Loader2, TriangleAlert, Upload } from "lucide-react";
import { importSaldo, type ImportSaldoState } from "@/app/simpanan/impor/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PlanRow, TypeDelta } from "@/server/saldoImport/compute";

const initial: ImportSaldoState = {};
const rp = (n: number) => new Intl.NumberFormat("id-ID").format(n);

function DeltaCell({ d }: { d: TypeDelta | null }) {
  if (!d) return <span className="text-muted-foreground">-</span>;
  return (
    <div className="text-right tabular-nums">
      <div>{rp(d.excel)}</div>
      <div className="text-xs text-muted-foreground">app {rp(d.existing)}</div>
      <div className={d.action === "CEK" ? "text-xs font-bold text-red-700" : d.action === "TAMBAH" ? "text-xs font-bold text-emerald-700" : "text-xs text-muted-foreground"}>
        {d.delta > 0 ? "+" : ""}
        {rp(d.delta)}
      </div>
    </div>
  );
}

function StatusLabel({ p }: { p: PlanRow }) {
  if (p.status === "SIAP") return <span className="font-semibold text-emerald-700">✓ Siap</span>;
  if (p.status === "SAMA") return <span className="text-muted-foreground">Sama</span>;
  if (p.status === "CEK")
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-red-700">
        <TriangleAlert size={14} /> Perlu dicek
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
      <TriangleAlert size={14} /> NIP tidak ditemukan
    </span>
  );
}

export function SaldoImportForm() {
  const [state, action, pending] = useActionState(importSaldo, initial);
  const [file, setFile] = useState<File | null>(null);
  const fileName = file?.name ?? "";
  const canSave = !!state.summary && state.summary.siap + state.summary.cek > 0 && !state.saved && state.intent === "preview";
  const hasWrite = !!state.summary && (state.summary.totalWajib > 0 || state.summary.totalSukarela > 0);

  return (
    <form
      // React mengosongkan input file setelah aksi selesai; kirim ulang file yang tersimpan agar Simpan memakai berkas yang sama.
      action={(fd) => {
        if (file) fd.set("file", file);
        action(fd);
      }}
      className="space-y-5"
    >
      <label
        htmlFor="saldo-file"
        className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/40 has-[:focus-visible]:border-blue-500"
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-card text-blue-600 shadow-sm">
          {fileName ? <FileSpreadsheet size={24} /> : <Upload size={24} />}
        </span>
        <span className="text-sm font-semibold text-slate-800">{fileName || "Pilih file Excel (.xlsx)"}</span>
        <span className="text-xs text-muted-foreground">
          Kolom: Nama, NIP (format Teks), Simpanan Wajib, Simpanan Sukarela. Maksimal 1000 baris dan 2 MB.
        </span>
        <input
          id="saldo-file"
          name="file"
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>

      <div className="flex flex-wrap gap-3">
        <Button name="intent" value="preview" variant="dark" disabled={pending || !fileName} className="font-semibold">
          {pending ? <Loader2 size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
          Pratinjau
        </Button>
        <Button name="intent" value="save" disabled={pending || !fileName || !canSave || !hasWrite} className="font-semibold">
          Simpan selisih
        </Button>
      </div>

      {state.error && (
        <Alert variant="error">
          <p className="flex items-start gap-2 whitespace-pre-line">
            <TriangleAlert size={18} className="mt-0.5 shrink-0" />
            {state.error}
          </p>
        </Alert>
      )}

      {state.saved && (
        <Alert variant="success">
          <p className="flex items-start gap-2">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
            {state.saved.created} transaksi tersimpan. Selisih di tabel di bawah kini nol.
          </p>
          {state.saved.skipped.length > 0 && (
            <p className="mt-2 font-normal">
              Dilewati karena nomor bukti sudah ada: {state.saved.skipped.join(", ")}. Periksa bila Excel direvisi.
            </p>
          )}
        </Alert>
      )}

      {state.summary && state.plan && (
        <>
          <ul className="grid gap-2 text-sm sm:grid-cols-5">
            <li className="rounded-xl bg-emerald-50 px-3 py-2">Siap: <b>{state.summary.siap}</b></li>
            <li className="rounded-xl bg-slate-100 px-3 py-2">Sama: <b>{state.summary.sama}</b></li>
            <li className="rounded-xl bg-red-50 px-3 py-2">Perlu dicek: <b>{state.summary.cek}</b></li>
            <li className="rounded-xl bg-amber-50 px-3 py-2">NIP tak ada: <b>{state.summary.tidakAda}</b></li>
            <li className="rounded-xl bg-slate-100 px-3 py-2 tabular-nums">
              Ditambah: wajib {rp(state.summary.totalWajib)}, sukarela {rp(state.summary.totalSukarela)}
            </li>
          </ul>
          <p className="text-xs text-muted-foreground">
            Baris &quot;Perlu dicek&quot; berarti saldo di aplikasi lebih besar dari Excel. Baris itu tidak ditulis (hanya jenis yang selisihnya positif ikut disimpan).
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Baris</TableHead>
                <TableHead scope="col">Nama</TableHead>
                <TableHead scope="col">NIP</TableHead>
                <TableHead scope="col" className="text-right">Wajib</TableHead>
                <TableHead scope="col" className="text-right">Sukarela</TableHead>
                <TableHead scope="col">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.plan.map((p) => (
                <TableRow key={p.line}>
                  <TableCell>{p.line}</TableCell>
                  <TableCell>
                    {p.member?.name ?? p.name}
                    {p.member && !p.member.isActive && <span className="ml-2 text-xs text-muted-foreground">(nonaktif)</span>}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{p.nip}</TableCell>
                  <TableCell><DeltaCell d={p.wajib} /></TableCell>
                  <TableCell><DeltaCell d={p.sukarela} /></TableCell>
                  <TableCell><StatusLabel p={p} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </form>
  );
}
