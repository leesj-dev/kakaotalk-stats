import { useId, useState } from "react";
import { monotonePath, niceTicks, type AxisTick } from "./scale";
import { TimeAxis } from "./TimeAxis";
import { TipRows, Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

interface TrendSeries {
  key: string;
  label: string;
  color: string;
  /** Aligned with `periods`; NaN means "not enough data", and breaks the line. */
  values: number[];
}

export interface TrendLinesProps {
  periods: Array<{ key: number; label: string }>;
  ticksFor: (room: number) => AxisTick[];
  series: TrendSeries[];
  format: (value: number) => string;
  /** Shorter form for the axis, where a full "20분 30초" would not fit. */
  formatTick?: (value: number) => string;
  /** Log axis is the right default for reply times; linear starts at zero. */
  scale?: "log" | "linear";
  /** Brings one series forward and lets the rest recede. */
  focus?: string | null;
  /** Tooltip order: the smallest first suits a time, the largest a share. */
  ascending?: boolean;
  height?: number;
}

const PAD_TOP = 12;
const PAD_BOTTOM = 28;
/** Names go at the line ends only where there is room for them. */
const LABEL_FROM = 560;
const LABEL_GAP = 18;

/**
 * Several series over time on ONE value axis.
 *
 * Gaps are drawn as gaps: a period with too few observations is NaN and the
 * line breaks rather than interpolating across it, so the chart never implies a
 * measurement that was not made.
 */
export function TrendLines({
  periods,
  ticksFor,
  series,
  format,
  formatTick,
  scale = "linear",
  focus = null,
  ascending = false,
  height = 280,
}: TrendLinesProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip(ref);
  const [hover, setHover] = useState(-1);
  const gradient = useId();

  const P = periods.length;
  if (P === 0 || width === 0) return <div ref={ref} style={{ height }} />;

  const finite = series.flatMap((s) => s.values.filter(Number.isFinite));
  const peak = Math.max(0, ...finite);
  const lo = Math.max(1, Math.min(peak, ...finite));
  const hi = Math.max(peak, lo * 1.5);
  const linearTicks = niceTicks(peak, 4, finite.every(Number.isInteger) ? 1 : 0);
  const ticks = scale === "log" ? [lo, Math.sqrt(lo * hi), hi] : linearTicks;

  const tickLabels = ticks.map(formatTick ?? format);
  const padLeft =
    16 + Math.max(...tickLabels.map((t) => [...t].reduce((w, c) => w + (/[가-힣]/.test(c) ? 12.5 : 7.5), 0)));

  const labelled = width >= LABEL_FROM && series.length <= 6;
  const padRight = labelled ? 30 + 13 * Math.min(6, Math.max(...series.map((s) => s.label.length))) : 6;
  const plotW = width - padLeft - padRight;
  const plotH = height - PAD_TOP - PAD_BOTTOM;
  const slot = plotW / P;

  const xOf = (p: number) => padLeft + (p + 0.5) * slot;
  const yOf = (v: number) => {
    const t =
      scale === "log" ? Math.log(Math.max(v, lo) / lo) / Math.log(hi / lo) : v / linearTicks[linearTicks.length - 1];
    return PAD_TOP + plotH - t * plotH;
  };

  const alone = series.length === 1 ? series[0].key : focus;
  const faded = (key: string) => alone !== null && alone !== key;

  // Names sit level with the end of their line, nudged apart where they collide.
  const ends = series
    .map((s) => ({ s, y: yOf(s.values[s.values.findLastIndex(Number.isFinite)]) }))
    .filter((e) => Number.isFinite(e.y))
    .sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => {
    if (i > 0) e.y = Math.max(e.y, ends[i - 1].y + LABEL_GAP);
  });
  for (let i = ends.length - 1, floor = PAD_TOP + plotH; i >= 0; i--, floor -= LABEL_GAP)
    ends[i].y = Math.min(ends[i].y, floor);

  const point = (e: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (box === undefined) return;
    const p = Math.min(P - 1, Math.max(0, Math.floor((e.clientX - box.left - padLeft) / slot)));
    setHover(p);
    const rows = series
      .filter((s) => Number.isFinite(s.values[p]))
      .sort((a, b) => (ascending ? 1 : -1) * (a.values[p] - b.values[p]))
      .map((s) => ({ label: s.label, color: s.color, value: format(s.values[p]) }));
    show(
      e,
      <TipRows heading={periods[p].label} rows={rows.length > 0 ? rows : [{ label: "자료 부족", value: "" }]} />,
      xOf(p),
    );
  };
  const leave = () => {
    setHover(-1);
    hide();
  };

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="기간별 선 그래프" className="block">
        {ticks.map((t, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              x2={padLeft + plotW}
              y1={yOf(t)}
              y2={yOf(t)}
              stroke={i === 0 ? "var(--c-axis)" : "var(--c-grid)"}
            />
            <text
              x={padLeft - 10}
              y={yOf(t)}
              fontSize={13}
              fill="var(--c-ink-3)"
              textAnchor="end"
              dominantBaseline="middle"
              className="tnum"
            >
              {tickLabels[i]}
            </text>
          </g>
        ))}

        {hover >= 0 && (
          <line x1={xOf(hover)} x2={xOf(hover)} y1={PAD_TOP} y2={PAD_TOP + plotH} stroke="var(--c-rule-strong)" />
        )}

        {[...series]
          .sort((a, b) => Number(a.key === alone) - Number(b.key === alone))
          .map((s) => {
            // One path per unbroken run of finite values.
            const runs: Array<Array<[number, number]>> = [];
            s.values.forEach((v, p) => {
              if (!Number.isFinite(v)) return;
              if (p === 0 || !Number.isFinite(s.values[p - 1])) runs.push([]);
              runs[runs.length - 1].push([xOf(p), yOf(v)]);
            });
            return (
              <g key={s.key} opacity={faded(s.key) ? 0.2 : 1} className="transition-opacity duration-150">
                {alone === s.key && (
                  <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor={s.color} stopOpacity={0.28} />
                    <stop offset="1" stopColor={s.color} stopOpacity={0} />
                  </linearGradient>
                )}
                {runs.map((points) =>
                  points.length === 1 ? (
                    <circle key={points[0][0]} cx={points[0][0]} cy={points[0][1]} r={3} fill={s.color} />
                  ) : (
                    <g key={points[0][0]}>
                      {alone === s.key && (
                        <path
                          d={`${monotonePath(points)}V${PAD_TOP + plotH}H${points[0][0]}Z`}
                          fill={`url(#${gradient})`}
                        />
                      )}
                      <path
                        d={monotonePath(points)}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  ),
                )}
                {hover >= 0 && Number.isFinite(s.values[hover]) && (
                  <circle
                    cx={xOf(hover)}
                    cy={yOf(s.values[hover])}
                    r={5}
                    fill={s.color}
                    stroke="var(--c-paper)"
                    strokeWidth={2}
                  />
                )}
              </g>
            );
          })}

        {labelled &&
          ends.map(({ s, y }) => (
            <text
              key={s.key}
              x={padLeft + plotW + 8}
              y={y}
              fontSize={13}
              fontWeight={600}
              fill="var(--c-ink)"
              opacity={faded(s.key) ? 0.35 : 1}
              dominantBaseline="middle"
            >
              <tspan fill={s.color}>●</tspan> {s.label.length > 5 ? `${s.label.slice(0, 5)}…` : s.label}
            </text>
          ))}

        <TimeAxis ticks={ticksFor(plotW)} xOf={(at) => padLeft + at * plotW + slot / 2} y={height - 6} right={width} />
        <rect
          x={padLeft}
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
