import { DIST_BINS, formatDuration, replyAxis } from "../analysis";
import { useMeasure } from "./useMeasure";

export interface RidgeDatum {
  key: string;
  label: string;
  color: string;
  density: Float64Array;
  count: number;
}

const CANDIDATE_TICKS = [10_000, 60_000, 600_000, 3_600_000];

export function RidgeLine({
  data,
  capMs,
  resolutionMs,
}: {
  data: RidgeDatum[];
  capMs: number;
  resolutionMs: number;
}) {
  const [ref, width] = useMeasure<HTMLDivElement>();

  const axis = replyAxis(resolutionMs, capMs);
  const labelW = 92;
  const padRight = 10;
  const trackW = Math.max(60, width - labelW - padRight);
  const rowH = 40;
  const ridgeH = 52;
  const height = data.length * rowH + 26;

  const xOfBin = (bin: number) => labelW + (bin / (DIST_BINS - 1)) * trackW;
  const xOfMs = (ms: number) => labelW + axis.to(ms) * trackW;
  const peak = Math.max(0.02, ...data.flatMap((d) => [...d.density]));

  const ticks = CANDIDATE_TICKS.filter((ms) => ms >= resolutionMs && ms <= capMs);

  return (
    <div ref={ref} className="relative">
      <svg
        width="100%"
        height={height}
        role="img"
        aria-label="사람별 답장 시간 분포"
        className="block"
      >
        <text x={labelW} y={height - 6} fontSize={9.5} fill="var(--c-ink-3)" textAnchor="start">
          즉시
        </text>
        {ticks.map((ms) => (
          <g key={ms}>
            <line
              x1={xOfMs(ms)}
              x2={xOfMs(ms)}
              y1={0}
              y2={data.length * rowH}
              stroke="var(--c-grid)"
              strokeWidth={1}
            />
            <text
              x={xOfMs(ms)}
              y={height - 6}
              fontSize={9.5}
              fill="var(--c-ink-3)"
              textAnchor="middle"
            >
              {formatDuration(ms)}
            </text>
          </g>
        ))}

        {/* Drawn bottom-up so an upper ridge overlaps the one below it. */}
        {[...data].reverse().map((d, reversed) => {
          const i = data.length - 1 - reversed;
          const base = i * rowH + rowH - 4;
          const points: string[] = [];
          for (let b = 0; b < DIST_BINS; b++) {
            points.push(`${xOfBin(b)},${base - (d.density[b] / peak) * ridgeH}`);
          }
          return (
            <g key={d.key}>
              <path
                d={`M${labelW},${base}L${points.join("L")}L${labelW + trackW},${base}Z`}
                fill={d.color}
                fillOpacity={0.28}
                stroke={d.color}
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
              <text
                x={0}
                y={base - 6}
                fontSize={11.5}
                fill="var(--c-ink)"
                className="pointer-events-none"
              >
                {d.label.length > 7 ? `${d.label.slice(0, 6)}…` : d.label}
              </text>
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
    </div>
  );
}
