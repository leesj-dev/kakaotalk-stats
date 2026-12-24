import { useMemo } from "react";
import { dayIndexToParts, formatDay, weekdayOf, WEEKDAY_LABELS } from "../analysis/dates";
import { ScrollArea } from "../components/ScrollArea";
import { sequentialColor } from "./palette";
import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface CalendarHeatmapProps {
  /** Contiguous day indices. */
  days: number[];
  counts: Uint32Array;
}

/** Room for the weekday names, which stay put while the weeks scroll. */
const GUTTER = 26;
/** Smaller than this and the days stop being squares one can tell apart. */
const MIN_STEP = 14;
const ROW_LABELS = [0, 2, 4] as const; // 월, 수, 금 only, so labels never collide

/**
 * Daily volume as a grid of weeks, scrolled to the latest when it does not fit.
 *
 * Replaces v1's daily bar chart, which drew one bar per day across three years
 * and was unreadable enough that the only mitigation was a brush starting at
 * the last 25% of the range.
 */
export function CalendarHeatmap({ days, counts }: CalendarHeatmapProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const { weeks, max, full, firstWeekday } = useMemo(() => {
    const firstWeekday = days.length === 0 ? 0 : weekdayOf(days[0]);
    const weeks = Math.ceil((days.length + firstWeekday) / 7);
    // One wild day would push every other one into the palest step, so the ramp
    // tops out at the 98th percentile and anything above it just reads as full.
    const sorted = [...counts].filter((n) => n > 0).sort((a, b) => a - b);
    const max = sorted.at(-1) ?? 0;
    const full = sorted[Math.floor((sorted.length - 1) * 0.98)] ?? 1;
    return { weeks, max, full, firstWeekday };
  }, [days, counts]);

  if (days.length === 0) return null;

  const available = Math.max(120, width - GUTTER);
  const step = Math.max(MIN_STEP, Math.min(20, available / weeks));
  const cell = step - 3;
  const gridW = weeks * step;
  const height = step * 7 + 20;

  // Month boundaries, for the labels along the top.
  const monthTicks: Array<{ x: number; label: string }> = [];
  let lastMonth = -1;
  // Skip months evenly rather than wherever two labels happen to collide.
  const every = [1, 2, 3, 6, 12].find((n) => n * 4.35 * step >= 44) ?? 12;
  for (let i = 0; i < days.length; i++) {
    const { month } = dayIndexToParts(days[i]);
    if (month === lastMonth) continue;
    lastMonth = month;
    if ((month - 1) % every !== 0) continue;
    const column = Math.floor((i + firstWeekday) / 7);
    const x = column * step;
    // The first month can be a few days long.
    if (monthTicks.length > 0 && x - monthTicks[monthTicks.length - 1].x < 28) continue;
    monthTicks.push({ x, label: month === 1 ? `${dayIndexToParts(days[i]).year}년` : `${month}월` });
  }

  return (
    <div ref={ref} className="relative">
      <div className="flex">
        <svg width={GUTTER} height={height} aria-hidden="true" className="block shrink-0">
          {ROW_LABELS.map((row) => (
            <text key={row} x={0} y={20 + row * step + cell / 2} fontSize={12} fill="var(--c-ink-3)" dominantBaseline="central">
              {WEEKDAY_LABELS[row]}
            </text>
          ))}
        </svg>
        <ScrollArea className="flex-1" endOf={gridW}>
        <svg
          width={gridW}
          height={height}
          role="img"
          aria-label={`일별 대화량 달력. 최대 ${max}개.`}
          className="block"
        >
          {monthTicks.map((tick) => (
            <text
              key={tick.x}
              x={tick.x}
              y={11}
              fontSize={12}
              fill="var(--c-ink-3)"
              className="tnum"
            >
              {tick.label}
            </text>
          ))}

          {days.map((day, i) => {
            const slot = i + firstWeekday;
            const column = Math.floor(slot / 7);
            const row = slot % 7;
            const value = counts[i];
            return (
              <rect
                key={day}
                x={column * step}
                y={20 + row * step}
                width={cell}
                height={cell}
                rx={3}
                fill={value === 0 ? "var(--c-seq-0)" : sequentialColor(Math.min(1, value / full))}
                onMouseEnter={(e) => {
                  const box = ref.current?.getBoundingClientRect();
                  if (box === undefined) return;
                  show(
                    e.clientX - box.left,
                    e.clientY - box.top,
                    <TipRows
                      heading={formatDay(day)}
                      rows={[{ label: "대화", value: `${value.toLocaleString("ko-KR")}개` }]}
                    />,
                  );
                }}
                onMouseLeave={hide}
              />
            );
          })}
        </svg>
        </ScrollArea>
      </div>

      <div className="mt-3 flex items-center justify-end gap-1 text-[0.8125rem] text-ink-3">
        <span className="mr-1">적음</span>
        {[0, 2, 4, 6, 7].map((level) => (
          <span key={level} aria-hidden="true" className="size-3 rounded-[3px]" style={{ background: `var(--c-seq-${level})` }} />
        ))}
        <span className="ml-1">많음</span>
      </div>

      <Tooltip tip={tip} width={width} />
    </div>
  );
}
