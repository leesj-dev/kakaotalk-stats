import type { ReactNode } from "react";

export interface RankedBarDatum {
  key: string;
  label: string;
  value: number;
  /** Identity colour. Omit for a single-series chart — every bar gets slot 1. */
  color?: string;
  /** Secondary line under the label. */
  sub?: string;
}

export interface RankedBarsProps {
  data: RankedBarDatum[];
  format: (value: number) => string;
  /** Shared ceiling, so several small-multiple charts stay comparable. */
  max?: number;
  labelWidth?: string;
  highlight?: string | null;
}

/**
 * Horizontal bars with the value direct-labelled at the end of each row.
 *
 * Built from block elements rather than SVG so the labels are real text —
 * selectable, wrappable, and correct at any zoom. Four of the eight light-mode
 * series colours sit under 3:1 on paper, and the direct labels are what makes
 * that legal.
 */
export function RankedBars({
  data,
  format,
  max,
  labelWidth = "minmax(4.5rem, 8rem)",
  highlight = null,
}: RankedBarsProps) {
  const ceiling = max ?? Math.max(1, ...data.map((d) => d.value));

  return (
    <ul className="space-y-2.5">
      {data.map((d) => {
        const dim = highlight !== null && highlight !== d.key;
        return (
          <li
            key={d.key}
            className="grid items-center gap-3 transition-opacity"
            style={{
              gridTemplateColumns: `${labelWidth} 1fr auto`,
              opacity: dim ? 0.35 : 1,
            }}
          >
            <div className="min-w-0">
              <p className="truncate text-[0.82rem] font-medium">{d.label}</p>
              {d.sub !== undefined && (
                <p className="truncate text-[0.68rem] text-ink-3">{d.sub}</p>
              )}
            </div>

            <div className="h-3 min-w-0">
              <div
                className="h-full rounded-r-[4px] transition-[width] duration-500"
                style={{
                  width: `${Math.max(0.4, (d.value / ceiling) * 100)}%`,
                  background: d.color ?? "var(--c-s1)",
                }}
              />
            </div>

            <span className="tabular-nums text-[0.78rem] text-ink-2">{format(d.value)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Typographic word ranking — the readable replacement for a word cloud. */
export function WordRanking({
  words,
  color,
  format,
}: {
  words: Array<{ word: string; count: number; weight: number }>;
  color?: string;
  format?: (count: number) => ReactNode;
}) {
  return (
    <ul className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
      {words.map((w) => (
        <li key={w.word} className="group flex items-baseline gap-1.5">
          <span
            className="font-bold leading-none tracking-[-0.02em]"
            style={{
              // Size and weight carry the magnitude; a word cloud's random
              // rotation and packing carry nothing.
              fontSize: `${(0.9 + w.weight * 1.5).toFixed(2)}rem`,
              color: color ?? "var(--c-ink)",
            }}
          >
            {w.word}
          </span>
          <span className="text-[0.65rem] tabular-nums text-ink-3">
            {format?.(w.count) ?? w.count}
          </span>
        </li>
      ))}
    </ul>
  );
}
