import type { ReactNode } from "react";

interface RankedBarDatum {
  key: string;
  label: string;
  value: number;
  /** Identity colour. Omit for a single-series chart — every bar is neutral. */
  color?: string;
  /** Printed after the value. */
  sub?: string;
}

interface RankedBarsProps {
  data: RankedBarDatum[];
  format: (value: number) => string;
  /** Taller bars, for the one chart a page leads with. */
  large?: boolean;
}

/** Drawn larger than text: at the size of a letter a face is a smudge. */
const EMOJI = /^[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

/** In rem. One emoji can be ten code units long, so its length says nothing. */
const labelWidth = (label: string) => (EMOJI.test(label) ? 1.75 : 0.5 + 0.95 * Math.max(2, label.length));

/**
 * Horizontal bars with the value direct-labelled at the end of each row.
 *
 * Built from block elements rather than SVG so the labels are real text —
 * selectable, wrappable, and correct at any zoom.
 */
export function RankedBars({ data, format, large = false }: RankedBarsProps) {
  const ceiling = Math.max(Number.EPSILON, ...data.map((d) => d.value));
  // Reserved beside every bar alike: letting a long bar shrink to fit its own
  // figure would break the proportions between them.
  const tail = 1 + 0.6 * Math.max(0, ...data.map((d) => `${format(d.value)} ${d.sub ?? ""}`.length));

  // One em per Hangul syllable, up to a width where truncating is the better deal.
  const labels = Math.min(7.5, Math.max(1.75, ...data.map((d) => labelWidth(d.label))));

  return (
    <ul className="space-y-3">
      {data.map((d) => (
        <li
          key={d.key}
          title={d.sub}
          className="grid items-center gap-3"
          style={{ gridTemplateColumns: `${labels}rem minmax(0, 1fr)` }}
        >
          <p
            className={
              EMOJI.test(d.label)
                ? "whitespace-nowrap text-2xl leading-none"
                : "truncate text-[0.9375rem] font-semibold"
            }
          >
            {d.label}
          </p>
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={[
                "min-w-1 shrink-0",
                large ? "h-9 rounded-[4px_18px_18px_18px]" : "h-6 rounded-[4px_12px_12px_12px]",
              ].join(" ")}
              style={{
                width: `calc((100% - ${tail}rem) * ${d.value / ceiling})`,
                background: d.color ?? "var(--c-mark-strong)",
              }}
            />
            <span className="tnum shrink-0 whitespace-nowrap text-sm text-ink-3">
              {format(d.value)}
              {d.sub !== undefined && <span className="ml-1.5">{d.sub}</span>}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Typographic word ranking — the readable replacement for a word cloud. */
export function WordRanking({
  words,
  format,
}: {
  words: Array<{ word: string; count: number; weight: number }>;
  format: (count: number) => ReactNode;
}) {
  return (
    <ul className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
      {words.map((w) => (
        <li key={w.word} className="group flex items-baseline gap-1.5">
          <span
            className="font-bold leading-none tracking-[-0.02em] text-ink"
            style={{
              // Size and weight carry the magnitude; a word cloud's random
              // rotation and packing carry nothing.
              fontSize: `${(0.9 + w.weight * 1.5).toFixed(2)}rem`,
            }}
          >
            {w.word}
          </span>
          <span className="text-[0.8125rem] tabular-nums text-ink-3">{format(w.count)}</span>
        </li>
      ))}
    </ul>
  );
}
