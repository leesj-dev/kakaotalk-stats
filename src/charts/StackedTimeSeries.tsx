import { useMemo } from "react";
import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface StackedSeries {
  key: string;
  label: string;
  color: string;
}

export interface StackedTimeSeriesProps {
  /** X-axis ticks: one entry per period, already ordered. */
  periods: Array<{ key: number; label: string }>;
  series: StackedSeries[];
  /** period × series, row-major. */
  values: Uint32Array;
  /** `expand` normalises each column to 100% — for share, not volume. */
  mode: "count" | "expand";
  /** Areas read the trend; bars show every period exactly as measured. */
  shape?: "area" | "bar";
  /**
   * Draw one series alone, sitting on the axis.
   *
   * In a stack only the bottom band is easy to read — every band above it is
   * displaced by the ones below, so its shape is a difference of two curves.
   * Selecting a person rebases them to zero and makes their own line legible.
   */
  focus?: string | null;
  height?: number;
  format?: (value: number) => string;
}

export function StackedTimeSeries({
  periods,
  series,
  values,
  mode,
  shape = "area",
  focus = null,
  height = 220,
  format = (v) => v.toLocaleString("ko-KR"),
}: StackedTimeSeriesProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const padBottom = 20;
  const plotHeight = height - padBottom;
  const S = series.length;
  const focusIndex = focus === null ? -1 : series.findIndex((s) => s.key === focus);
  const drawn = focusIndex >= 0 ? [focusIndex] : series.map((_, i) => i);

  const { totals, max } = useMemo(() => {
    const totals = new Float64Array(periods.length);
    let max = 0;
    for (let p = 0; p < periods.length; p++) {
      let sum = 0;
      for (let s = 0; s < S; s++) sum += values[p * S + s];
      totals[p] = sum;
      if (sum > max) max = sum;
    }
    return { totals, max: Math.max(1, max) };
  }, [periods.length, S, values]);

  // With one series rebased to the axis, the scale is that series' own peak —
  // otherwise a quiet person is a flat line at the bottom of the group's scale.
  const focusMax = useMemo(() => {
    if (focusIndex < 0) return max;
    let m = 0;
    for (let p = 0; p < periods.length; p++) {
      const v = values[p * S + focusIndex];
      if (v > m) m = v;
    }
    return Math.max(1, m);
  }, [focusIndex, periods.length, S, values, max]);

  if (periods.length === 0 || width === 0) return <div ref={ref} style={{ height }} />;

  const single = periods.length === 1;
  const stepX = single ? width : width / (periods.length - 1);
  const xOf = (p: number) => (single ? width / 2 : p * stepX);

  const denomOf = (p: number) => {
    if (mode === "expand") return Math.max(1, totals[p]);
    return focusIndex >= 0 ? focusMax : max;
  };

  // ---- geometry ----
  const areas: string[] = [];
  const bars: Array<{ p: number; s: number; y: number; h: number }> = [];

  if (shape === "area") {
    const baseline = new Float64Array(periods.length);
    for (const s of drawn) {
      const upper: string[] = [];
      const lower: string[] = [];
      for (let p = 0; p < periods.length; p++) {
        const denom = denomOf(p);
        const from = focusIndex >= 0 ? 0 : baseline[p] / denom;
        const to = from + values[p * S + s] / denom;
        upper.push(`${xOf(p)},${plotHeight - to * plotHeight}`);
        lower.push(`${xOf(p)},${plotHeight - from * plotHeight}`);
        baseline[p] += values[p * S + s];
      }
      areas.push(`M${upper.join("L")}L${lower.reverse().join("L")}Z`);
    }
  } else {
    for (let p = 0; p < periods.length; p++) {
      const denom = denomOf(p);
      let acc = 0;
      for (const s of drawn) {
        const v = values[p * S + s] / denom;
        const from = focusIndex >= 0 ? 0 : acc;
        bars.push({ p, s, y: plotHeight - (from + v) * plotHeight, h: v * plotHeight });
        acc += v;
      }
    }
  }

  const barWidth = Math.max(1, Math.min(28, (width / periods.length) * 0.82));
  const labelEvery = Math.max(1, Math.ceil(periods.length / Math.max(2, Math.floor(width / 68))));

  const hoverRows = (p: number) =>
    series
      .map((serie, s) => ({ label: serie.label, color: serie.color, raw: values[p * S + s] }))
      .filter((r) => r.raw > 0)
      .sort((a, b) => b.raw - a.raw)
      .map((r) => ({
        label: r.label,
        color: r.color,
        value:
          mode === "expand"
            ? `${((r.raw / Math.max(1, totals[p])) * 100).toFixed(1)}%`
            : format(r.raw),
      }));

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="기간별 그래프" className="block">
        {(mode === "expand" ? [0.25, 0.5, 0.75] : [0.25, 0.5, 0.75, 1]).map((t) => (
          <line
            key={t}
            x1={0}
            x2={width}
            y1={plotHeight - plotHeight * t}
            y2={plotHeight - plotHeight * t}
            stroke="var(--c-grid)"
            strokeWidth={1}
          />
        ))}

        {shape === "area"
          ? areas.map((d, i) => (
              // A 2px surface-coloured stroke is the gap between stacked fills —
              // never a border drawn around the mark.
              <path
                key={series[drawn[i]].key}
                d={d}
                fill={series[drawn[i]].color}
                stroke="var(--c-paper)"
                strokeWidth={focusIndex >= 0 ? 0 : 2}
                strokeLinejoin="round"
              />
            ))
          : bars.map((bar, i) => (
              <rect
                key={i}
                x={xOf(bar.p) - barWidth / 2}
                y={bar.y}
                width={barWidth}
                height={Math.max(bar.h, bar.h > 0 ? 0.8 : 0)}
                fill={series[bar.s].color}
              />
            ))}

        {periods.map((period, p) => (
          <rect
            key={period.key}
            x={xOf(p) - stepX / 2}
            y={0}
            width={Math.max(stepX, 2)}
            height={plotHeight}
            fill="transparent"
            onMouseEnter={(e) => {
              const box = ref.current?.getBoundingClientRect();
              if (box === undefined) return;
              show(
                e.clientX - box.left,
                e.clientY - box.top,
                <TipRows
                  heading={`${period.label} · ${format(totals[p])}`}
                  rows={hoverRows(p)}
                />,
              );
            }}
            onMouseLeave={hide}
          />
        ))}

        <line
          x1={0}
          x2={width}
          y1={plotHeight}
          y2={plotHeight}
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
