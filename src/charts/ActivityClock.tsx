import { useMemo } from "react";
import { sum } from "../analysis";
import { formatCount, formatPercent } from "../format";
import { TipRows, Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

interface ActivityClockProps {
  /** 24 values, index = hour of day. */
  byHour: Uint32Array;
  /** For the tooltip: [hour * speakers + s]. */
  bySpeaker: Uint32Array;
  speakers: Array<{ label: string; color: string }>;
}

const TAU = Math.PI * 2;

/**
 * The 24 hours as a ring.
 *
 * A day is a cycle, and a bar chart cut at midnight hides the fact that 23시 and
 * 0시 are neighbours — which for a chat log is precisely where the interesting
 * part is.
 */
export function ActivityClock({ byHour, bySpeaker, speakers }: ActivityClockProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip(ref);

  const max = useMemo(() => Math.max(1, ...byHour), [byHour]);
  const total = useMemo(() => sum(byHour), [byHour]);

  const size = Math.max(220, Math.min(360, width));
  const cx = size / 2;
  const cy = size / 2;
  const inner = size * 0.22;
  const outer = size * 0.44;

  const wedge = (hour: number, value: number) => {
    const a0 = (hour / 24) * TAU - Math.PI / 2 + 0.012;
    const a1 = ((hour + 1) / 24) * TAU - Math.PI / 2 - 0.012;
    const r = inner + (outer - inner) * (value / max);
    const p = (angle: number, radius: number) => [
      cx + Math.cos(angle) * radius,
      cy + Math.sin(angle) * radius,
    ];
    const [x0, y0] = p(a0, inner);
    const [x1, y1] = p(a1, inner);
    const [x2, y2] = p(a1, r);
    const [x3, y3] = p(a0, r);
    return `M${x0} ${y0}A${inner} ${inner} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 0 0 ${x3} ${y3}Z`;
  };

  return (
    <div ref={ref} className="relative flex justify-center">
      <svg
        width={size}
        height={size}
        role="img"
        aria-label="시간대별 대화량 24시간 시계"
        className="block overflow-visible"
      >
        <circle cx={cx} cy={cy} r={outer} fill="none" stroke="var(--c-grid)" strokeWidth={1} />
        <circle cx={cx} cy={cy} r={inner} fill="none" stroke="var(--c-grid)" strokeWidth={1} />

        {[...byHour].map((value, hour) => (
          <path
            key={hour}
            d={wedge(hour, value)}
            fill="var(--c-ink)"
            fillOpacity={0.25 + 0.75 * (value / max)}
            onMouseEnter={(e) => {
              const rows = speakers
                .map(({ label, color }, s) => ({ label, color, raw: bySpeaker[hour * speakers.length + s] }))
                .filter((r) => r.raw > 0)
                .sort((a, b) => b.raw - a.raw)
                .map(({ raw, ...row }) => ({ ...row, value: `${formatCount(raw)}개` }));
              show(
                e,
                <TipRows
                  heading={`${hour}시`}
                  rows={[
                    {
                      label: "합계",
                      value: `${formatCount(value)}개 (${formatPercent(value / total, 1)})`,
                    },
                    ...rows,
                  ]}
                />,
              );
            }}
            onMouseLeave={hide}
          />
        ))}

        {[0, 6, 12, 18].map((hour) => {
          const angle = (hour / 24) * TAU - Math.PI / 2 + TAU / 48;
          const r = outer + 14;
          return (
            <text
              key={hour}
              x={cx + Math.cos(angle) * r}
              y={cy + Math.sin(angle) * r}
              fontSize={12}
              fill="var(--c-ink-3)"
              textAnchor="middle"
              dominantBaseline="middle"
              className="tnum"
            >
              {hour}시
            </text>
          );
        })}

        <text
          x={cx}
          y={cy - 4}
          fontSize={size * 0.085}
          fontWeight={800}
          fill="var(--c-ink)"
          textAnchor="middle"
          letterSpacing="-0.03em"
        >
          {[...byHour].indexOf(max)}시
        </text>
        <text
          x={cx}
          y={cy + size * 0.058}
          fontSize={12}
          fill="var(--c-ink-3)"
          textAnchor="middle"
        >
          최다
        </text>
      </svg>

      <Tooltip tip={tip} width={width} />
    </div>
  );
}
