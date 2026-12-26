import { todayJakarta } from "@/server/ledger/period";
import { XLSX_MIME } from "@/server/ledger/exportNeraca";
import { parsePeriod, type TagihanRow } from "./compute";
import { buildTagihanWorkbook, tagihanFilename } from "./workbook";

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

export type TagihanExportDeps = {
  getSession: () => Promise<{ user: { role: string } } | null>;
  loadRows: (period: string) => Promise<TagihanRow[]>;
  audit: (period: string, count: number) => Promise<void>;
  today?: () => string;
  koperasi: string;
  roles: readonly string[];
  onError?: (error: unknown, period: string) => void;
};

/** ?periode=YYYY-MM; absent/empty -> current month (Jakarta). */
export function resolvePeriod(raw: string | null, today: string): string | null {
  if (raw === null || raw === "") return today.slice(0, 7);
  return parsePeriod(raw);
}

/** Request decision for GET /tagihan/export (all I/O injected so it is unit-testable). */
export async function handleTagihanExport(rawPeriod: string | null, deps: TagihanExportDeps): Promise<Response> {
  const session = await deps.getSession();
  if (!session) return fail(401, "Belum masuk.");
  if (!deps.roles.includes(session.user.role)) return fail(403, "Tidak diizinkan.");
  const period = resolvePeriod(rawPeriod, (deps.today ?? todayJakarta)());
  if (period === null) return fail(400, "Periode tidak valid (format YYYY-MM).");

  let file: Buffer;
  let count: number;
  try {
    const rows = await deps.loadRows(period);
    count = rows.length;
    file = await buildTagihanWorkbook(rows, { koperasi: deps.koperasi, period });
  } catch (error) {
    deps.onError?.(error, period);
    return fail(500, "Gagal membuat file Excel.");
  }
  await deps.audit(period, count);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": XLSX_MIME,
      "Content-Disposition": `attachment; filename="${tagihanFilename(period)}"`,
      "Content-Length": String(file.length),
      ...NO_STORE,
    },
  });
}
