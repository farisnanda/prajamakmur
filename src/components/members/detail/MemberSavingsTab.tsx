import { MandatorySavingsForm } from "@/components/members/MandatorySavingsForm";
import { VoluntarySavingsForm } from "@/components/members/VoluntarySavingsForm";
import { Pagination } from "@/components/shared/Pagination";
import { SavingsPanel, type SavingsDetailRow } from "./MemberDetailPanels";

type PagedSavings = {
  page: number;
  total: number;
  rows: SavingsDetailRow[];
};

export function MemberSavingsTab({
  memberId,
  memberIsActive,
  canAddSavings,
  mandatoryDefault,
  today,
  detailPath,
  baseQuery,
  voidCtx,
  principal,
  mandatory,
  voluntary,
  principalTotal,
  mandatoryTotal,
  voluntaryTotal,
}: {
  memberId: string;
  memberIsActive: boolean;
  canAddSavings: boolean;
  mandatoryDefault: number;
  today: string;
  detailPath: string;
  baseQuery: Record<string, string | undefined>;
  voidCtx: { role: string; pending: Set<string> };
  principal: PagedSavings;
  mandatory: PagedSavings;
  voluntary: PagedSavings;
  principalTotal: number;
  mandatoryTotal: number;
  voluntaryTotal: number;
}) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <SavingsPanel
        voidCtx={voidCtx}
        title="Simpanan pokok"
        note="Dibayar sekali saat mendaftar"
        total={principalTotal}
        rows={principal.rows}
        footer={
          <Pagination
            basePath={detailPath}
            pageParam="pp"
            query={{ ...baseQuery, pp: undefined }}
            page={principal.page}
            total={principal.total}
          />
        }
        empty="Simpanan pokok belum dibayar."
      />
      <SavingsPanel
        voidCtx={voidCtx}
        title="Simpanan wajib"
        note="Dibayar setiap bulan"
        total={mandatoryTotal}
        rows={mandatory.rows}
        footer={
          <Pagination
            basePath={detailPath}
            pageParam="wp"
            query={{ ...baseQuery, wp: undefined }}
            page={mandatory.page}
            total={mandatory.total}
          />
        }
        empty="Belum ada setoran simpanan wajib."
      />
      <div className="space-y-6 xl:col-span-2">
        <SavingsPanel
          voidCtx={voidCtx}
          title="Simpanan sukarela"
          note="Setoran dan penarikan, nominal bebas"
          total={voluntaryTotal}
          rows={voluntary.rows}
          footer={
            <Pagination
              basePath={detailPath}
              pageParam="sp"
              query={{ ...baseQuery, sp: undefined }}
              page={voluntary.page}
              total={voluntary.total}
            />
          }
          empty="Belum ada simpanan sukarela."
        />
        {canAddSavings && memberIsActive && (
          <details className="group rounded-card border border-slate-200/70 bg-card shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-7">
              <span>
                <span className="block text-base font-semibold text-slate-900 sm:text-lg">
                  Tambah simpanan wajib
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  Catat simpanan wajib bulanan yang sudah dibayar (data dari
                  Excel).
                </span>
              </span>
              <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white group-open:bg-slate-200 group-open:text-slate-700">
                <span className="group-open:hidden">+ Tambah</span>
                <span className="hidden group-open:inline">Tutup</span>
              </span>
            </summary>
            <div className="border-t border-slate-100 p-5 sm:p-7">
              <MandatorySavingsForm
                memberId={memberId}
                defaultAmount={mandatoryDefault}
              />
            </div>
          </details>
        )}
        {canAddSavings && memberIsActive && (
          <details className="group rounded-card border border-slate-200/70 bg-card shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 sm:p-7">
              <span>
                <span className="block text-base font-semibold text-slate-900 sm:text-lg">
                  Tambah simpanan sukarela
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  Catat saldo simpanan sukarela yang sudah ada (data dari
                  Excel).
                </span>
              </span>
              <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white group-open:bg-slate-200 group-open:text-slate-700">
                <span className="group-open:hidden">+ Tambah</span>
                <span className="hidden group-open:inline">Tutup</span>
              </span>
            </summary>
            <div className="border-t border-slate-100 p-5 sm:p-7">
              <VoluntarySavingsForm memberId={memberId} today={today} />
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
