"use client";

import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BASE_PATH } from "@/lib/basePath";

/*
 * Tombol unduh berkas dari route handler. Mengambil berkas lewat fetch supaya pengguna melihat
 * "Menyiapkan..." selama berkas dibuat, dan galat tampil di halaman (bukan halaman JSON kosong).
 * Nilai parameter dibaca dari kolom form di sekitarnya (mis. tanggal, periode).
 */
export function DownloadExcelButton({
  path,
  field,
  label = "Unduh Excel",
}: {
  /** Path route tanpa basePath, mis. "/tagihan/export". */
  path: string;
  /** Nama kolom form yang dikirim sebagai query, mis. "periode". */
  field: string;
  label?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function download(form: HTMLFormElement | null) {
    setError("");
    setPending(true);
    try {
      const value = form ? new FormData(form).get(field) : null;
      const query = value
        ? `?${field}=${encodeURIComponent(String(value))}`
        : "";
      const response = await fetch(`${BASE_PATH}${path}${query}`, {
        credentials: "same-origin",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Gagal membuat file.");
      }
      const name =
        /filename="([^"]+)"/.exec(
          response.headers.get("content-disposition") ?? "",
        )?.[1] ?? "unduhan.xlsx";
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat file.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="gap-2 border-slate-300 px-5 text-slate-700"
        disabled={pending}
        onClick={(event) => void download(event.currentTarget.form)}
      >
        {pending ? (
          <LoaderCircle size={16} className="animate-spin" />
        ) : (
          <Download size={16} aria-hidden="true" />
        )}
        {pending ? "Menyiapkan..." : label}
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </>
  );
}
