import type { TrendPoint } from "@/lib/dashboard";

export function TrendChart({ data }: { data: TrendPoint[] }) {
  const max = Math.max(
    1,
    ...data.flatMap((x) => [x.savings, x.inflow, x.outflow]),
  );
  const points = (field: "savings" | "inflow" | "outflow") =>
    data
      .map(
        (x, i) =>
          `${(i * 100) / (data.length - 1)},${100 - (Math.max(0, x[field]) / max) * 88}`,
      )
      .join(" ");

  return (
    <div className="mt-6">
      <div className="flex gap-5 text-xs font-semibold">
        <Legend c="bg-primary" t="Simpanan bersih" />
        <Legend c="bg-emerald-500" t="Kas masuk" />
        <Legend c="bg-orange-500" t="Kas keluar" />
      </div>
      <svg
        viewBox="0 0 100 105"
        preserveAspectRatio="none"
        className="mt-5 h-64 w-full overflow-visible"
      >
        <defs>
          <linearGradient id="savingArea" x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0"
              stopColor="var(--color-blue-600)"
              stopOpacity=".22"
            />
            <stop
              offset="1"
              stopColor="var(--color-blue-600)"
              stopOpacity="0"
            />
          </linearGradient>
        </defs>
        {[25, 50, 75, 100].map((y) => (
          <line
            key={y}
            x1="0"
            x2="100"
            y1={y}
            y2={y}
            stroke="#e2e8f0"
            strokeWidth=".3"
          />
        ))}
        <polygon
          points={`0,100 ${points("savings")} 100,100`}
          fill="url(#savingArea)"
        />
        <polyline
          points={points("savings")}
          fill="none"
          stroke="var(--color-blue-600)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={points("inflow")}
          fill="none"
          stroke="#10b981"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points={points("outflow")}
          fill="none"
          stroke="#f97316"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="flex justify-between text-[10px] font-semibold text-slate-400">
        {data.map((x) => (
          <span key={x.key}>{x.label}</span>
        ))}
      </div>
    </div>
  );
}

function Legend({ c, t }: { c: string; t: string }) {
  return (
    <span className="flex items-center gap-2">
      <i className={`h-2.5 w-2.5 rounded-full ${c}`} />
      {t}
    </span>
  );
}
