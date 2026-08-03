import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";
import type { ReactNode } from "react";

export interface Column {
  key: string;
  label: string;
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
  /** Emphasise one column and recede the rest. */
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
  color = "var(--c-s1)",
  highlightKey = null,
  labelFor,
}: ColumnChartProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const padLeft = 4;
  const padBottom = 22;
  const plotHeight = height - padBottom;
  const max = Math.max(1, ...data.map((d) => d.value), reference?.value ?? 0);
  const innerWidth = Math.max(0, width - padLeft);
  const slot = data.length === 0 ? 0 : innerWidth / data.length;
  const barWidth = Math.max(4, slot - 6);

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="막대 그래프" className="block">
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
              stroke="var(--c-accent)"
              strokeWidth={1}
            />
            {/* Backed with the surface colour so the label stays legible where
                it crosses a bar, rather than sitting on top of one. */}
            <rect
              x={padLeft + 1}
              y={plotHeight - (reference.value / max) * plotHeight - 14}
              width={reference.label.length * 9 + 8}
              height={13}
              fill="var(--c-paper)"
            />
            <text
              x={padLeft + 5}
              y={plotHeight - (reference.value / max) * plotHeight - 4}
              fontSize={9}
              fill="var(--c-accent)"
            >
              {reference.label}
            </text>
          </>
        )}

        {data.map((d, i) => {
          const barHeight = (d.value / max) * plotHeight;
          const x = padLeft + i * slot + (slot - barWidth) / 2;
          const dim = highlightKey !== null && highlightKey !== d.key;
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
                      rows={[{ label: "값", value: format(d.value) }, ...(d.detail ?? [])]}
                    />,
                  );
                }}
                onMouseLeave={hide}
              />
              <rect
                x={x}
                y={plotHeight - barHeight}
                width={barWidth}
                height={Math.max(1, barHeight)}
                rx={Math.min(4, barWidth / 2)}
                fill={color}
                opacity={dim ? 0.3 : 1}
                className="pointer-events-none"
              />
              <text
                x={padLeft + i * slot + slot / 2}
                y={height - 7}
                fontSize={10}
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

/** A number with a caption, for the small stat rows beside a chart. */
export function StatLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-rule py-2 last:border-0">
      <span className="text-[0.78rem] text-ink-2">{label}</span>
      <span className="text-[0.85rem] font-semibold">{value}</span>
    </div>
  );
}
