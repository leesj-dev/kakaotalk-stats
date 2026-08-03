import { useMemo } from "react";
import { dayIndexToParts, formatDay, weekdayOf, WEEKDAY_LABELS } from "../analysis/dates";
import { sequentialColor } from "./palette";
import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface CalendarHeatmapProps {
  /** Contiguous day indices. */
  days: number[];
  counts: Uint32Array;
}

const ROW_LABELS = [0, 2, 4] as const; // 월 · 수 · 금 only, so labels never collide

/**
 * A year of daily volume as a grid of weeks.
 *
 * Replaces v1's daily bar chart, which drew one bar per day across three years
 * and was unreadable enough that the only mitigation was a brush starting at
 * the last 25% of the range.
 */
export function CalendarHeatmap({ days, counts }: CalendarHeatmapProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const { weeks, max, firstWeekday } = useMemo(() => {
    const firstWeekday = days.length === 0 ? 0 : weekdayOf(days[0]);
    const weeks = Math.ceil((days.length + firstWeekday) / 7);
    let max = 0;
    for (let i = 0; i < counts.length; i++) if (counts[i] > max) max = counts[i];
    return { weeks, max, firstWeekday };
  }, [days, counts]);

  if (days.length === 0) return null;

  const gutter = 26;
  const available = Math.max(120, width - gutter);
  const cell = Math.max(6, Math.min(15, Math.floor(available / weeks) - 2));
  const step = cell + 2;
  const height = step * 7 + 18;

  // Month boundaries, for the labels along the top.
  const monthTicks: Array<{ x: number; label: string }> = [];
  let lastMonth = -1;
  for (let i = 0; i < days.length; i++) {
    const { month } = dayIndexToParts(days[i]);
    if (month === lastMonth) continue;
    lastMonth = month;
    const column = Math.floor((i + firstWeekday) / 7);
    const x = gutter + column * step;
    if (monthTicks.length > 0 && x - monthTicks[monthTicks.length - 1].x < 26) continue;
    monthTicks.push({ x, label: month === 1 ? `${dayIndexToParts(days[i]).year}` : `${month}월` });
  }

  return (
    <div ref={ref} className="relative">
      <div className="overflow-x-auto">
        <svg
          width={gutter + weeks * step}
          height={height}
          role="img"
          aria-label={`일별 대화량 달력. 최대 ${max}건.`}
          className="block"
        >
          {monthTicks.map((tick) => (
            <text
              key={tick.x}
              x={tick.x}
              y={9}
              fontSize={9}
              fill="var(--c-ink-3)"
              className="tnum"
            >
              {tick.label}
            </text>
          ))}

          {ROW_LABELS.map((row) => (
            <text
              key={row}
              x={0}
              y={18 + row * step + cell * 0.8}
              fontSize={9}
              fill="var(--c-ink-3)"
            >
              {WEEKDAY_LABELS[row]}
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
                x={gutter + column * step}
                y={18 + row * step}
                width={cell}
                height={cell}
                rx={1.5}
                fill={value === 0 ? "var(--c-paper-deep)" : sequentialColor(value / max)}
                onMouseEnter={(e) => {
                  const box = ref.current?.getBoundingClientRect();
                  if (box === undefined) return;
                  show(
                    e.clientX - box.left,
                    e.clientY - box.top,
                    <TipRows
                      heading={formatDay(day)}
                      rows={[{ label: "대화", value: `${value.toLocaleString("ko-KR")}건` }]}
                    />,
                  );
                }}
                onMouseLeave={hide}
              />
            );
          })}
        </svg>
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 text-[0.68rem] text-ink-3">
        <span>적음</span>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((step) => (
          <span
            key={step}
            aria-hidden="true"
            className="size-2.5 rounded-[1.5px]"
            style={{ background: `var(--c-seq-${step})` }}
          />
        ))}
        <span>많음 (최대 {max.toLocaleString("ko-KR")}건)</span>
      </div>

      <Tooltip tip={tip} width={width} />
    </div>
  );
}
