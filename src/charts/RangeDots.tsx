import { formatReplyTime, replyAxis } from "../analysis";
import { useMeasure } from "./useMeasure";
import { TipRows, Tooltip } from "./Tooltip";
import { useTooltip } from "./useTooltip";

export interface RangeDatum {
  key: string;
  label: string;
  color: string;
  median: number;
  p25: number;
  p75: number;
  p90: number;
  count: number;
}

export interface RangeDotsProps {
  data: RangeDatum[];
  capMs: number;
  resolutionMs: number;
}

const CANDIDATE_TICKS = [
  { ms: 0, label: "즉시" },
  { ms: 10_000, label: "10초" },
  { ms: 60_000, label: "1분" },
  { ms: 600_000, label: "10분" },
  { ms: 3_600_000, label: "1시간" },
];

/**
 * Median reply time with its interquartile range and the slow tail.
 *
 * Reply times are log-normal, so a linear axis crushes the interesting half of
 * the distribution against the origin. The axis here is log in units of the
 * export's own resolution, which is what lets a txt file — where most gaps are
 * recorded as exactly zero — still place a point instead of piling every
 * person onto the left edge.
 */
export function RangeDots({ data, capMs, resolutionMs }: RangeDotsProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip();

  const axis = replyAxis(resolutionMs, capMs);
  const labelW = 92;
  const padRight = 46;
  const trackW = Math.max(60, width - labelW - padRight);
  const xOf = (ms: number) => labelW + axis.to(ms) * trackW;

  const ticks = CANDIDATE_TICKS.filter((t) => t.ms === 0 || (t.ms >= resolutionMs && t.ms <= capMs));

  const rowH = 32;
  const height = data.length * rowH + 24;

  return (
    <div ref={ref} className="relative">
      <svg width="100%" height={height} role="img" aria-label="사람별 답장 시간" className="block">
        {ticks.map((tick) => (
          <g key={tick.ms}>
            <line
              x1={xOf(tick.ms)}
              x2={xOf(tick.ms)}
              y1={0}
              y2={data.length * rowH}
              stroke="var(--c-grid)"
              strokeWidth={1}
            />
            <text
              x={xOf(tick.ms)}
              y={height - 6}
              fontSize={9.5}
              fill="var(--c-ink-3)"
              textAnchor="middle"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {data.map((d, i) => {
          const y = i * rowH + rowH / 2;
          const hasRange = Number.isFinite(d.p25) && Number.isFinite(d.p75);
          return (
            <g key={d.key}>
              <rect
                x={0}
                y={i * rowH}
                width={Math.max(width, 1)}
                height={rowH}
                fill="transparent"
                onMouseEnter={(e) => {
                  const box = ref.current?.getBoundingClientRect();
                  if (box === undefined) return;
                  show(
                    e.clientX - box.left,
                    e.clientY - box.top,
                    <TipRows
                      heading={d.label}
                      rows={[
                        { label: "중앙값", value: formatReplyTime(d.median, resolutionMs) },
                        { label: "빠른 편 25%", value: formatReplyTime(d.p25, resolutionMs) },
                        { label: "느린 편 25%", value: formatReplyTime(d.p75, resolutionMs) },
                        { label: "가장 느린 10%", value: formatReplyTime(d.p90, resolutionMs) },
                        { label: "답장 수", value: `${d.count.toLocaleString("ko-KR")}건` },
                      ]}
                    />,
                  );
                }}
                onMouseLeave={hide}
              />

              <text
                x={0}
                y={y}
                fontSize={11.5}
                fill="var(--c-ink)"
                dominantBaseline="middle"
                className="pointer-events-none"
              >
                {d.label.length > 7 ? `${d.label.slice(0, 6)}…` : d.label}
              </text>

              {/* The p75→p90 tail, drawn fainter: on a fast chat the quartiles
                  can all sit at the axis floor and the tail is the only thing
                  that still separates people. */}
              {Number.isFinite(d.p90) && hasRange && (
                <line
                  x1={xOf(d.p75)}
                  x2={xOf(d.p90)}
                  y1={y}
                  y2={y}
                  stroke={d.color}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  opacity={0.22}
                  className="pointer-events-none"
                />
              )}
              {hasRange && (
                <line
                  x1={xOf(d.p25)}
                  x2={xOf(d.p75)}
                  y1={y}
                  y2={y}
                  stroke={d.color}
                  strokeWidth={3}
                  strokeLinecap="round"
                  opacity={0.42}
                  className="pointer-events-none"
                />
              )}
              {Number.isFinite(d.median) && (
                <circle
                  cx={xOf(d.median)}
                  cy={y}
                  r={5}
                  fill={d.color}
                  stroke="var(--c-paper)"
                  strokeWidth={2}
                  className="pointer-events-none"
                />
              )}
              {/* Direct label at the far right, clear of every mark — the relief
                  for the sub-3:1 series colours. */}
              {Number.isFinite(d.median) && (
                <text
                  x={labelW + trackW + padRight - 4}
                  y={y}
                  fontSize={10.5}
                  fill="var(--c-ink-2)"
                  dominantBaseline="middle"
                  textAnchor="end"
                  className="tnum pointer-events-none"
                >
                  {formatReplyTime(d.median, resolutionMs)}
                </text>
              )}
            </g>
          );
        })}

        <line
          x1={labelW}
          x2={labelW + trackW}
          y1={data.length * rowH}
          y2={data.length * rowH}
          stroke="var(--c-axis)"
          strokeWidth={1}
        />
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
