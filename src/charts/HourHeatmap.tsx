import { WEEKDAY_LABELS } from "../analysis";
import { formatCount } from "../format";
import { sequentialColor } from "./palette";
import { TipRows, Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

/** Weekday × hour. One scale for the whole grid, so that any two cells compare. */
export function HourHeatmap({ grid }: { grid: Uint32Array }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip(ref);

  const labelW = 22;
  const cell = Math.max(9, Math.floor((width - labelW - 2) / 24));
  const headerH = 18;
  const height = headerH + 7 * cell + 4;

  let max = 1;
  for (let i = 0; i < grid.length; i++) if (grid[i] > max) max = grid[i];

  return (
    <div ref={ref} className="relative">
      <svg
        width="100%"
        height={height}
        role="img"
        aria-label="요일과 시간대별 대화량"
        className="block"
      >
        {[0, 6, 12, 18, 23].map((hour) => (
          <text
            key={hour}
            x={labelW + hour * cell + cell / 2}
            y={headerH - 5}
            fontSize={12}
            fill="var(--c-ink-3)"
            textAnchor="middle"
            className="tnum"
          >
            {hour}
          </text>
        ))}

        {WEEKDAY_LABELS.map((label, wd) => (
          <text
            key={label}
            x={0}
            y={headerH + wd * cell + cell / 2}
            fontSize={12}
            fill="var(--c-ink-3)"
            dominantBaseline="middle"
          >
            {label}
          </text>
        ))}

        {WEEKDAY_LABELS.map((label, wd) =>
          Array.from({ length: 24 }, (_, hour) => {
            const value = grid[wd * 24 + hour];
            return (
              <rect
                key={`${wd}-${hour}`}
                x={labelW + hour * cell}
                y={headerH + wd * cell}
                width={cell - 1}
                height={cell - 1}
                rx={3}
                fill={value === 0 ? "var(--c-seq-0)" : sequentialColor(value / max)}
                onMouseEnter={(e) => {
                  show(
                    e,
                    <TipRows
                      heading={`${label}요일 ${hour}시`}
                      rows={[{ label: "대화", value: `${formatCount(value)}개` }]}
                    />,
                  );
                }}
                onMouseLeave={hide}
              />
            );
          }),
        )}
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
