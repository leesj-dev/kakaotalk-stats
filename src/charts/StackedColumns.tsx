import { useMemo, useState } from "react";
import { formatCount, formatPercent } from "../format";
import { niceTicks, type AxisTick } from "./scale";
import { TimeAxis } from "./TimeAxis";
import { TipRows, Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

interface StackedColumnsProps {
  periods: Array<{ key: number; label: string }>;
  ticksFor: (room: number) => AxisTick[];
  series: Array<{ key: string; label: string; color: string }>;
  /** period × series, row-major. */
  values: Uint32Array;
  /** `expand` normalises each column to 100%: share, not volume. */
  mode: "count" | "expand";
  /**
   * Draw one series alone, sitting on the axis. In a stack only the bottom
   * band has a flat base, so nobody else's shape can be read off it.
   */
  focus?: string | null;
  height?: number;
  format: (value: number) => string;
}

const PAD_LEFT = 48;
const PAD_TOP = 10;
const PAD_BOTTOM = 28;

/** One column per period, split by person, with the hovered period picked out. */
export function StackedColumns({
  periods,
  ticksFor,
  series,
  values,
  mode,
  focus = null,
  height = 280,
  format,
}: StackedColumnsProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip(ref);
  const [hover, setHover] = useState(-1);

  const S = series.length;
  const P = periods.length;
  const focusIndex = focus === null ? -1 : series.findIndex((s) => s.key === focus);
  const drawn = focusIndex >= 0 ? [focusIndex] : series.map((_, i) => i);

  const totals = useMemo(() => {
    const out = new Float64Array(P);
    for (let p = 0; p < P; p++) for (let s = 0; s < S; s++) out[p] += values[p * S + s];
    return out;
  }, [P, S, values]);

  if (P === 0 || width === 0) return <div ref={ref} style={{ height }} />;

  const share = (p: number, s: number) => (totals[p] === 0 ? 0 : values[p * S + s] / totals[p]);
  const valueOf = (p: number, s: number) => (mode === "expand" ? share(p, s) : values[p * S + s]);

  let peak = 0;
  for (let p = 0; p < P; p++) peak = Math.max(peak, focusIndex >= 0 ? valueOf(p, focusIndex) : totals[p]);
  const ticks = mode === "expand" ? [0, 0.25, 0.5, 0.75, 1] : niceTicks(peak, 4, 1);
  const top = ticks[ticks.length - 1];

  const plotW = width - PAD_LEFT;
  const plotH = height - PAD_TOP - PAD_BOTTOM;
  const slot = plotW / P;
  const barW = Math.max(2, Math.min(32, slot * 0.7));
  const gap = barW < 6 ? 1 : 2;
  const yOf = (v: number) => PAD_TOP + plotH - (v / top) * plotH;

  const point = (e: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (box === undefined) return;
    const p = Math.min(P - 1, Math.max(0, Math.floor((e.clientX - box.left - PAD_LEFT) / slot)));
    setHover(p);
    show(
      e,
      <TipRows
        heading={`${periods[p].label}, ${format(totals[p])}`}
        rows={series
          .map((serie, s) => ({ label: serie.label, color: serie.color, raw: values[p * S + s], share: share(p, s) }))
          .filter((r) => r.raw > 0)
          .sort((a, b) => b.raw - a.raw)
          .map((r) => ({
            label: r.label,
            color: r.color,
            value: mode === "expand" ? formatPercent(r.share, 1) : format(r.raw),
          }))}
      />,
      PAD_LEFT + (p + 0.5) * slot,
    );
  };
  const leave = () => {
    setHover(-1);
    hide();
  };

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="기간별 막대 그래프" className="block">
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD_LEFT}
              x2={width}
              y1={yOf(t)}
              y2={yOf(t)}
              stroke={t === 0 ? "var(--c-axis)" : "var(--c-grid)"}
            />
            <text
              x={PAD_LEFT - 10}
              y={yOf(t)}
              fontSize={13}
              fill="var(--c-ink-3)"
              textAnchor="end"
              dominantBaseline="middle"
              className="tnum"
            >
              {mode === "expand" ? `${t * 100}%` : formatCount(t)}
            </text>
          </g>
        ))}

        {periods.map((period, p) => {
          const x = PAD_LEFT + p * slot + (slot - barW) / 2;
          const segments = drawn.filter((s) => valueOf(p, s) > 0);
          let base = yOf(0);
          return (
            <g
              key={period.key}
              opacity={hover >= 0 && hover !== p ? 0.35 : 1}
              className="transition-opacity duration-150"
            >
              {segments.map((s, i) => {
                const h = (valueOf(p, s) / top) * plotH;
                const y = base - h;
                base = y;
                const last = i === segments.length - 1;
                // The gap comes out of the segment itself, so the column keeps its height.
                const cut = last || h <= gap + 1 ? 0 : gap;
                const r = last ? Math.min(5, barW / 2, h) : 0;
                return (
                  <path
                    key={series[s].key}
                    d={`M${x},${y + h}V${y + cut + r}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}V${y + h}Z`}
                    fill={series[s].color}
                  />
                );
              })}
            </g>
          );
        })}

        <TimeAxis ticks={ticksFor(plotW)} xOf={(at) => PAD_LEFT + at * plotW + slot / 2} y={height - 6} right={width} />
        <rect
          x={PAD_LEFT}
          y={0}
          width={plotW}
          height={height - PAD_BOTTOM}
          fill="transparent"
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={leave}
        />
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
