import { useMeasure } from "./useMeasure";

export interface RadarAxis {
  key: string;
  label: string;
  /** Rendered value for the tooltip/table, per series. */
  format: (raw: number) => string;
}

export interface RadarSeries {
  key: string;
  label: string;
  color: string;
  /** 0–1 per axis, already normalised. */
  values: number[];
  raw: number[];
}

/**
 * Normalised comparison across a handful of measures.
 *
 * The axes carry each room's value scaled against the highest room on that
 * measure, not its *rank*. v1 plotted ranks, which threw away every difference
 * in magnitude — two rooms 40× apart looked one step apart — and its
 * 답장속도 axis ranked slowest-first on a scale labelled "speed".
 */
export function Radar({ axes, series }: { axes: RadarAxis[]; series: RadarSeries[] }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const size = Math.max(240, Math.min(420, width));
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.34;
  const n = axes.length;

  const point = (axis: number, value: number) => {
    const angle = (axis / n) * Math.PI * 2 - Math.PI / 2;
    const r = radius * Math.max(0.04, value);
    return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r] as const;
  };

  if (width === 0) return <div ref={ref} className="h-[300px]" />;

  return (
    <div ref={ref} className="flex justify-center">
      <svg
        width={size}
        height={size}
        role="img"
        aria-label="채팅방 비교"
        className="block overflow-visible"
      >
        {[0.25, 0.5, 0.75, 1].map((ring) => (
          <polygon
            key={ring}
            points={axes.map((_, i) => point(i, ring).join(",")).join(" ")}
            fill="none"
            stroke="var(--c-grid)"
            strokeWidth={1}
          />
        ))}

        {axes.map((_, i) => {
          const [x, y] = point(i, 1);
          return (
            <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="var(--c-grid)" strokeWidth={1} />
          );
        })}

        {series.map((s) => (
          <polygon
            key={s.key}
            points={s.values.map((v, i) => point(i, v).join(",")).join(" ")}
            fill={s.color}
            fillOpacity={0.14}
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}

        {series.map((s) =>
          s.values.map((v, i) => {
            const [x, y] = point(i, v);
            return (
              <circle
                key={`${s.key}-${i}`}
                cx={x}
                cy={y}
                r={3.5}
                fill={s.color}
                stroke="var(--c-paper)"
                strokeWidth={1.5}
              />
            );
          }),
        )}

        {axes.map((axis, i) => {
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          const r = radius + 20;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const anchor = Math.abs(Math.cos(angle)) < 0.3 ? "middle" : Math.cos(angle) > 0 ? "start" : "end";
          return (
            <text
              key={axis.key}
              x={x}
              y={y}
              fontSize={11}
              fill="var(--c-ink-2)"
              textAnchor={anchor}
              dominantBaseline="middle"
            >
              {axis.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
