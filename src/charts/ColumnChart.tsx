import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface Column {
  key: string;
  label: string;
  /** NaN where there was too little to measure: no bar, and the tooltip says so. */
  value: number;
  /** Extra rows for the tooltip. */
  detail?: Array<{ label: string; value: string; color?: string }>;
}

export interface ColumnChartProps {
  data: Column[];
  format: (value: number) => string;
  /** Marked with a hairline and labelled — e.g. the overall average. */
  reference?: { value: number; label: string };
  height?: number;
  color?: string;
  /** Sets one column in ink and the rest in grey. */
  highlightKey?: string | null;
  /** Tooltip heading when the axis label is too dense to print. */
  labelFor?: (key: string) => string;
}

/**
 * Vertical bars over a small category axis: weekdays, run lengths, hour buckets.
 *
 * One value axis only. When two measures need showing they get two charts —
 * v1's reply panel put a 0–12 score on the left and a 0–600 count on the right,
 * which invents a correlation the data does not contain.
 */
export function ColumnChart({
  data,
  format,
  reference,
  height = 190,
  color = "var(--c-mark-strong)",
  highlightKey = null,
  labelFor,
}: ColumnChartProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const padLeft = 0;
  const padBottom = 26;
  const plotHeight = height - padBottom;
  const max = Math.max(1, ...data.map((d) => d.value).filter(Number.isFinite), reference?.value ?? 0);
  const innerWidth = Math.max(0, width - padLeft);
  const slot = data.length === 0 ? 0 : innerWidth / data.length;
  const barWidth = Math.max(4, slot - Math.min(6, slot * 0.2));

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="막대 그래프" className="block overflow-visible">
        {/* recessive hairline grid */}
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <line
            key={t}
            x1={padLeft}
            x2={width}
            y1={plotHeight - plotHeight * t}
            y2={plotHeight - plotHeight * t}
            stroke="var(--c-grid)"
            strokeWidth={1}
          />
        ))}

        {reference !== undefined && (
          <>
            <line
              x1={padLeft}
              x2={width}
              y1={plotHeight - (reference.value / max) * plotHeight}
              y2={plotHeight - (reference.value / max) * plotHeight}
              stroke="var(--c-ink)"
              strokeWidth={1}
            />
            {/* Backed with the surface colour so the label stays legible where
                it crosses a bar, rather than sitting on top of one. */}
            <rect
              x={padLeft + 1}
              y={plotHeight - (reference.value / max) * plotHeight - 18}
              width={reference.label.length * 12 + 8}
              height={16}
              fill="var(--c-paper)"
            />
            <text
              x={padLeft + 5}
              y={plotHeight - (reference.value / max) * plotHeight - 4}
              fontSize={12}
              fill="var(--c-ink)"
            >
              {reference.label}
            </text>
          </>
        )}

        {data.map((d, i) => {
          const barHeight = Number.isFinite(d.value) ? (d.value / max) * plotHeight : 0;
          const x = padLeft + i * slot + (slot - barWidth) / 2;
          return (
            <g key={d.key}>
              {/* hit target spans the whole slot so it clears 24px */}
              <rect
                x={padLeft + i * slot}
                y={0}
                width={slot}
                height={plotHeight}
                fill="transparent"
                onMouseEnter={(e) => {
                  const box = ref.current?.getBoundingClientRect();
                  if (box === undefined) return;
                  show(
                    e.clientX - box.left,
                    e.clientY - box.top,
                    <TipRows
                      heading={labelFor?.(d.key) ?? d.label ?? d.key}
                      rows={Number.isFinite(d.value) ? [{ label: "값", value: format(d.value) }, ...(d.detail ?? [])] : [{ label: "자료 부족", value: "" }]}
                    />,
                  );
                }}
                onMouseLeave={hide}
              />
              <rect
                x={x}
                y={plotHeight - barHeight}
                width={barWidth}
                height={Number.isFinite(d.value) ? Math.max(1, barHeight) : 0}
                rx={Math.min(4, barWidth / 2)}
                fill={highlightKey === null ? color : highlightKey === d.key ? "var(--c-ink)" : "var(--c-mark)"}
                className="pointer-events-none"
              />
              <text
                x={padLeft + i * slot + slot / 2}
                y={height - 7}
                fontSize={13}
                fill="var(--c-ink-3)"
                textAnchor="middle"
                className="pointer-events-none"
              >
                {d.label}
              </text>
            </g>
          );
        })}

        <line
          x1={padLeft}
          x2={width}
          y1={plotHeight}
          y2={plotHeight}
          stroke="var(--c-axis)"
          strokeWidth={1}
        />
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
