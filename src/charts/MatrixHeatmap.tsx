import { ScrollArea } from "../components/ScrollArea";
import { formatCount } from "../format";
import { DIVERGING_LEGEND, divergingColor } from "./palette";
import { RING_TOP, ringDiameter } from "./scale";
import { Swatch } from "./Swatch";
import { TipRows, Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

interface MatrixHeatmapProps {
  names: string[];
  /** row-major N×N: how many times the column answered the row. */
  counts: Uint32Array;
  /** row-major N×N observed ÷ expected. */
  ratios: Float64Array;
}

/**
 * Who answers whom, as observed ÷ expected.
 *
 * The neutral midpoint is 1.0 — "exactly as often as their message volumes
 * alone would predict". Warm means more than chance, cool means less. Raw
 * counts would just re-draw the volume ranking in every row and column.
 */
export function MatrixHeatmap({ names, counts, ratios }: MatrixHeatmapProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip(ref);
  const N = names.length;

  const short = (name: string) => (name.length > 4 ? `${name.slice(0, 3)}…` : name);

  const labelW = 14 + 13 * Math.max(2, ...names.map((name) => short(name).length));
  const available = Math.max(80, width - labelW);
  const cell = Math.max(20, Math.floor(Math.min(ringDiameter(width), available) / Math.max(1, N)));
  const height = RING_TOP + N * cell + 4;

  return (
    <div ref={ref} className="relative">
      <ScrollArea>
        <svg
          width={Math.max(width, labelW + N * cell)}
          height={height}
          role="img"
          aria-label="사람 사이 응답 빈도 행렬"
          className="block"
        >
          {names.map((name, j) => (
            <text
              key={`h${j}`}
              x={labelW + j * cell + cell / 2}
              y={RING_TOP - 9}
              fontSize={13}
              fill="var(--c-ink-3)"
              textAnchor="middle"
            >
              {short(name)}
            </text>
          ))}

          {names.map((name, i) => (
            <text
              key={`r${i}`}
              x={labelW - 8}
              y={RING_TOP + i * cell + cell / 2}
              fontSize={13}
              fill="var(--c-ink-2)"
              textAnchor="end"
              dominantBaseline="middle"
            >
              {short(name)}
            </text>
          ))}

          {names.map((rowName, i) =>
            names.map((colName, j) => {
              const ratio = ratios[i * N + j];
              const count = counts[i * N + j];
              const isDiagonal = i === j;
              return (
                <g key={`${i}-${j}`}>
                  <rect
                    x={labelW + j * cell + 1}
                    y={RING_TOP + i * cell + 1}
                    width={cell - 2}
                    height={cell - 2}
                    rx={Math.min(14, cell / 7)}
                    fill={isDiagonal ? "var(--c-paper-deep)" : divergingColor(ratio)}
                    onMouseEnter={(e) => {
                      if (isDiagonal) return;
                      show(
                        e,
                        <TipRows
                          heading={`${rowName} → ${colName}`}
                          rows={[
                            { label: "답한 횟수", value: `${formatCount(count)}번` },
                            {
                              label: "예상 대비",
                              value: Number.isFinite(ratio) ? `${ratio.toFixed(2)}배` : "—",
                            },
                          ]}
                        />,
                      );
                    }}
                    onMouseLeave={hide}
                  />
                  {!isDiagonal && cell >= 34 && Number.isFinite(ratio) && (
                    <text
                      x={labelW + j * cell + cell / 2}
                      y={RING_TOP + i * cell + cell / 2}
                      fontSize={cell >= 72 ? 18 : 13}
                      fontWeight={600}
                      fill={Math.abs(Math.log(ratio)) > 0.3 * Math.log(3) ? "var(--c-paper)" : "var(--c-ink)"}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="tnum pointer-events-none"
                    >
                      {ratio.toFixed(1)}
                    </text>
                  )}
                </g>
              );
            }),
          )}
        </svg>
      </ScrollArea>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-ink-3">
        {DIVERGING_LEGEND.map((entry, i) => (
          <span key={i} className="flex items-center gap-1">
            <Swatch color={entry.color} />
            {entry.label !== "" && <span>{entry.label}</span>}
          </span>
        ))}
        <span className="ml-1">행: 말한 사람, 열: 답한 사람</span>
      </div>

      <Tooltip tip={tip} width={width} />
    </div>
  );
}
