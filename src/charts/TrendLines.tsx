import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface TrendSeries {
  key: string;
  label: string;
  color: string;
  /** Aligned with `periods`; NaN means "not enough data", and breaks the line. */
  values: number[];
}

export interface TrendLinesProps {
  periods: Array<{ key: number; label: string }>;
  series: TrendSeries[];
  format: (value: number) => string;
  /** Shorter form for the axis, where a full "20분 30초" would not fit. */
  formatTick?: (value: number) => string;
  /** Log axis is the right default for reply times; linear for shares. */
  scale?: "log" | "linear";
  height?: number;
  yTicks?: number[];
}

/**
 * Several series over time on ONE value axis.
 *
 * Gaps are drawn as gaps: a period with too few observations is NaN and the
 * line breaks rather than interpolating across it, so the chart never implies a
 * measurement that was not made.
 */
export function TrendLines({
  periods,
  series,
  format,
  formatTick,
  scale = "linear",
  height = 230,
  yTicks,
}: TrendLinesProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const tickLabel = formatTick ?? format;
  const padLeft = 54;
  const padBottom = 22;
  const padTop = 8;
  const plotH = height - padBottom - padTop;
  const plotW = Math.max(20, width - padLeft);

  const finite = series.flatMap((s) => s.values.filter(Number.isFinite));
  const lo = finite.length === 0 ? 0 : Math.min(...finite);
  const hi = finite.length === 0 ? 1 : Math.max(...finite);

  const project = (v: number) => {
    if (scale === "log") {
      const l = Math.log10(Math.max(v, Math.max(lo, 1)));
      const l0 = Math.log10(Math.max(lo, 1));
      const l1 = Math.log10(Math.max(hi, l0 * 10 + 1));
      return l1 === l0 ? 0.5 : (l - l0) / (l1 - l0);
    }
    return hi === lo ? 0.5 : (v - lo) / (hi - lo);
  };

  const xOf = (p: number) =>
    padLeft + (periods.length === 1 ? plotW / 2 : (p / (periods.length - 1)) * plotW);
  const yOf = (v: number) => padTop + plotH - project(v) * plotH;

  const ticks =
    yTicks ??
    (scale === "log"
      ? [lo, Math.sqrt(lo * hi), hi].filter((v) => Number.isFinite(v) && v > 0)
      : [lo, (lo + hi) / 2, hi]);

  if (periods.length === 0 || width === 0) return <div ref={ref} style={{ height }} />;

  const labelEvery = Math.max(1, Math.ceil(periods.length / Math.max(2, Math.floor(width / 62))));

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="기간별 추이" className="block">
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              x2={width}
              y1={yOf(t)}
              y2={yOf(t)}
              stroke="var(--c-grid)"
              strokeWidth={1}
            />
            <text
              x={padLeft - 7}
              y={yOf(t)}
              fontSize={9.5}
              fill="var(--c-ink-3)"
              textAnchor="end"
              dominantBaseline="middle"
              className="tnum"
            >
              {tickLabel(t)}
            </text>
          </g>
        ))}

        {series.map((s) => {
          // Build one subpath per unbroken run of finite values.
          const runs: string[][] = [];
          let run: string[] = [];
          s.values.forEach((v, p) => {
            if (Number.isFinite(v)) {
              run.push(`${xOf(p)},${yOf(v)}`);
            } else if (run.length > 0) {
              runs.push(run);
              run = [];
            }
          });
          if (run.length > 0) runs.push(run);

          return (
            <g key={s.key}>
              {runs.map((points, i) =>
                points.length === 1 ? (
                  <circle
                    key={i}
                    cx={Number(points[0].split(",")[0])}
                    cy={Number(points[0].split(",")[1])}
                    r={2.5}
                    fill={s.color}
                  />
                ) : (
                  <path
                    key={i}
                    d={`M${points.join("L")}`}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ),
              )}
            </g>
          );
        })}

        {periods.map((period, p) => (
          <rect
            key={period.key}
            x={xOf(p) - plotW / Math.max(1, periods.length - 1) / 2}
            y={padTop}
            width={Math.max(8, plotW / Math.max(1, periods.length - 1))}
            height={plotH}
            fill="transparent"
            onMouseEnter={(e) => {
              const box = ref.current?.getBoundingClientRect();
              if (box === undefined) return;
              const rows = series
                .filter((s) => Number.isFinite(s.values[p]))
                .sort((a, b) => a.values[p] - b.values[p])
                .map((s) => ({ label: s.label, color: s.color, value: format(s.values[p]) }));
              show(
                e.clientX - box.left,
                e.clientY - box.top,
                <TipRows
                  heading={period.label}
                  rows={rows.length > 0 ? rows : [{ label: "자료 부족", value: "—" }]}
                />,
              );
            }}
            onMouseLeave={hide}
          />
        ))}

        <line
          x1={padLeft}
          x2={width}
          y1={padTop + plotH}
          y2={padTop + plotH}
          stroke="var(--c-axis)"
          strokeWidth={1}
        />

        {periods.map((period, p) =>
          p % labelEvery === 0 ? (
            <text
              key={period.key}
              x={xOf(p)}
              y={height - 5}
              fontSize={9.5}
              fill="var(--c-ink-3)"
              textAnchor={p === 0 ? "start" : p === periods.length - 1 ? "end" : "middle"}
              className="tnum pointer-events-none"
            >
              {period.label}
            </text>
          ) : null,
        )}
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
