import type { AxisTick } from "./scale";

/** Month and year names under a time chart, kept inside the plot. */
export function TimeAxis({
  ticks,
  xOf,
  y,
  right,
}: {
  ticks: AxisTick[];
  xOf: (at: number) => number;
  y: number;
  right: number;
}) {
  return (
    <>
      {ticks.map((t) => {
        const x = xOf(t.at);
        const half = t.label.length * 5;
        return (
          <text
            key={t.at}
            x={x}
            y={y}
            fontSize={13}
            fill="var(--c-ink-3)"
            textAnchor={x - half < 0 ? "start" : x + half > right ? "end" : "middle"}
            className="tnum pointer-events-none"
          >
            {t.label}
          </text>
        );
      })}
    </>
  );
}
