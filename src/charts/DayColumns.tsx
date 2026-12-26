import { useMemo, useState } from "react";
import { dayIndexToParts } from "../analysis";
import { ScrollArea } from "../components/ScrollArea";
import { formatCount, formatDay } from "../format";
import { monthTicks, niceTicks } from "./scale";
import { TimeAxis } from "./TimeAxis";
import { TipRows, Tooltip } from "./Tooltip";
import { useMeasure } from "./useMeasure";
import { useTooltip } from "./useTooltip";

/** A day never gets narrower than this; a longer span scrolls instead. */
const MIN_SLOT = 8;
const HEIGHT = 260;
const PAD_LEFT = 48;
const PAD_TOP = 10;
const PAD_BOTTOM = 28;
const PLOT = HEIGHT - PAD_TOP - PAD_BOTTOM;

/** One column per day, with the value axis held still while the days scroll. */
export function DayColumns({ days, counts }: { days: number[]; counts: Uint32Array }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, show, hide } = useTooltip(ref);
  const [hover, setHover] = useState(-1);

  const N = days.length;
  const plotW = Math.max(width - PAD_LEFT, N * MIN_SLOT);
  const slot = plotW / Math.max(1, N);
  const barW = Math.max(2, Math.min(28, slot * 0.72));

  const ticks = useMemo(
    () =>
      niceTicks(
        counts.reduce((a, b) => Math.max(a, b), 0),
        4,
        1,
      ),
    [counts],
  );
  const top = ticks[ticks.length - 1];
  const yOf = (v: number) => PAD_TOP + PLOT - (v / top) * PLOT;

  // A single path: a decade of days would otherwise be thousands of elements.
  const bars = useMemo(() => {
    let d = "";
    for (let i = 0; i < N; i++) {
      if (counts[i] === 0) continue;
      const h = Math.max(2, (counts[i] / top) * PLOT);
      const r = Math.min(4, barW / 2, h);
      const x = i * slot + (slot - barW) / 2;
      d += `M${x},${PAD_TOP + PLOT}v${r - h}q0,${-r} ${r},${-r}h${barW - 2 * r}q${r},0 ${r},${r}v${h - r}Z`;
    }
    return d;
  }, [N, counts, top, slot, barW]);

  // With the start of the span scrolled away, a bare month does not say which year.
  const spacious = slot * 30 >= 100;
  const axis = monthTicks({ unit: "day", keys: days }, plotW).map((t) => {
    const { year, month } = dayIndexToParts(days[Math.round(t.at * N)] ?? 0);
    return N > 62 && spacious ? { ...t, label: `${year}년 ${month}월` } : t;
  });

  if (N === 0 || width === 0) return <div ref={ref} style={{ height: HEIGHT }} />;

  const point = (e: React.PointerEvent<SVGElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    const i = Math.min(N - 1, Math.max(0, Math.floor((e.clientX - left) / slot)));
    setHover(i);
    show(
      e,
      <TipRows heading={formatDay(days[i])} rows={[{ label: "메시지", value: `${formatCount(counts[i])}개` }]} />,
    );
  };

  return (
    <div ref={ref} className="relative flex">
      <svg width={PAD_LEFT} height={HEIGHT} aria-hidden="true" className="block shrink-0">
        {ticks.map((t) => (
          <text
            key={t}
            x={PAD_LEFT - 10}
            y={yOf(t)}
            fontSize={13}
            fill="var(--c-ink-3)"
            textAnchor="end"
            dominantBaseline="middle"
            className="tnum"
          >
            {formatCount(t)}
          </text>
        ))}
      </svg>
      <ScrollArea className="flex-1" endOf={plotW}>
        <svg
          width={plotW}
          height={HEIGHT}
          role="img"
          aria-label="날짜별 막대 그래프"
          className="block"
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => {
            setHover(-1);
            hide();
          }}
        >
          <rect width={plotW} height={HEIGHT} fill="transparent" />
          {ticks.map((t) => (
            <line
              key={t}
              x1={0}
              x2={plotW}
              y1={yOf(t)}
              y2={yOf(t)}
              stroke={t === 0 ? "var(--c-axis)" : "var(--c-grid)"}
            />
          ))}
          {hover >= 0 && <rect x={hover * slot} y={PAD_TOP} width={slot} height={PLOT} fill="var(--c-paper-inset)" />}
          <path d={bars} fill="var(--c-mark-strong)" />
          <TimeAxis ticks={axis} xOf={(at) => at * plotW + slot / 2} y={HEIGHT - 6} right={plotW} />
        </svg>
      </ScrollArea>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}
