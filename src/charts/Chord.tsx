import { useMemo, useState } from "react";
import { chord as chordLayout, ribbon as ribbonGenerator } from "d3-chord";
import { RING_SIDE, RING_TOP, ringDiameter } from "./scale";
import { useMeasure } from "./useMeasure";

export interface ChordProps {
  names: string[];
  colors: string[];
  /** row-major N×N reply counts. */
  counts: Uint32Array;
}

/**
 * The reply flow between people, as a ring.
 *
 * Shown alongside the observed/expected matrix rather than instead of it: the
 * chord reads the *volume* of the traffic at a glance, the matrix carries the
 * corrected number. Capped at eight people, because that is where the
 * categorical palette stops and where ribbons stop being distinguishable.
 */
export function Chord({ names, colors, counts }: ChordProps) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const N = names.length;

  const outer = ringDiameter(width) / 2;
  const size = 2 * (outer + RING_SIDE);
  const height = 2 * (outer + RING_TOP);
  const inner = outer - 11;

  const { groups, ribbons } = useMemo(() => {
    const matrix: number[][] = [];
    for (let i = 0; i < N; i++) {
      const row: number[] = [];
      for (let j = 0; j < N; j++) row.push(counts[i * N + j]);
      matrix.push(row);
    }
    const layout = chordLayout().padAngle(0.04).sortSubgroups((a, b) => b - a);
    const result = layout(matrix);
    return { groups: result.groups, ribbons: [...result] };
  }, [counts, N]);

  const ribbonPath = useMemo(
    () => ribbonGenerator().radius(inner),
    [inner],
  );

  const arcPath = (startAngle: number, endAngle: number) => {
    const p = (angle: number, r: number) => [
      size / 2 + Math.cos(angle - Math.PI / 2) * r,
      height / 2 + Math.sin(angle - Math.PI / 2) * r,
    ];
    const large = endAngle - startAngle > Math.PI ? 1 : 0;
    const [x0, y0] = p(startAngle, inner);
    const [x1, y1] = p(endAngle, inner);
    const [x2, y2] = p(endAngle, outer);
    const [x3, y3] = p(startAngle, outer);
    return `M${x0} ${y0}A${inner} ${inner} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${outer} ${outer} 0 ${large} 0 ${x3} ${y3}Z`;
  };

  if (width === 0) return <div ref={ref} className="h-[300px]" />;

  return (
    <div ref={ref} className="relative flex justify-center">
      <svg
        width={size}
        height={height}
        role="img"
        aria-label="사람 사이 답장 흐름"
        className="block overflow-visible"
        onMouseLeave={() => setActive(null)}
      >
        <g transform={`translate(${size / 2},${height / 2})`}>
          {ribbons.map((r, i) => {
            const involved = active === null || r.source.index === active || r.target.index === active;
            return (
              <path
                key={i}
                // d3's ribbon generator works in its own coordinate space; the
                // group transform above puts the ring at the centre.
                d={ribbonPath(r as never) ?? undefined}
                fill={colors[r.source.index]}
                fillOpacity={involved ? 0.4 : 0.06}
                stroke="var(--c-paper)"
                strokeWidth={1}
                className="transition-opacity"
              />
            );
          })}
        </g>

        {groups.map((g) => (
          <path
            key={g.index}
            d={arcPath(g.startAngle, g.endAngle)}
            fill={colors[g.index]}
            opacity={active === null || active === g.index ? 1 : 0.3}
            onMouseEnter={() => setActive(g.index)}
            className="cursor-default transition-opacity"
          />
        ))}

        {groups.map((g) => {
          const mid = (g.startAngle + g.endAngle) / 2 - Math.PI / 2;
          const r = outer + 14;
          const x = size / 2 + Math.cos(mid) * r;
          const y = height / 2 + Math.sin(mid) * r;
          const flip = Math.cos(mid) < 0;
          return (
            <text
              key={g.index}
              x={x}
              y={y}
              fontSize={13}
              fill="var(--c-ink-2)"
              textAnchor={flip ? "end" : "start"}
              dominantBaseline="middle"
              className="pointer-events-none"
            >
              {names[g.index].length > 6 ? `${names[g.index].slice(0, 5)}…` : names[g.index]}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
